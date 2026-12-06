import { NextResponse } from 'next/server'
import { getCurrentAccount, requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { encrypt } from '@/lib/whatsapp/encryption'
import { wixAdapter } from '@/lib/channels/wix'
import { normalizeShop, shopifyAdapter } from '@/lib/channels/shopify'
import { normalizeWooUrl, wooAdapter } from '@/lib/channels/woocommerce'
import { walmartAdapter } from '@/lib/channels/walmart'
import { AMAZON_MARKETPLACES, amazonAdapter } from '@/lib/channels/amazon'
import { ebayAdapter } from '@/lib/channels/ebay'
import type { ChannelAdapter } from '@/lib/channels/types'
import { CHANNEL_PUBLIC_COLUMNS, importCatalog, pullOrders, type ChannelRow } from '@/lib/channels/sync'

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

function buildAdapter(b: Record<string, unknown> | null): { adapter: ChannelAdapter; creds: Record<string, string> } | { error: string } {
  const str = (k: string) => (typeof b?.[k] === 'string' ? (b[k] as string).trim() : '')
  if (b?.kind === 'wix') {
    const siteId = str('site_id')
    const apiKey = str('api_key')
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(siteId))
      return { error: 'The site ID looks like 1a2b3c4d-1234-5678-9abc-1234567890ab.' }
    if (apiKey.length < 20) return { error: 'Paste the whole API key.' }
    return { adapter: wixAdapter({ apiKey, siteId }, null), creds: { apiKey } }
  }
  if (b?.kind === 'shopify') {
    const shop = normalizeShop(str('shop'))
    if (!shop) return { error: 'Enter the store address, e.g. yourstore.myshopify.com.' }
    const accessToken = str('access_token')
    const clientId = str('client_id')
    const clientSecret = str('client_secret')
    if (accessToken) return { adapter: shopifyAdapter({ shop, accessToken }), creds: { accessToken } }
    if (!clientId || !clientSecret) return { error: 'Paste the app’s Client ID and Client secret.' }
    return { adapter: shopifyAdapter({ shop, clientId, clientSecret }), creds: { clientId, clientSecret } }
  }
  if (b?.kind === 'woocommerce') {
    const url = normalizeWooUrl(str('url'))
    if (!url) return { error: 'Enter the store address with https, e.g. https://shop.example.com.' }
    const key = str('consumer_key')
    const secret = str('consumer_secret')
    if (!key.startsWith('ck_') || !secret.startsWith('cs_')) return { error: 'The Consumer key starts with ck_ and the secret with cs_.' }
    return { adapter: wooAdapter({ url, key, secret }), creds: { key, secret } }
  }
  if (b?.kind === 'walmart') {
    const clientId = str('client_id')
    const clientSecret = str('client_secret')
    if (clientId.length < 10 || clientSecret.length < 10) return { error: 'Paste the whole Client ID and Client Secret from Walmart.' }
    return { adapter: walmartAdapter({ clientId, clientSecret }), creds: { clientId, clientSecret } }
  }
  if (b?.kind === 'amazon') {
    const marketplaceId = str('marketplace_id')
    const sellerId = str('seller_id')
    const clientId = str('client_id')
    const clientSecret = str('client_secret')
    const refreshToken = str('refresh_token')
    if (!AMAZON_MARKETPLACES[marketplaceId]) return { error: 'Choose the Amazon marketplace you sell in.' }
    if (!/^[A-Z0-9]{8,20}$/.test(sellerId)) return { error: 'The Seller ID (Merchant Token) is letters and numbers, like A1B2C3D4E5F6G7.' }
    if (!clientId.startsWith('amzn1.') || clientSecret.length < 10) return { error: 'Paste the LWA Client ID (amzn1.application-oa2-client…) and Client Secret.' }
    if (!refreshToken.startsWith('Atzr|')) return { error: 'The Refresh Token starts with Atzr|.' }
    const creds = { clientId, clientSecret, refreshToken, sellerId, marketplaceId }
    return { adapter: amazonAdapter(creds), creds }
  }
  if (b?.kind === 'ebay') {
    const clientId = str('client_id')
    const clientSecret = str('client_secret')
    const refreshToken = str('refresh_token')
    if (clientId.length < 10 || clientSecret.length < 10) return { error: 'Paste the App ID and Cert ID from your eBay Production keyset.' }
    if (refreshToken.length < 20) return { error: 'Paste the whole refresh token from eBay User Tokens.' }
    const creds = { clientId, clientSecret, refreshToken }
    return { adapter: ebayAdapter(creds), creds }
  }
  return { error: 'Choose Wix, Shopify, WooCommerce, Walmart, Amazon or eBay.' }
}

export async function POST(request: Request) {
  let ctx
  try {
    ctx = await requireRole('admin')
  } catch (err) {
    return toErrorResponse(err)
  }
  const b = (await request.json().catch(() => null)) as Record<string, unknown> | null
  const built = buildAdapter(b)
  if ('error' in built) return NextResponse.json({ error: built.error }, { status: 400 })
  const { adapter, creds } = built

  // Check the credentials work before saving them.
  let info
  try {
    info = await adapter.connect()
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : `Could not connect to ${adapter.label}.` }, { status: 400 })
  }
  const name = (typeof b?.name === 'string' && b.name.trim() ? b.name.trim() : info.name || `${adapter.label} store`).slice(0, 120)

  const db = supabaseAdmin()
  const { data: ch, error } = await db
    .from('sales_channels')
    .upsert(
      {
        account_id: ctx.accountId,
        kind: adapter.kind,
        name,
        external_id: info.externalId,
        credentials_enc: encrypt(JSON.stringify(creds)),
        catalog_version: info.catalogVersion ?? null,
        currency: info.currency ?? null,
        settings: info.settings ?? {},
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
  const result: Record<string, unknown> = { id: row.id, catalog_version: info.catalogVersion ?? null }
  try {
    result.orders = await pullOrders(db, row, adapter)
  } catch (err) {
    result.orders_error = err instanceof Error ? err.message : 'Order sync failed'
  }
  if (adapter.canImportProducts()) {
    try {
      result.products = await importCatalog(db, row, adapter)
    } catch (err) {
      result.products_error = err instanceof Error ? err.message : 'Product import failed'
    }
  } else {
    result.products_error = info.productsUnsupported ?? 'Product import is not available for this store yet.'
  }
  return NextResponse.json(result, { status: 201 })
}
