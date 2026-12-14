// Connected mailboxes.
//   GET                 the business's mailboxes (never the password)
//   POST   { provider, address, display_name?, username?, password, imap?, smtp? }  test, then save (admin)
//   PATCH  { id, display_name?, signature? }  (admin)
//   DELETE ?id=         disconnect; its synced mail is removed from OrchidBird (admin)
import { NextResponse } from 'next/server'
import { getCurrentAccount, requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { encrypt } from '@/lib/whatsapp/encryption'
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from '@/lib/rate-limit'
import { HOST, okImapPort, okSmtpPort, presetById } from '@/lib/mail/presets'
import { testMail } from '@/lib/mail/client'
import { MAIL_ACCOUNT_COLS, syncMailAccount, type MailAccountRow } from '@/lib/mail/sync'

const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,253}\.[^\s@]{2,63}$/
const PUBLIC = 'id, address, display_name, provider, imap_host, imap_port, smtp_host, smtp_port, username, signature, status, last_sync_at, last_error, created_at'

export async function GET() {
  try {
    const { supabase, accountId } = await getCurrentAccount()
    const { data, error } = await supabase.from('mail_accounts').select(PUBLIC).eq('account_id', accountId).order('created_at')
    if (error) return NextResponse.json({ accounts: [], missing: /mail_accounts/.test(error.message) })
    const { data: unread } = await supabase.from('mail_messages').select('mail_account_id').eq('account_id', accountId).eq('folder', 'INBOX').eq('seen', false).limit(1000)
    const counts: Record<string, number> = {}
    for (const r of unread ?? []) counts[r.mail_account_id as string] = (counts[r.mail_account_id as string] ?? 0) + 1
    return NextResponse.json({ accounts: (data ?? []).map((a) => ({ ...a, unread: counts[a.id as string] ?? 0 })) })
  } catch (err) {
    return toErrorResponse(err)
  }
}

export async function POST(request: Request) {
  try {
    const ctx = await requireRole('admin')
    const limit = checkRateLimit(`mail-connect:${ctx.userId}`, { limit: 10, windowMs: 10 * 60_000 })
    if (!limit.success) return rateLimitResponse(limit)
    const b = (await request.json().catch(() => null)) as Record<string, unknown> | null
    if (!b) return NextResponse.json({ error: 'Bad request.' }, { status: 400 })
    const preset = presetById(String(b.provider ?? 'custom'))
    const address = String(b.address ?? '').trim().toLowerCase()
    if (!EMAIL.test(address)) return NextResponse.json({ error: 'Enter the email address.' }, { status: 400 })
    const password = typeof b.password === 'string' ? b.password : ''
    if (!password || password.length > 500) return NextResponse.json({ error: 'Enter the password.' }, { status: 400 })
    const username = (typeof b.username === 'string' && b.username.trim()) || address
    const ib = (b.imap ?? {}) as Record<string, unknown>
    const sb = (b.smtp ?? {}) as Record<string, unknown>
    const imap = preset.id === 'custom'
      ? { host: String(ib.host ?? '').trim().toLowerCase(), port: Number(ib.port) || 993, secure: Number(ib.port || 993) === 993 }
      : preset.imap
    const smtp = preset.id === 'custom'
      ? { host: String(sb.host ?? '').trim().toLowerCase(), port: Number(sb.port) || 465, secure: Number(sb.port || 465) === 465 }
      : preset.smtp
    if (!HOST.test(imap.host) || !okImapPort(imap.port)) return NextResponse.json({ error: 'Check the IMAP server and port (993 or 143).' }, { status: 400 })
    if (!HOST.test(smtp.host) || !okSmtpPort(smtp.port)) return NextResponse.json({ error: 'Check the SMTP server and port (465, 587 or 2525).' }, { status: 400 })
    const displayName = typeof b.display_name === 'string' ? b.display_name.trim().slice(0, 120) : ''

    const problem = await testMail({ address, displayName, username, password, imap, smtp })
    if (problem) return NextResponse.json({ error: problem }, { status: 400 })

    const db = supabaseAdmin()
    const { data, error } = await db.from('mail_accounts').upsert({
      account_id: ctx.accountId,
      address,
      display_name: displayName || null,
      provider: preset.id,
      imap_host: imap.host, imap_port: imap.port, imap_secure: imap.secure,
      smtp_host: smtp.host, smtp_port: smtp.port, smtp_secure: smtp.secure,
      username,
      password_enc: encrypt(password),
      status: 'ok',
      last_error: null,
      created_by: ctx.userId,
    }, { onConflict: 'account_id,address' }).select(MAIL_ACCOUNT_COLS).single()
    if (error || !data) return NextResponse.json({ error: error && /mail_accounts/.test(error.message) ? 'Run migration 111 first.' : 'Could not save the mailbox.' }, { status: 500 })
    // First sync right away, so the inbox is not empty.
    const first = await syncMailAccount(db, data as MailAccountRow, 40_000)
    return NextResponse.json({ ok: true, id: data.id, added: first.added, error: first.error })
  } catch (err) {
    return toErrorResponse(err)
  }
}

export async function PATCH(request: Request) {
  try {
    const ctx = await requireRole('admin')
    const limit = checkRateLimit(`mail-edit:${ctx.userId}`, RATE_LIMITS.adminAction)
    if (!limit.success) return rateLimitResponse(limit)
    const b = (await request.json().catch(() => null)) as Record<string, unknown> | null
    if (!b || typeof b.id !== 'string') return NextResponse.json({ error: 'Bad request.' }, { status: 400 })
    const patch: Record<string, unknown> = {}
    if (typeof b.display_name === 'string') patch.display_name = b.display_name.trim().slice(0, 120) || null
    if (typeof b.signature === 'string') patch.signature = b.signature.slice(0, 4000) || null
    const { error } = await supabaseAdmin().from('mail_accounts').update(patch).eq('id', b.id).eq('account_id', ctx.accountId)
    if (error) return NextResponse.json({ error: 'Could not save.' }, { status: 500 })
    return NextResponse.json({ ok: true })
  } catch (err) {
    return toErrorResponse(err)
  }
}

export async function DELETE(request: Request) {
  try {
    const ctx = await requireRole('admin')
    const id = new URL(request.url).searchParams.get('id') ?? ''
    if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: 'Bad request.' }, { status: 400 })
    const { error } = await supabaseAdmin().from('mail_accounts').delete().eq('id', id).eq('account_id', ctx.accountId)
    if (error) return NextResponse.json({ error: 'Could not disconnect.' }, { status: 500 })
    return NextResponse.json({ ok: true })
  } catch (err) {
    return toErrorResponse(err)
  }
}
