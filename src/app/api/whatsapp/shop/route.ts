import { NextResponse } from 'next/server'
import { getCurrentAccount, requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from '@/lib/rate-limit'
import { catalogRequests, checkCatalog, commerceSettings, findOrCreateCatalog, linkCatalog, loadShop, pushCatalog, ShopError, type ShopProduct } from '@/lib/whatsapp/shop'

// WhatsApp shop settings.
//   GET                          the catalog, cart settings and products that can be sent
//   PUT  { catalog_id, cart?, visible? }   link a Meta catalog and turn on the cart
//   POST { action: 'create' }    one button: make (or reuse) a catalog, link it, copy products in
//   POST { action: 'sync' }      copy products into the catalog
//   DELETE                       stop using the catalog here (the catalog itself is kept)

const APP = (process.env.NEXT_PUBLIC_APP_URL || 'https://orchidbird.com').replace(/\/+$/, '')

async function products(accountId: string): Promise<ShopProduct[]> {
  const db = supabaseAdmin()
  const out: ShopProduct[] = []
  for (let from = 0; from < 10000; from += 1000) {
    const { data, error } = await db
      .from('products')
      .select('id, name, description, image_url, price, price_currency, category, active, external_key, variants:product_variants(id, name, price, qty, sku, position)')
      .eq('account_id', accountId)
      .order('name')
      .range(from, from + 999)
    if (error) throw new ShopError('Could not read your products.')
    out.push(...((data ?? []) as unknown as ShopProduct[]).map((p) => ({ ...p, variants: [...(p.variants ?? [])].sort((a, b) => ((a as { position?: number }).position ?? 0) - ((b as { position?: number }).position ?? 0)) })))
    if (!data || data.length < 1000) break
  }
  return out
}

async function storeLink(accountId: string): Promise<{ token: string | null; brand: string }> {
  const db = supabaseAdmin()
  const [{ data: link }, { data: acc }] = await Promise.all([
    db.from('catalogue_links').select('token, title').eq('account_id', accountId).maybeSingle(),
    db.from('accounts').select('name').eq('id', accountId).maybeSingle(),
  ])
  return { token: (link?.token as string | null) ?? null, brand: ((link?.title as string | null) || (acc?.name as string | null) || 'Shop').slice(0, 100) }
}

const fail = (e: unknown) => NextResponse.json({ error: e instanceof Error ? e.message : 'Something went wrong.' }, { status: e instanceof ShopError ? 400 : 500 })

export async function GET() {
  try {
    const { accountId } = await getCurrentAccount()
    let shop
    try {
      shop = await loadShop(supabaseAdmin(), accountId)
    } catch (e) {
      if (e instanceof ShopError && /migration 121/.test(e.message)) return NextResponse.json({ needs121: true })
      throw e
    }
    if (!shop) return NextResponse.json({ whatsapp: false })
    const [list, settings, catalog] = await Promise.all([
      products(accountId),
      shop.catalogId ? commerceSettings(shop) : Promise.resolve(null),
      shop.catalogId ? checkCatalog(shop.token, shop.catalogId).catch((e) => ({ error: e instanceof Error ? e.message : 'Could not read the catalog.' })) : Promise.resolve(null),
    ])
    const { token, brand } = await storeLink(accountId)
    const { requests, skipped } = catalogRequests(list, { productUrl: (id) => `${APP}/c/${token ?? 'store'}/products/${id}`, brand })
    const ready = new Set(requests.filter((r) => r.method === 'UPDATE').map((r) => String(r.data.id)))
    return NextResponse.json({
      whatsapp: true,
      catalogId: shop.catalogId,
      catalog,
      settings,
      syncedAt: shop.syncedAt,
      note: shop.note,
      storeLink: !!token,
      skipped,
      // Products the inbox can send (synced to the catalog).
      products: list
        .filter((p) => p.active)
        .map((p) => ({
          id: p.id,
          name: p.name,
          image: p.image_url,
          category: p.category,
          options: (p.variants.length ? p.variants : [{ id: p.id, name: 'Default', price: p.price }]).filter((v) => ready.has(v.id)).map((v) => ({ id: v.id, name: v.name, price: v.price ?? p.price, currency: p.price_currency || 'USD' })),
        }))
        .filter((p) => p.options.length),
    })
  } catch (e) {
    return e instanceof ShopError ? fail(e) : toErrorResponse(e)
  }
}

export async function PUT(request: Request) {
  try {
    const { accountId } = await requireRole('admin')
    const b = (await request.json().catch(() => null)) as { catalog_id?: string; cart?: boolean; visible?: boolean } | null
    const shop = await loadShop(supabaseAdmin(), accountId)
    if (!shop) return NextResponse.json({ error: 'Connect WhatsApp first.' }, { status: 400 })
    const catalogId = (b?.catalog_id ?? shop.catalogId ?? '').trim()
    const catalog = await checkCatalog(shop.token, catalogId)
    const notes = await linkCatalog(shop, catalogId, { cart: b?.cart !== false, visible: b?.visible !== false })
    const { error } = await supabaseAdmin().from('whatsapp_config').update({ catalog_id: catalogId, catalog_sync_note: notes.join(' ') || null }).eq('account_id', accountId)
    if (error) return NextResponse.json({ error: 'Could not save. Run migration 121 first.' }, { status: 500 })
    return NextResponse.json({ ok: true, catalog, notes })
  } catch (e) {
    return e instanceof ShopError ? fail(e) : toErrorResponse(e)
  }
}

export async function POST(request: Request) {
  try {
    const { accountId, userId } = await requireRole('admin')
    const limit = checkRateLimit(`shop-sync:${userId}`, RATE_LIMITS.send)
    if (!limit.success) return rateLimitResponse(limit)
    const b = (await request.json().catch(() => null)) as { action?: string } | null
    if (b?.action !== 'sync' && b?.action !== 'create') return NextResponse.json({ error: 'Unknown action.' }, { status: 400 })
    const shop = await loadShop(supabaseAdmin(), accountId)
    if (!shop) return NextResponse.json({ error: 'Connect WhatsApp first.' }, { status: 400 })
    const { token, brand } = await storeLink(accountId)
    let created = false
    if (b.action === 'create') {
      const made = await findOrCreateCatalog(shop, `${brand} WhatsApp shop`)
      created = made.created
      await linkCatalog(shop, made.id, { cart: true, visible: true })
      const { error } = await supabaseAdmin().from('whatsapp_config').update({ catalog_id: made.id }).eq('account_id', accountId)
      if (error) return NextResponse.json({ error: 'Could not save. Run migration 121 first.' }, { status: 500 })
      shop.catalogId = made.id
    }
    if (!shop.catalogId) return NextResponse.json({ error: 'Link a catalog first.' }, { status: 400 })
    const { requests, skipped, marketplace } = catalogRequests(await products(accountId), { productUrl: (id) => `${APP}/c/${token ?? 'store'}/products/${id}`, brand })
    const sent = await pushCatalog(shop.token, shop.catalogId, requests)
    const updated = requests.filter((r) => r.method === 'UPDATE').length
    const note = `${created ? 'Your WhatsApp catalog is ready. ' : ''}${updated} item${updated === 1 ? '' : 's'} sent to the catalog${skipped.length ? `; ${skipped.length} skipped (no photo or price)` : ''}${marketplace ? `; ${marketplace} marketplace listing${marketplace === 1 ? '' : 's'} (Walmart, Amazon…) kept out` : ''}. Meta takes a few minutes to show them.`
    await supabaseAdmin().from('whatsapp_config').update({ catalog_synced_at: new Date().toISOString(), catalog_sync_note: note }).eq('account_id', accountId)
    return NextResponse.json({ ok: true, sent, updated, skipped, note })
  } catch (e) {
    return e instanceof ShopError ? fail(e) : toErrorResponse(e)
  }
}

export async function DELETE() {
  try {
    const { accountId } = await requireRole('admin')
    const shop = await loadShop(supabaseAdmin(), accountId)
    if (shop?.catalogId) await linkCatalog(shop, shop.catalogId, { cart: false, visible: false }).catch(() => undefined)
    await supabaseAdmin().from('whatsapp_config').update({ catalog_id: null, catalog_synced_at: null, catalog_sync_note: null }).eq('account_id', accountId)
    return NextResponse.json({ ok: true })
  } catch (e) {
    return e instanceof ShopError ? fail(e) : toErrorResponse(e)
  }
}
