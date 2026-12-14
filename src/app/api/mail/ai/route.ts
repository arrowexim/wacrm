// POST AI help inside Mail, with the business's own AI key (Settings → AI).
//   { action: 'draft', id, tone?, hint? }        a reply to an email
//   { action: 'chips', id }                       three short reply ideas
//   { action: 'summary', id }                     the thread in a few lines
//   { action: 'rewrite', text, style }            improve / shorter / friendlier / formal / fix / translate:<lang>
//   { action: 'write', prompt, tone? }            a new email from a short brief
import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { checkRateLimit, rateLimitResponse } from '@/lib/rate-limit'
import { loadAiConfig } from '@/lib/ai/config'
import { generateReply } from '@/lib/ai/generate'
import { AiError } from '@/lib/ai/types'

export const runtime = 'nodejs'
const UUID = /^[0-9a-f-]{36}$/i
const STYLES: Record<string, string> = {
  improve: 'Improve this email: clearer, more professional, same meaning and language.',
  shorter: 'Make this email much shorter, keeping every fact and request.',
  friendlier: 'Make this email warmer and friendlier, same facts.',
  formal: 'Make this email more formal and polite, same facts.',
  fix: 'Fix spelling, grammar and punctuation only. Change nothing else.',
  sales: 'Make this email more persuasive, ending with one clear next step. Do not invent offers.',
}
const TONES: Record<string, string> = { friendly: 'friendly and clear', formal: 'formal and polite', short: 'very short', warm: 'warm and personal', sales: 'helpful and gently persuasive' }
const RULES = 'Plain text only. No subject line, no signature (added for you). Never invent prices, dates, stock or promises; if unsure, say you will confirm. Answer with the email text only.'

export async function POST(request: Request) {
  try {
    const ctx = await requireRole('agent')
    const limit = checkRateLimit(`mail-ai:${ctx.userId}`, { limit: 40, windowMs: 10 * 60_000 })
    if (!limit.success) return rateLimitResponse(limit)
    const b = (await request.json().catch(() => null)) as Record<string, unknown> | null
    if (!b) return NextResponse.json({ error: 'Bad request.' }, { status: 400 })
    const db = supabaseAdmin()
    const config = await loadAiConfig(db, ctx.accountId).catch(() => null)
    if (!config) return NextResponse.json({ error: 'Set up AI first: Settings → AI (add your AI key).', setup: true }, { status: 409 })

    let system = ''
    let user = ''
    const action = String(b.action ?? '')
    if (action === 'draft' || action === 'chips' || action === 'summary') {
      if (typeof b.id !== 'string' || !UUID.test(b.id)) return NextResponse.json({ error: 'Bad request.' }, { status: 400 })
      const { data: m } = await db.from('mail_messages').select('mail_account_id, from_addr, from_name, subject, body_text, snippet, thread_key, sent_at, direction').eq('id', b.id).eq('account_id', ctx.accountId).maybeSingle()
      if (!m) return NextResponse.json({ error: 'Email not found.' }, { status: 404 })
      const { data: earlier } = m.thread_key
        ? await db.from('mail_messages').select('direction, from_addr, body_text, snippet, sent_at').eq('mail_account_id', m.mail_account_id).eq('thread_key', m.thread_key).neq('id', b.id).order('sent_at', { ascending: false }).limit(5)
        : { data: [] }
      const thread = (earlier ?? []).reverse().map((x) => `${x.direction === 'out' ? 'We' : x.from_addr} wrote: ${String(x.body_text ?? x.snippet ?? '').slice(0, 1500)}`).join('\n\n')
      user = `${thread ? `Earlier:\n${thread}\n\n` : ''}Latest email from ${m.from_name ? `${m.from_name} <${m.from_addr}>` : m.from_addr}\nSubject: ${m.subject ?? ''}\n\n${String(m.body_text ?? m.snippet ?? '').slice(0, 12_000)}`
      const role = config.systemPrompt ? `About the business: ${config.systemPrompt.slice(0, 3000)}\n` : ''
      if (action === 'summary') system = `${role}Summarise this email conversation for a busy owner in at most 4 short bullet lines starting with "• ": what they want, key facts, and what to do next. Same language as the email.`
      else if (action === 'chips') system = `${role}Suggest exactly 3 different short replies (each under 25 words) the business could send. Answer only as a JSON array of 3 strings. Same language as the email. Never invent prices or promises.`
      else {
        const tone = TONES[String(b.tone ?? 'friendly')] ?? TONES.friendly
        const hint = typeof b.hint === 'string' && b.hint.trim() ? `\nThe owner wants the reply to say: ${b.hint.trim().slice(0, 500)}` : ''
        system = `${role}Write a reply to the latest email, ${tone}, in the same language as the email.${hint}\n${RULES}`
      }
    } else if (action === 'rewrite') {
      const text = String(b.text ?? '').slice(0, 20_000)
      if (!text.trim()) return NextResponse.json({ error: 'Write something first.' }, { status: 400 })
      const style = String(b.style ?? 'improve')
      const tr = style.startsWith('translate:') ? style.slice(10).replace(/[^A-Za-z ()-]/g, '').slice(0, 40) : ''
      system = tr ? `Translate this email into ${tr}. Keep the meaning and the tone. Answer with the translated email only.` : `${STYLES[style] ?? STYLES.improve} Answer with the email text only.`
      user = text
    } else if (action === 'write') {
      const prompt = String(b.prompt ?? '').trim().slice(0, 2000)
      if (!prompt) return NextResponse.json({ error: 'Say what the email is about.' }, { status: 400 })
      const tone = TONES[String(b.tone ?? 'friendly')] ?? TONES.friendly
      system = `${config.systemPrompt ? `About the business: ${config.systemPrompt.slice(0, 3000)}\n` : ''}Write an email from the business, ${tone}. First line "Subject: ..." then a blank line, then the email. ${RULES.replace('No subject line, ', '')}`
      user = prompt
    } else return NextResponse.json({ error: 'Unknown action.' }, { status: 400 })

    try {
      const out = await generateReply({ config, systemPrompt: system, messages: [{ role: 'user', content: user }], maxTokens: action === 'summary' || action === 'chips' ? 500 : 1500 })
      const text = (out.text ?? '').trim()
      if (action === 'chips') {
        const s = text.indexOf('['), e = text.lastIndexOf(']')
        let chips: string[] = []
        try { chips = (JSON.parse(text.slice(s, e + 1)) as unknown[]).map((x) => String(x).trim()).filter(Boolean).slice(0, 3) } catch { chips = [] }
        return NextResponse.json({ chips })
      }
      if (action === 'write') {
        const m = text.match(/^\s*subject\s*:\s*(.+)\n+([\s\S]*)$/i)
        return NextResponse.json({ subject: m ? m[1].trim().slice(0, 300) : '', text: m ? m[2].trim() : text })
      }
      return NextResponse.json({ text })
    } catch (e) {
      const msg = e instanceof AiError ? e.message : 'The AI did not answer. Try again.'
      return NextResponse.json({ error: msg.slice(0, 300) }, { status: 502 })
    }
  } catch (err) {
    return toErrorResponse(err)
  }
}
