import { NextResponse } from 'next/server'
import { getCurrentAccount, requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { encrypt } from '@/lib/whatsapp/encryption'
import { FEED_PUBLIC_COLUMNS } from '@/lib/leads/feeds'
import { MAIL_PRESETS, testMailLogin } from '@/lib/leads/email-feed'
import { runAnyFeed } from '@/lib/leads/run-feed'

// IndiaMART / TradeIndia enquiries → Leads. Keys are stored encrypted
// and never returned.

export async function GET() {
  try {
    const { accountId } = await getCurrentAccount()
    const { data } = await supabaseAdmin().from('lead_feeds').select(FEED_PUBLIC_COLUMNS).eq('account_id', accountId).order('created_at')
    return NextResponse.json({ feeds: data ?? [] })
  } catch (err) {
    return toErrorResponse(err)
  }
}

export async function POST(request: Request) {
  let ctx
  try {
    ctx = await requireRole('admin')
  } catch (err) {
    return toErrorResponse(err)
  }
  const b = await request.json().catch(() => null)
  const str = (k: string) => (typeof b?.[k] === 'string' ? (b[k] as string).trim() : '')
  let creds: Record<string, string>
  let externalId: string
  let name: string
  let settings: Record<string, unknown> = {}
  if (b?.kind === 'email') {
    const user = str('user').toLowerCase()
    const password = str('password').replace(/\s+/g, '')
    const preset = MAIL_PRESETS[str('preset')]
    const host = preset?.host ?? str('host').toLowerCase()
    const port = preset?.port ?? (Number(b?.port) || 993)
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(user)) return NextResponse.json({ error: 'Enter the email address.' }, { status: 400 })
    if (password.length < 6) return NextResponse.json({ error: 'Paste the app password.' }, { status: 400 })
    if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(host)) return NextResponse.json({ error: 'Choose your email provider or enter the IMAP server.' }, { status: 400 })
    settings = { host, port, user }
    try {
      await testMailLogin({ host, port, user }, password)
    } catch (err) {
      return NextResponse.json({ error: err instanceof Error ? err.message : 'Could not sign in to the mailbox.' }, { status: 400 })
    }
    creds = { password }
    externalId = user
    name = `Enquiry emails (${user})`
  } else if (b?.kind === 'indiamart') {
    const key = str('key')
    if (key.length < 16) return NextResponse.json({ error: 'Paste the whole IndiaMART Pull API key.' }, { status: 400 })
    creds = { key }
    externalId = 'indiamart'
    name = 'IndiaMART'
  } else if (b?.kind === 'tradeindia') {
    const userId = str('user_id')
    const profileId = str('profile_id')
    const key = str('key')
    if (!userId || !profileId || key.length < 8) return NextResponse.json({ error: 'Paste the User ID, Profile ID and key.' }, { status: 400 })
    creds = { userId, profileId, key }
    externalId = userId
    name = 'TradeIndia'
  } else {
    return NextResponse.json({ error: 'Choose enquiry emails, IndiaMART or TradeIndia.' }, { status: 400 })
  }

  const db = supabaseAdmin()
  const { data: feed, error } = await db
    .from('lead_feeds')
    .upsert(
      {
        account_id: ctx.accountId,
        kind: b.kind,
        name,
        external_id: externalId,
        credentials_enc: encrypt(JSON.stringify(creds)),
        enabled: true,
        status: 'ok',
        last_error: null,
        synced_until: null,
        settings,
        created_by: ctx.userId,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'account_id,kind,external_id' },
    )
    .select('*')
    .single()
  if (error || !feed) return NextResponse.json({ error: error?.message ?? 'Could not save.' }, { status: 500 })

  // First check now: brings the last 7 days and proves the key works.
  const r = await runAnyFeed(db, feed)
  if (!r.ok && !r.retryLater) {
    await db.from('lead_feeds').delete().eq('id', feed.id)
    return NextResponse.json({ error: r.error }, { status: 400 })
  }
  return NextResponse.json({ id: feed.id, ...r }, { status: 201 })
}
