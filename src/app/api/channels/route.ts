import { NextResponse } from 'next/server'
import { getCurrentAccount, requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { encrypt } from '@/lib/whatsapp/encryption'
import { getCatalogVersion, searchOrdersPage, WixError } from '@/lib/channels/wix'
import { CHANNEL_PUBLIC_COLUMNS, importCatalog, isV3, pullOrders, type ChannelRow } from '@/lib/channels/sync'

// Website stores & marketplaces. The access key is stored encrypted and
// never returned.

export async function GET() {
  try {
    const { supabase, accountId } = await getCurrentAccount()
    const db = supabaseAdmin()
    const [{ data: channels }, { data: orders }] = await Promise.all([
      db.from('sales_channels').select(CHANNEL_PUBLIC_COLUMNS).eq('account_id', accountId).order('created_at'),
      supabase
        .from('channel_orders')
        .select('id, channel_id, number, status, payment_status, fulfillment_status, currency, total, buyer_name, buyer_email, buyer_phone, country, items, ordered_at, stock_applied_at, stock_note')
        .eq('account_id', accountId)
        .order('ordered_at', { ascending: false })
        .limit(100),
    ])
    const ids = (channels ?? []).map((c) => c.id)
    const counts: Record<string, number> = {}
    for (const id of ids) {
      const { count } = await supabase.from('channel_listings').select('id', { count: 'exact', head: true }).eq('channel_id', id)
      counts[id] = count ?? 0
    }
    return NextResponse.json({
      channels: (channels ?? []).map((c) => ({ ...c, listings: counts[c.id] ?? 0 })),
      orders: orders ?? [],
    })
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
  if (b?.kind !== 'wix') return NextResponse.json({ error: 'Only Wix can be connected right now.' }, { status: 400 })
  const siteId = typeof b?.site_id === 'string' ? b.site_id.trim() : ''
  const apiKey = typeof b?.api_key === 'string' ? b.api_key.trim() : ''
  const name = (typeof b?.name === 'string' && b.name.trim() ? b.name.trim() : 'Wix store').slice(0, 120)
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(siteId)) {
    return NextResponse.json({ error: 'The site ID looks like 1a2b3c4d-1234-5678-9abc-1234567890ab.' }, { status: 400 })
  }
  if (apiKey.length < 20) return NextResponse.json({ error: 'Paste the whole API key.' }, { status: 400 })

  // Check the key works for this site before saving it.
  const creds = { apiKey, siteId }
  let catalogVersion: string
  try {
    catalogVersion = await getCatalogVersion(creds)
    await searchOrdersPage(creds, new Date().toISOString(), null)
  } catch (err) {
    const msg = err instanceof WixError || err instanceof Error ? err.message : 'Could not connect to Wix.'
    return NextResponse.json({ error: msg }, { status: 400 })
  }

  const db = supabaseAdmin()
  const { data: ch, error } = await db
    .from('sales_channels')
    .upsert(
      {
        account_id: ctx.accountId,
        kind: 'wix',
        name,
        external_id: siteId.toLowerCase(),
        credentials_enc: encrypt(apiKey),
        catalog_version: catalogVersion,
        status: 'ok',
        last_error: null,
        created_by: ctx.userId,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'account_id,kind,external_id' },
    )
    .select('*')
    .single()
  if (error || !ch) return NextResponse.json({ error: error?.message ?? 'Could not save.' }, { status: 500 })

  // First sync now, so the owner sees products and orders straight away.
  const row = ch as ChannelRow
  const result: Record<string, unknown> = { id: row.id, catalog_version: catalogVersion }
  try {
    result.orders = await pullOrders(db, row, creds)
  } catch (err) {
    result.orders_error = err instanceof Error ? err.message : 'Order sync failed'
  }
  if (isV3(catalogVersion)) {
    try {
      result.products = await importCatalog(db, row, creds)
    } catch (err) {
      result.products_error = err instanceof Error ? err.message : 'Product import failed'
    }
  } else {
    result.products_error = 'This store uses the older Wix catalog. Orders sync now; product import for it is coming next.'
  }
  return NextResponse.json(result, { status: 201 })
}
