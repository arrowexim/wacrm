// Review queue for replies the mail agents wrote.
//   GET ?status=pending|sent|all            newest first, 60
//   PATCH { id, action: 'save'|'send'|'discard', subject?, text?, to? }
import { NextResponse } from 'next/server'
import { getCurrentAccount, requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { checkRateLimit, rateLimitResponse } from '@/lib/rate-limit'
import { plainMailError } from '@/lib/mail/client'
import { sendMail } from '@/lib/mail/sync'
import { mailboxRow } from '@/lib/mail/agent'

export const runtime = 'nodejs'
const UUID = /^[0-9a-f-]{36}$/i
const EMAIL = /^[^\s@<>,;]{1,64}@[^\s@<>,;]{1,253}\.[^\s@<>,;]{2,63}$/
const COLS = 'id, mail_account_id, agent_id, reply_to_id, to_addrs, cc_addrs, subject, body_text, status, reason, confidence, auto_sent, error, created_at, decided_at, mail_agents(name), mail_messages!mail_drafts_reply_to_id_fkey(from_name, from_addr, subject, snippet, ai_category, ai_priority, ai_summary)'

export async function GET(request: Request) {
  try {
    const { supabase, accountId } = await getCurrentAccount()
    const st = new URL(request.url).searchParams.get('status') ?? 'pending'
    let q = supabase.from('mail_drafts').select(COLS).eq('account_id', accountId).order('created_at', { ascending: false }).limit(60)
    if (st === 'pending' || st === 'sent') q = q.eq('status', st)
    const { data, error } = await q
    if (error) return NextResponse.json({ drafts: [], missing: /mail_drafts/.test(error.message), error: error.message })
    const { count } = await supabase.from('mail_drafts').select('id', { count: 'exact', head: true }).eq('account_id', accountId).eq('status', 'pending')
    return NextResponse.json({ drafts: data ?? [], pending: count ?? 0 })
  } catch (err) {
    return toErrorResponse(err)
  }
}

export async function PATCH(request: Request) {
  try {
    const ctx = await requireRole('agent')
    const rl = checkRateLimit(`mail-drafts:${ctx.userId}`, { limit: 60, windowMs: 10 * 60_000 })
    if (!rl.success) return rateLimitResponse(rl)
    const b = (await request.json().catch(() => null)) as Record<string, unknown> | null
    if (!b || typeof b.id !== 'string' || !UUID.test(b.id)) return NextResponse.json({ error: 'Bad request.' }, { status: 400 })
    const db = supabaseAdmin()
    const { data: d } = await db.from('mail_drafts').select('id, mail_account_id, reply_to_id, to_addrs, cc_addrs, subject, body_text, status').eq('id', b.id).eq('account_id', ctx.accountId).maybeSingle()
    if (!d) return NextResponse.json({ error: 'Draft not found.' }, { status: 404 })
    if (d.status !== 'pending') return NextResponse.json({ error: 'This draft was already handled.' }, { status: 409 })
    const patch: Record<string, unknown> = {}
    if (typeof b.subject === 'string') patch.subject = b.subject.replace(/[\r\n]+/g, ' ').trim().slice(0, 300)
    if (typeof b.text === 'string') patch.body_text = b.text.slice(0, 100_000)
    if (b.to !== undefined) {
      const to = (Array.isArray(b.to) ? b.to : String(b.to).split(/[,;\s]+/)).map((x) => String(x).trim().toLowerCase()).filter(Boolean).slice(0, 20)
      if (!to.length || to.some((a) => !EMAIL.test(a))) return NextResponse.json({ error: 'Check the To address.' }, { status: 400 })
      patch.to_addrs = to
    }
    const now = new Date().toISOString()
    if (b.action === 'discard') {
      await db.from('mail_drafts').update({ ...patch, status: 'discarded', decided_by: ctx.userId, decided_at: now }).eq('id', d.id).eq('status', 'pending')
      return NextResponse.json({ ok: true })
    }
    if (b.action !== 'send') {
      await db.from('mail_drafts').update(patch).eq('id', d.id)
      return NextResponse.json({ ok: true })
    }
    // Claim it so a double click never sends twice.
    const { data: claim } = await db.from('mail_drafts').update({ ...patch, status: 'sent', decided_by: ctx.userId, decided_at: now }).eq('id', d.id).eq('status', 'pending').select('id')
    if (!claim?.length) return NextResponse.json({ error: 'This draft was already handled.' }, { status: 409 })
    const box = await mailboxRow(db, d.mail_account_id as string, ctx.accountId)
    if (!box) return NextResponse.json({ error: 'Mailbox not found.' }, { status: 404 })
    let inReplyTo: string | null = null
    let refs: string[] = []
    let contactId: string | null = null
    if (d.reply_to_id) {
      const { data: o } = await db.from('mail_messages').select('message_id, thread_key, contact_id').eq('id', d.reply_to_id).maybeSingle()
      inReplyTo = (o?.message_id as string | null) ?? null
      refs = [o?.thread_key as string, o?.message_id as string].filter((x, i, a) => x && a.indexOf(x) === i)
      contactId = (o?.contact_id as string | null) ?? null
    }
    try {
      const sent = await sendMail(db, box, {
        to: (patch.to_addrs as string[] | undefined) ?? (d.to_addrs as string[]),
        cc: (d.cc_addrs as string[]) ?? [],
        subject: ((patch.subject as string | undefined) ?? (d.subject as string)) || '(no subject)',
        text: (patch.body_text as string | undefined) ?? (d.body_text as string),
        inReplyTo,
        references: refs,
      }, contactId)
      await db.from('mail_drafts').update({ sent_message_id: sent.id }).eq('id', d.id)
      return NextResponse.json({ ok: true })
    } catch (e) {
      const msg = plainMailError(e)
      await db.from('mail_drafts').update({ status: 'pending', error: msg }).eq('id', d.id)
      return NextResponse.json({ error: msg }, { status: 502 })
    }
  } catch (err) {
    return toErrorResponse(err)
  }
}
