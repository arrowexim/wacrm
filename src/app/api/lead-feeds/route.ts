import { NextResponse } from 'next/server'
import { getCurrentAccount, requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { encrypt } from '@/lib/whatsapp/encryption'
import { FEED_PUBLIC_COLUMNS, runFeed, type FeedRow } from '@/lib/leads/feeds'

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
  if (b?.kind === 'indiamart') {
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
    return NextResponse.json({ error: 'Choose IndiaMART or TradeIndia.' }, { status: 400 })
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
        created_by: ctx.userId,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'account_id,kind,external_id' },
    )
    .select('*')
    .single()
  if (error || !feed) return NextResponse.json({ error: error?.message ?? 'Could not save.' }, { status: 500 })

  // First check now: brings the last 7 days and proves the key works.
  const r = await runFeed(db, feed as FeedRow)
  if (!r.ok && !r.retryLater) {
    await db.from('lead_feeds').delete().eq('id', feed.id)
    return NextResponse.json({ error: r.error }, { status: 400 })
  }
  return NextResponse.json({ id: feed.id, ...r }, { status: 201 })
}
