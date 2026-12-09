import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from '@/lib/rate-limit'
import { loadAiConfig } from '@/lib/ai/config'
import { logAiUsage } from '@/lib/ai/usage'
import { supabaseAdmin } from '@/lib/ai/admin-client'
import { AiError } from '@/lib/ai/types'
import { assistantSystemPrompt, runAssistant, type AssistantTurn } from '@/lib/ai/assistant/run'

export const maxDuration = 120

/**
 * POST /api/ai/assistant  (agent+)
 * Body: { messages: [{role, content}], page?, timezone? }
 * Returns: { text, proposals: [{id, tool, input, summary}] }
 * Reads CRM data with the caller's own RLS scope; never changes anything.
 */
export async function POST(request: Request) {
  try {
    const { supabase, accountId, userId, account } = await requireRole('agent')
    const userLimit = checkRateLimit(`ai-assistant:${userId}`, RATE_LIMITS.aiDraft)
    if (!userLimit.success) return rateLimitResponse(userLimit)
    const acctLimit = checkRateLimit(`ai-assistant-acct:${accountId}`, RATE_LIMITS.aiDraftAccount)
    if (!acctLimit.success) return rateLimitResponse(acctLimit)

    const body = (await request.json().catch(() => null)) as { messages?: unknown; page?: unknown; timezone?: unknown } | null
    const history: AssistantTurn[] = Array.isArray(body?.messages)
      ? (body!.messages as unknown[])
          .filter((m): m is AssistantTurn => !!m && typeof m === 'object' && ((m as AssistantTurn).role === 'user' || (m as AssistantTurn).role === 'assistant') && typeof (m as AssistantTurn).content === 'string')
      : []
    if (!history.length) return NextResponse.json({ error: 'Ask a question first' }, { status: 400 })

    const config = await loadAiConfig(supabase, accountId, { requireActive: false }).catch(() => null)
    if (!config) {
      return NextResponse.json({ error: 'Set up Claude in Settings → AI first.', code: 'ai_not_configured' }, { status: 400 })
    }
    const timezone = typeof body?.timezone === 'string' && body.timezone.length < 60 ? body.timezone : 'UTC'
    let today: string
    try {
      today = new Date().toLocaleString('en-GB', { timeZone: timezone, dateStyle: 'full', timeStyle: 'short' })
    } catch {
      today = new Date().toUTCString()
    }
    const system = assistantSystemPrompt({
      businessName: account?.name || 'the business',
      page: typeof body?.page === 'string' ? body.page.slice(0, 60) : 'Dashboard',
      today,
      timezone,
    })
    try {
      const r = await runAssistant(supabase, accountId, config, system, history)
      await logAiUsage(supabaseAdmin(), { accountId, conversationId: null, mode: 'draft', provider: config.provider, model: config.model, usage: r.usage })
      return NextResponse.json({ text: r.text, proposals: r.proposals, steps: r.steps })
    } catch (err) {
      if (err instanceof AiError) return NextResponse.json({ error: err.message, code: err.code }, { status: err.status })
      throw err
    }
  } catch (err) {
    return toErrorResponse(err)
  }
}
