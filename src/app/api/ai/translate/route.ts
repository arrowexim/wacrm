import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { loadAiConfig } from '@/lib/ai/config'
import { generateReply } from '@/lib/ai/generate'
import { TRANSLATE_PROMPT, parseTranslation, translateRequest } from '@/lib/ai/translate'

/**
 * Translate a message.
 *   { text, to: "English" }                   → read a buyer's message
 *   { text, conversationId }                  → your reply, into the buyer's language
 */
export async function POST(request: Request) {
  let ctx
  try {
    ctx = await requireRole('agent')
  } catch (err) {
    return toErrorResponse(err)
  }
  const b = (await request.json().catch(() => null)) as { text?: unknown; to?: unknown; conversationId?: unknown } | null
  const text = typeof b?.text === 'string' ? b.text.trim() : ''
  if (!text) return NextResponse.json({ error: 'Nothing to translate' }, { status: 400 })
  const db = supabaseAdmin()
  const ai = await loadAiConfig(db, ctx.accountId, { requireActive: false })
  if (!ai) return NextResponse.json({ error: 'Add your AI key in Settings → AI to translate.' }, { status: 400 })

  let to = typeof b?.to === 'string' && b.to.trim() ? b.to.trim().slice(0, 40) : null
  if (!to && typeof b?.conversationId === 'string') {
    const { data: conv } = await db.from('conversations').select('id').eq('id', b.conversationId).eq('account_id', ctx.accountId).maybeSingle()
    if (!conv) return NextResponse.json({ error: 'Chat not found' }, { status: 404 })
    const { data: last } = await db
      .from('messages')
      .select('content_text')
      .eq('conversation_id', conv.id)
      .eq('sender_type', 'customer')
      .not('content_text', 'is', null)
      .order('created_at', { ascending: false })
      .limit(3)
    const sample = (last ?? []).map((m) => m.content_text as string).join('\n').slice(0, 600)
    if (!sample) return NextResponse.json({ error: 'The buyer has not written yet, so their language is unknown.' }, { status: 400 })
    const det = await generateReply({
      config: ai,
      systemPrompt: TRANSLATE_PROMPT,
      messages: [{ role: 'user', content: translateRequest(sample, 'English') }],
    })
    to = parseTranslation(det.text)?.from ?? 'English'
  }
  if (!to) to = 'English'
  const r = await generateReply({ config: ai, systemPrompt: TRANSLATE_PROMPT, messages: [{ role: 'user', content: translateRequest(text, to) }] })
  const out = parseTranslation(r.text)
  if (!out) return NextResponse.json({ error: 'The translation could not be read. Try again.' }, { status: 502 })
  return NextResponse.json({ text: out.text, from: out.from, to })
}
