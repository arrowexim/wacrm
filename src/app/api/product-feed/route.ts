import { NextResponse } from 'next/server'
import { getCurrentAccount, requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { loadFeed } from '@/lib/channels/feed-data'
import { newShareToken } from '@/lib/share'

const SITE = () => (process.env.NEXT_PUBLIC_SITE_URL || 'https://crm.arrowexim.com').replace(/\/$/, '')

/** Feed link, what's in it and what Google / Meta last read. */
export async function GET() {
  try {
    const { accountId } = await getCurrentAccount()
    const db = supabaseAdmin()
    const [{ data: feed }, { data: acc }] = await Promise.all([
      db.from('product_feeds').select('token, enabled, brand, google_on, meta_on, last_read_at, last_reader').eq('account_id', accountId).maybeSingle(),
      db.from('accounts').select('name').eq('id', accountId).maybeSingle(),
    ])
    const brand = (feed?.brand as string | null)?.trim() || (acc?.name as string | undefined) || 'Store'
    const built = await loadFeed(db, accountId, brand)
    return NextResponse.json({
      feed: feed
        ? { ...feed, url: `${SITE()}/api/feed/${feed.token}.xml`, token: undefined }
        : null,
      brand,
      items: built.items.length,
      products: built.products,
      skipped: built.skipped,
      sample: built.items.slice(0, 3),
    })
  } catch (err) {
    return toErrorResponse(err)
  }
}

/** Make the feed link (or a new one: the old address stops working). */
export async function POST() {
  try {
    const ctx = await requireRole('admin')
    const { error } = await supabaseAdmin()
      .from('product_feeds')
      .upsert({ account_id: ctx.accountId, token: newShareToken(), enabled: true, updated_at: new Date().toISOString() }, { onConflict: 'account_id' })
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ ok: true })
  } catch (err) {
    return toErrorResponse(err)
  }
}

export async function PATCH(request: Request) {
  try {
    const ctx = await requireRole('admin')
    const b = (await request.json().catch(() => null)) as Record<string, unknown> | null
    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() }
    for (const k of ['enabled', 'google_on', 'meta_on'] as const) if (typeof b?.[k] === 'boolean') patch[k] = b[k]
    if (typeof b?.brand === 'string') patch.brand = b.brand.trim().slice(0, 70) || null
    const { data, error } = await supabaseAdmin().from('product_feeds').update(patch).eq('account_id', ctx.accountId).select('account_id').maybeSingle()
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    if (!data) return NextResponse.json({ error: 'Turn the feed on first.' }, { status: 404 })
    return NextResponse.json({ ok: true })
  } catch (err) {
    return toErrorResponse(err)
  }
}
