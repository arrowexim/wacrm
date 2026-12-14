// Mail in OrchidBird.
//   GET ?account=&folder=INBOX|SENT&q=&before=   list (newest first, 50)
//   GET ?id=                                    one message with its body; marks it read
//   PATCH { id, seen?, starred? }
import { NextResponse } from 'next/server'
import { getCurrentAccount, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'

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
    const folder = p.get('folder') === 'SENT' ? 'SENT' : p.get('folder') === 'STARRED' ? 'STARRED' : 'INBOX'
    const build = (cols: string) => {
      let q = supabase.from('mail_messages').select(cols).eq('account_id', accountId).order('sent_at', { ascending: false }).limit(50)
      if (account && UUID.test(account)) q = q.eq('mail_account_id', account)
      if (folder === 'STARRED') q = q.eq('starred', true)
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
    await supabaseAdmin().from('mail_messages').update(patch).eq('id', b.id).eq('account_id', accountId)
    return NextResponse.json({ ok: true })
  } catch (err) {
    return toErrorResponse(err)
  }
}
