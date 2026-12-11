import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from '@/lib/rate-limit'
import { loadAiConfig } from '@/lib/ai/config'
import { generateReply } from '@/lib/ai/generate'
import { logAiUsage } from '@/lib/ai/usage'
import { supabaseAdmin } from '@/lib/ai/admin-client'
import { AiError } from '@/lib/ai/types'
import { cleanDoc } from '@/lib/site/doc'
import { loadStore } from '@/lib/site/data'
import { TEMPLATE_IDS, type TemplateId } from '@/lib/site/schema'
import { aiSystemPrompt, aiUserMessage, applyPlan, MAX_REQUEST, parsePlan } from '@/lib/site/ai'

export const maxDuration = 120

/**
 * POST /api/site/ai  (admin)
 * Body: { doc, template, request }
 * Returns: { doc, summary, applied, skipped, touched }. Nothing is saved:
 * the editor shows the result as an unsaved change the owner can undo.
 */
export async function POST(request: Request) {
  try {
    const { accountId, userId, account } = await requireRole('admin')
    const userLimit = checkRateLimit(`site-ai:${userId}`, RATE_LIMITS.aiDraft)
    if (!userLimit.success) return rateLimitResponse(userLimit)
    const acctLimit = checkRateLimit(`site-ai-acct:${accountId}`, RATE_LIMITS.aiDraftAccount)
    if (!acctLimit.success) return rateLimitResponse(acctLimit)

    const text = await request.text()
    if (text.length > 600_000) return NextResponse.json({ error: 'The theme is too large to send.' }, { status: 413 })
    const body = (() => {
      try {
        return JSON.parse(text) as { doc?: unknown; template?: unknown; request?: unknown }
      } catch {
        return null
      }
    })()
    const ask = typeof body?.request === 'string' ? body.request.trim() : ''
    if (!ask) return NextResponse.json({ error: 'Say what you want changed.' }, { status: 400 })
    if (ask.length > MAX_REQUEST) return NextResponse.json({ error: `Keep it under ${MAX_REQUEST} characters.` }, { status: 400 })
    const template = (TEMPLATE_IDS as readonly string[]).includes(String(body?.template)) ? (body!.template as TemplateId) : 'home'
    const doc = cleanDoc(body?.doc)

    const db = supabaseAdmin()
    const config = await loadAiConfig(db, accountId, { requireActive: false }).catch(() => null)
    if (!config) return NextResponse.json({ error: 'Add your AI key in Settings → AI to use AI edits.', code: 'ai_not_configured' }, { status: 400 })

    const { data: link } = await db.from('catalogue_links').select('title, whatsapp').eq('account_id', accountId).maybeSingle()
    const data = await loadStore(db, { account_id: accountId, title: link?.title ?? null, whatsapp: link?.whatsapp ?? null }, { drafts: true })
    const store = {
      title: link?.title || account?.name || '',
      collections: data.collections,
      products: data.products.map((p) => ({ id: p.id, name: p.name })),
    }

    try {
      const r = await generateReply({
        config,
        systemPrompt: aiSystemPrompt(),
        messages: [{ role: 'user', content: aiUserMessage(doc, template, ask, store) }],
        maxTokens: 4096,
      })
      void logAiUsage(db, { accountId, conversationId: null, mode: 'draft', provider: config.provider, model: config.model, usage: r.usage })
      const plan = parsePlan(r.text)
      if (!plan) return NextResponse.json({ error: 'The AI answer could not be read. Try saying it another way.' }, { status: 502 })
      const result = applyPlan(doc, template, plan.ops, store)
      return NextResponse.json({ summary: plan.summary, ...result })
    } catch (err) {
      if (err instanceof AiError) return NextResponse.json({ error: err.message, code: err.code }, { status: err.status })
      throw err
    }
  } catch (err) {
    return toErrorResponse(err)
  }
}
