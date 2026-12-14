// Mail in OrchidBird.
//   GET ?account=&folder=INBOX|SENT&q=&before=   list (newest first, 50)
//   GET ?id=                                    one message with its body; marks it read
//   PATCH { id, seen?, starred? }
//   POST  { ids: [...], action: 'trash' | 'archive' | 'unarchive' }   also done in the real mailbox
import { NextResponse } from 'next/server'
import { getCurrentAccount, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { checkRateLimit, rateLimitResponse } from '@/lib/rate-limit'
import { flagSeen, MAIL_ACCOUNT_COLS, moveInMailbox, type MailAccountRow } from '@/lib/mail/sync'

const UUID = /^[0-9a-f-]{36}$/i
const BASE = 'id, mail_account_id, folder, direction, from_addr, from_name, to_addrs, subject, snippet, sent_at, seen, starred, attachments, contact_id, thread_key'
// AI sorting columns come with migration 112; work without them until it is run.
const LIST = `${BASE}, ai_category, ai_priority, ai_summary`

export async function GET(request: Request) {
  try {
    const { supabase, accountId } = await getCurrentAccount()
    const p = new URL(request.url).searchParams
    const id = p.get('id')
    if (id) {
      if (!UUID.test(id)) return NextResponse.json({ error: 'Bad request.' }, { status: 400 })
      const { data } = await supabase.from('mail_messages').select('*').eq('id', id).eq('account_id', accountId).maybeSingle()
      if (!data) return NextResponse.json({ error: 'Not found.' }, { status: 404 })
      if (!data.seen) await supabaseAdmin().from('mail_messages').update({ seen: true }).eq('id', id).eq('account_id', accountId)
      const { data: thread } = data.thread_key
        ? await supabase.from('mail_messages').select(BASE).eq('mail_account_id', data.mail_account_id).eq('thread_key', data.thread_key).neq('id', id).order('sent_at').limit(30)
        : { data: [] }
      return NextResponse.json({ message: { ...data, seen: true }, thread: thread ?? [] })
    }
    const account = p.get('account')
    const f = p.get('folder')
    const folder = f === 'SENT' || f === 'STARRED' || f === 'ARCHIVE' ? f : 'INBOX'
    const build = (cols: string) => {
      let q = supabase.from('mail_messages').select(cols).eq('account_id', accountId).order('sent_at', { ascending: false }).limit(50)
      if (account && UUID.test(account)) q = q.eq('mail_account_id', account)
      if (folder === 'STARRED') q = q.eq('starred', true)
      else if (folder === 'ARCHIVE') q = q.eq('folder', 'ARCHIVE')
      else if (folder === 'SENT') q = q.or('folder.eq.SENT,direction.eq.out')
      else q = q.eq('folder', 'INBOX').eq('direction', 'in')
      const before = p.get('before')
      if (before && !Number.isNaN(Date.parse(before))) q = q.lt('sent_at', before)
      const s = (p.get('q') ?? '').trim().replace(/[%,()]/g, ' ').slice(0, 80)
      if (s) q = q.or(`subject.ilike.%${s}%,from_addr.ilike.%${s}%,from_name.ilike.%${s}%,snippet.ilike.%${s}%`)
      return q
    }
    let { data, error } = await build(LIST)
    if (error && /ai_category|ai_priority|ai_summary/.test(error.message)) ({ data, error } = await build(BASE))
    if (error) return NextResponse.json({ messages: [], missing: /mail_messages/.test(error.message) })
    return NextResponse.json({ messages: data ?? [] })
  } catch (err) {
    return toErrorResponse(err)
  }
}

export async function PATCH(request: Request) {
  try {
    const { accountId } = await getCurrentAccount()
    const b = (await request.json().catch(() => null)) as { id?: string; seen?: boolean; starred?: boolean } | null
    if (!b?.id || !UUID.test(b.id)) return NextResponse.json({ error: 'Bad request.' }, { status: 400 })
    const patch: Record<string, boolean> = {}
    if (typeof b.seen === 'boolean') patch.seen = b.seen
    if (typeof b.starred === 'boolean') patch.starred = b.starred
    // Members may mark mail read or starred: done with the admin client, scoped to this business.
    const db = supabaseAdmin()
    const { data: m } = await db.from('mail_messages').update(patch).eq('id', b.id).eq('account_id', accountId).select('mail_account_id, folder, uid').maybeSingle()
    // Read / unread also in the real mailbox, so phone and web mail agree.
    if (typeof b.seen === 'boolean' && m?.folder === 'INBOX' && m.uid) {
      const { data: box } = await db.from('mail_accounts').select(MAIL_ACCOUNT_COLS).eq('id', m.mail_account_id).maybeSingle()
      if (box) await flagSeen(box as MailAccountRow, Number(m.uid), b.seen)
    }
    return NextResponse.json({ ok: true })
  } catch (err) {
    return toErrorResponse(err)
  }
}

export async function POST(request: Request) {
  try {
    const ctx = await getCurrentAccount()
    const rl = checkRateLimit(`mail-move:${ctx.userId}`, { limit: 30, windowMs: 60_000 })
    if (!rl.success) return rateLimitResponse(rl)
    const b = (await request.json().catch(() => null)) as { ids?: unknown; action?: string } | null
    const ids = (Array.isArray(b?.ids) ? b!.ids : []).map(String).filter((x) => UUID.test(x)).slice(0, 50)
    const action = b?.action
    if (!ids.length || (action !== 'trash' && action !== 'archive' && action !== 'unarchive')) return NextResponse.json({ error: 'Bad request.' }, { status: 400 })
    const db = supabaseAdmin()
    const { data: msgs } = await db.from('mail_messages').select('id, mail_account_id, folder, uid').eq('account_id', ctx.accountId).in('id', ids)
    const boxIds = [...new Set((msgs ?? []).map((m) => m.mail_account_id as string))]
    const { data: boxes } = boxIds.length ? await db.from('mail_accounts').select(MAIL_ACCOUNT_COLS).in('id', boxIds) : { data: [] }
    const boxOf = new Map(((boxes ?? []) as MailAccountRow[]).map((x) => [x.id, x]))
    let done = 0
    const errors: string[] = []
    for (const m of msgs ?? []) {
      if (action === 'unarchive') {
        // Back to Inbox here only (the mailbox keeps it where it is).
        await db.from('mail_messages').update({ folder: 'INBOX' }).eq('id', m.id)
        done++
        continue
      }
      const box = boxOf.get(m.mail_account_id as string)
      // Mail synced from the inbox is moved in the real mailbox first.
      if (m.folder === 'INBOX' && m.uid && box) {
        const err = await moveInMailbox(box, Number(m.uid), action)
        if (err) { errors.push(err); continue }
      }
      if (action === 'trash') await db.from('mail_messages').delete().eq('id', m.id)
      else await db.from('mail_messages').update({ folder: 'ARCHIVE' }).eq('id', m.id)
      done++
    }
    return NextResponse.json({ ok: true, done, error: errors[0] ?? null })
  } catch (err) {
    return toErrorResponse(err)
  }
}
