// POST { account, to, cc?, subject, text, reply_to_id? }  send from a connected mailbox.
import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { checkRateLimit, rateLimitResponse } from '@/lib/rate-limit'
import { MAIL_ACCOUNT_COLS, sendMail, type MailAccountRow } from '@/lib/mail/sync'
import { plainMailError } from '@/lib/mail/client'

const EMAIL = /^[^\s@<>,;]{1,64}@[^\s@<>,;]{1,253}\.[^\s@<>,;]{2,63}$/
const list = (v: unknown) => (Array.isArray(v) ? v : typeof v === 'string' ? v.split(/[,;\s]+/) : []).map((x) => String(x).trim().toLowerCase()).filter(Boolean)

export const runtime = 'nodejs'

export async function POST(request: Request) {
  try {
    const ctx = await requireRole('agent')
    const limit = checkRateLimit(`mail-send:${ctx.userId}`, { limit: 30, windowMs: 10 * 60_000 })
    if (!limit.success) return rateLimitResponse(limit)
    const b = (await request.json().catch(() => null)) as Record<string, unknown> | null
    if (!b || typeof b.account !== 'string') return NextResponse.json({ error: 'Pick the mailbox to send from.' }, { status: 400 })
    const to = list(b.to)
    const cc = list(b.cc)
    if (!to.length) return NextResponse.json({ error: 'Add who it goes to.' }, { status: 400 })
    if (to.length + cc.length > 20) return NextResponse.json({ error: 'Send to 20 people at most. Use Email campaigns for more.' }, { status: 400 })
    const bad = [...to, ...cc].find((a) => !EMAIL.test(a))
    if (bad) return NextResponse.json({ error: `Check this address: ${bad}` }, { status: 400 })
    const subject = String(b.subject ?? '').replace(/[\r\n]+/g, ' ').trim().slice(0, 300)
    const text = String(b.text ?? '').slice(0, 100_000)
    if (!subject && !text.trim()) return NextResponse.json({ error: 'Write a subject or a message.' }, { status: 400 })

    const db = supabaseAdmin()
    const { data: row } = await db.from('mail_accounts').select(MAIL_ACCOUNT_COLS).eq('id', b.account).eq('account_id', ctx.accountId).maybeSingle()
    if (!row) return NextResponse.json({ error: 'Mailbox not found.' }, { status: 404 })

    let inReplyTo: string | null = null
    let references: string[] = []
    let contactId: string | null = null
    if (typeof b.reply_to_id === 'string' && /^[0-9a-f-]{36}$/i.test(b.reply_to_id)) {
      const { data: orig } = await db.from('mail_messages').select('message_id, thread_key, contact_id').eq('id', b.reply_to_id).eq('account_id', ctx.accountId).maybeSingle()
      if (orig?.message_id) {
        inReplyTo = orig.message_id as string
        references = [orig.thread_key as string, orig.message_id as string].filter((x, i, a) => x && a.indexOf(x) === i)
      }
      contactId = (orig?.contact_id as string | null) ?? null
    }
    try {
      const sent = await sendMail(db, row as MailAccountRow, { to, cc, subject: subject || '(no subject)', text, inReplyTo, references }, contactId)
      return NextResponse.json({ ok: true, id: sent.id })
    } catch (e) {
      return NextResponse.json({ error: plainMailError(e) }, { status: 502 })
    }
  } catch (err) {
    return toErrorResponse(err)
  }
}
