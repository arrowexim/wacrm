// ============================================================
// Store sync for every connector (Wix, Shopify, WooCommerce, Walmart, Amazon, eBay): store
// products → OrchidBird, store orders → OrchidBird orders and stock, OrchidBird
// stock → store (opt-in). Used by the API and the cron.
// ============================================================

import { fetchAllPages } from '@/lib/supabase/paged-query'
import type { supabaseAdmin } from '@/lib/automations/admin-client'
import { decrypt, encrypt } from '@/lib/whatsapp/encryption'
import { applyMove } from '@/lib/inventory'
import { normName } from '@/lib/inventory/names'
import { alertOwner, markBroken } from '@/lib/sales/owner-alert'
import { wixAdapter } from './wix'
import { shopifyAdapter } from './shopify'
import { wooAdapter } from './woocommerce'
import { walmartAdapter } from './walmart'
import { amazonAdapter } from './amazon'
import { ebayAdapter } from './ebay'
import { etsyAdapter } from './etsy'
import { bigcommerceAdapter } from './bigcommerce'
import { squarespaceAdapter } from './squarespace'
import { tiktokAdapter, tiktokStored } from './tiktok'
import { isSale, storeQty, type ChannelAdapter, type MappedOrder } from './types'

type Db = ReturnType<typeof supabaseAdmin>

export interface ChannelRow {
  id: string
  account_id: string
  kind: string
  name: string
  external_id: string
  credentials_enc: string
  catalog_version: string | null
  currency: string | null
  import_orders: boolean
  push_stock: boolean
  orders_synced_until: string | null
  created_at: string
  created_by: string | null
  settings?: Record<string, unknown> | null
}

export const CHANNEL_PUBLIC_COLUMNS =
  'id, kind, name, external_id, catalog_version, currency, import_orders, push_stock, status, last_error, products_synced_at, orders_synced_until, stock_pushed_at, created_at, settings'

/** Stored credentials: JSON, or (older Wix rows) the bare API key. */
export function readCredentials(enc: string): Record<string, string> {
  const raw = decrypt(enc)
  if (raw.trim().startsWith('{')) {
    try {
      return JSON.parse(raw) as Record<string, string>
    } catch {
      /* fall through */
    }
  }
  return { apiKey: raw }
}

export function adapterFor(
  ch: Pick<ChannelRow, 'kind' | 'credentials_enc' | 'external_id' | 'catalog_version' | 'settings'> & { id?: string },
  db?: Db,
): ChannelAdapter {
  const c = readCredentials(ch.credentials_enc)
  if (ch.kind === 'wix') return wixAdapter({ apiKey: c.apiKey, siteId: ch.external_id }, ch.catalog_version)
  if (ch.kind === 'shopify')
    return shopifyAdapter(
      { shop: ch.external_id, clientId: c.clientId, clientSecret: c.clientSecret, accessToken: c.accessToken },
      ch.settings ?? {},
    )
  if (ch.kind === 'woocommerce') return wooAdapter({ url: ch.external_id, key: c.key, secret: c.secret })
  if (ch.kind === 'walmart') return walmartAdapter({ clientId: c.clientId, clientSecret: c.clientSecret })
  if (ch.kind === 'amazon')
    return amazonAdapter({ clientId: c.clientId, clientSecret: c.clientSecret, refreshToken: c.refreshToken, sellerId: c.sellerId, marketplaceId: c.marketplaceId })
  if (ch.kind === 'ebay') return ebayAdapter({ clientId: c.clientId, clientSecret: c.clientSecret, refreshToken: c.refreshToken })
  if (ch.kind === 'etsy')
    // Etsy gives a new refresh token on every renewal: save it at once.
    return etsyAdapter({ keystring: c.keystring, secret: c.secret, refreshToken: c.refreshToken, shopId: c.shopId }, async (next) => {
      if (!db || !ch.id) return
      await db.from('sales_channels').update({ credentials_enc: encrypt(JSON.stringify(next)) }).eq('id', ch.id)
    })
  if (ch.kind === 'bigcommerce') return bigcommerceAdapter({ storeHash: ch.external_id, accessToken: c.accessToken })
  if (ch.kind === 'squarespace') return squarespaceAdapter({ apiKey: c.apiKey })
  if (ch.kind === 'tiktok')
    // TikTok renews its access token every few days: save each renewal.
    return tiktokAdapter(
      { appKey: c.appKey, appSecret: c.appSecret, accessToken: c.accessToken, accessExpires: Number(c.accessExpires) || 0, refreshToken: c.refreshToken, shopCipher: c.shopCipher, shopId: ch.external_id },
      async (next) => {
        if (!db || !ch.id) return
        await db.from('sales_channels').update({ credentials_enc: encrypt(JSON.stringify(tiktokStored(next))) }).eq('id', ch.id)
      },
    )
  throw new Error(`${ch.kind} is not supported yet.`)
}

const chunk = <T,>(arr: T[], n: number) => {
  const out: T[][] = []
  for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n))
  return out
}

// ---------------- Products ----------------

export interface ImportSummary {
  products_created: number
  variants_created: number
  linked_by_sku: number
  linked_by_name?: number
  /** Store products with no match in OrchidBird (not created: link them by hand or turn on "Add new products"). */
  unmatched?: number
  listings: number
  details_updated?: number
}

/**
 * Every row of a query, page by page: the database returns at most
 * 1000 rows per read, and a store can have thousands of options.
 */
async function allRows<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<{ data: T[] }> {
  return { data: await fetchAllPages<T>(page as (a: number, b: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>) }
}

export async function importCatalog(db: Db, ch: ChannelRow, adapter: ChannelAdapter): Promise<ImportSummary> {
  if (!adapter.canImportProducts()) {
    throw new Error(`Product import is not available for this ${adapter.label} store yet. Orders still sync.`)
  }
  const groups = await adapter.listCatalog()
  const acc = ch.account_id
  const productKey = (pid: string) => `${ch.kind}:${ch.external_id}:${pid}`

  // What OrchidBird already has.
  const [{ data: listings }, { data: products }, { data: allVariants }] = await Promise.all([
    allRows<{ variant_id: string; external_product_id: string; external_variant_id: string }>((a, b) =>
      db.from('channel_listings').select('variant_id, external_product_id, external_variant_id').eq('channel_id', ch.id).order('id').range(a, b),
    ),
    allRows<{ id: string; external_key: string | null; name: string; active: boolean }>((a, b) =>
      db.from('products').select('id, external_key, name, active').eq('account_id', acc).order('id').range(a, b),
    ),
    allRows<{ id: string; product_id: string; sku: string | null; name: string }>((a, b) =>
      db.from('product_variants').select('id, product_id, sku, name').eq('account_id', acc).order('id').range(a, b),
    ),
  ])
  const listed = new Map((listings ?? []).map((l) => [`${l.external_product_id}|${l.external_variant_id}`, l.variant_id as string]))
  const productByKey = new Map((products ?? []).filter((p) => p.external_key).map((p) => [p.external_key as string, p.id as string]))
  // Name → product, only when one active product has that name.
  const nameCount = new Map<string, number>()
  for (const p of products ?? []) if (p.active !== false) nameCount.set(normName(p.name), (nameCount.get(normName(p.name)) ?? 0) + 1)
  const byName = new Map<string, string>()
  for (const p of products ?? []) if (p.active !== false && nameCount.get(normName(p.name)) === 1) byName.set(normName(p.name), p.id as string)
  const variantsOf = new Map<string, { id: string; name: string }[]>()
  for (const v of allVariants ?? []) variantsOf.set(v.product_id as string, [...(variantsOf.get(v.product_id as string) ?? []), { id: v.id as string, name: String(v.name) }])
  // New store products become OrchidBird products only when the business turns it on.
  const createNew = (ch.settings as Record<string, unknown> | null | undefined)?.create_products === true
  const unmatched: { name: string; sku: string | null }[] = []
  const variantById = new Map((allVariants ?? []).map((v) => [v.id as string, v]))
  // SKU → variant, only when the SKU is unique in OrchidBird.
  const skuCount = new Map<string, number>()
  for (const v of allVariants ?? []) if (v.sku) skuCount.set(String(v.sku).toLowerCase(), (skuCount.get(String(v.sku).toLowerCase()) ?? 0) + 1)
  const bySku = new Map<string, string>()
  for (const v of allVariants ?? []) {
    const k = v.sku ? String(v.sku).toLowerCase() : null
    if (k && skuCount.get(k) === 1) bySku.set(k, v.id as string)
  }

  const summary: ImportSummary = { products_created: 0, variants_created: 0, linked_by_sku: 0, listings: 0 }
  const currency = ch.currency ?? 'USD'

  // 1. Decide each variant: already listed, linked by SKU, or new.
  type Pending = { group: (typeof groups)[number]; v: (typeof groups)[number]['variants'][number] }
  const linkRows: { variant_id: string; group: Pending['group']; v: Pending['v'] }[] = []
  const toCreate: Pending[] = []
  for (const g of groups) {
    for (const v of g.variants) {
      const known = listed.get(`${g.externalProductId}|${v.externalVariantId}`)
      if (known && variantById.has(known)) {
        linkRows.push({ variant_id: known, group: g, v })
        continue
      }
      const skuMatch = v.sku ? bySku.get(v.sku.toLowerCase()) : undefined
      if (skuMatch) {
        linkRows.push({ variant_id: skuMatch, group: g, v })
        bySku.delete(v.sku!.toLowerCase()) // one Wix variant per OrchidBird variant
        summary.linked_by_sku++
        continue
      }
      // Same product name already in OrchidBird: link to its matching option.
      const pid = byName.get(normName(g.name))
      if (pid) {
        const opts = variantsOf.get(pid) ?? []
        const hit = opts.find((o) => o.name.toLowerCase() === v.name.toLowerCase()) ?? (opts.length === 1 && g.variants.length === 1 ? opts[0] : undefined)
        if (hit) {
          linkRows.push({ variant_id: hit.id, group: g, v })
          summary.linked_by_name = (summary.linked_by_name ?? 0) + 1
          continue
        }
      }
      if (!createNew && !productByKey.has(productKey(g.externalProductId))) {
        if (unmatched.length < 200) unmatched.push({ name: v.name && v.name !== 'Default' ? `${g.name} · ${v.name}` : g.name, sku: v.sku ?? null })
        summary.unmatched = (summary.unmatched ?? 0) + 1
        continue
      }
      toCreate.push({ group: g, v })
    }
  }

  // 2. Products for the new variants (one per Wix product, found again by key).
  const needProducts = [...new Map(toCreate.map((p) => [p.group.externalProductId, p.group])).values()].filter(
    (g) => !productByKey.has(productKey(g.externalProductId)),
  )
  for (const part of chunk(needProducts, 300)) {
    const { data, error } = await db
      .from('products')
      .insert(
        part.map((g) => ({
          account_id: acc,
          name: g.name,
          image_url: g.imageUrl,
          option_name: g.variants.length > 1 || g.variants[0]?.name !== 'Default' ? g.optionName : null,
          price: g.variants.length === 1 ? g.variants[0].price : null,
          price_currency: currency,
          unit: 'piece',
          category: `${adapter.label} store`,
          external_key: productKey(g.externalProductId),
        })),
      )
      .select('id, external_key')
    if (error) throw new Error(`Could not save products: ${error.message}`)
    for (const p of data ?? []) productByKey.set(p.external_key as string, p.id as string)
    summary.products_created += data?.length ?? 0
  }

  // 3. New variants. A product may already hold a variant with that name.
  const existingNames = new Map<string, string>() // `${productId}|${lower name}` → variant id
  for (const v of allVariants ?? []) existingNames.set(`${v.product_id}|${String(v.name).toLowerCase()}`, v.id as string)
  const newVariantRows: { row: Record<string, unknown>; p: Pending }[] = []
  const batchNames = new Set<string>()
  for (const p of toCreate) {
    const productId = productByKey.get(productKey(p.group.externalProductId))
    if (!productId) continue
    const nameKey = `${productId}|${p.v.name.toLowerCase()}`
    const same = existingNames.get(nameKey)
    if (same) {
      linkRows.push({ variant_id: same, group: p.group, v: p.v })
      continue
    }
    // Two store options with the same name on one product: keep the first.
    if (batchNames.has(nameKey)) continue
    batchNames.add(nameKey)
    newVariantRows.push({
      p,
      row: {
        account_id: acc,
        product_id: productId,
        name: p.v.name,
        sku: p.v.sku,
        price: p.v.price,
        position: p.group.variants.indexOf(p.v),
      },
    })
  }
  for (const part of chunk(newVariantRows, 500)) {
    const { data, error } = await db.from('product_variants').insert(part.map((x) => x.row)).select('id, product_id, name')
    if (error) throw new Error(`Could not save product options: ${error.message}`)
    const idOf = new Map((data ?? []).map((d) => [`${d.product_id}|${String(d.name).toLowerCase()}`, d.id as string]))
    for (const x of part) {
      const id = idOf.get(`${x.row.product_id}|${String(x.row.name).toLowerCase()}`)
      if (!id) continue
      linkRows.push({ variant_id: id, group: x.p.group, v: x.p.v })
      summary.variants_created++
      // Opening stock: only when Wix tracks a quantity for it.
      if (x.p.v.tracked && (x.p.v.qty ?? 0) > 0) {
        await applyMove(db, {
          accountId: acc,
          variantId: id,
          qtyChange: x.p.v.qty!,
          reason: 'count',
          note: `Opening stock from ${ch.name}`,
        })
      }
    }
  }

  // 4. Listings (upsert keeps one row per Wix variant).
  const now = new Date().toISOString()
  const listingRows = linkRows.map((l) => ({
    account_id: acc,
    channel_id: ch.id,
    variant_id: l.variant_id,
    external_product_id: l.group.externalProductId,
    external_variant_id: l.v.externalVariantId,
    inventory_item_id: l.v.inventoryItemId,
    inventory_revision: l.v.revision,
    tracked: l.v.tracked,
    updated_at: now,
  }))
  for (const part of chunk(listingRows, 500)) {
    const { error } = await db.from('channel_listings').upsert(part, { onConflict: 'channel_id,external_product_id,external_variant_id' })
    if (error) throw new Error(`Could not link products: ${error.message}`)
  }
  summary.listings = listingRows.length
  await db
    .from('sales_channels')
    .update({ products_synced_at: now, updated_at: now, settings: { ...((ch.settings as Record<string, unknown> | null) ?? {}), unmatched, unmatched_at: now } })
    .eq('id', ch.id)
  // 5. Page link, description and photo per product (Google / Meta feeds).
  if (adapter.productDetails) {
    try {
      const details = await adapter.productDetails()
      const updates = [...details.entries()]
        .map(([pid, d]) => ({ id: productByKey.get(productKey(pid)), d }))
        .filter((u): u is { id: string; d: (typeof u)['d'] } => !!u.id)
      for (const part of chunk(updates, 20)) {
        await Promise.all(
          part.map((u) =>
            db
              .from('products')
              .update({
                page_url: u.d.pageUrl,
                ...(u.d.description ? { description: u.d.description } : {}),
                ...(u.d.imageUrl ? { image_url: u.d.imageUrl } : {}),
                feed_hidden: !u.d.visible,
              })
              .eq('id', u.id),
          ),
        )
      }
      summary.details_updated = updates.length
    } catch (err) {
      console.warn('[channels] product details failed', err)
    }
  }

  return summary
}

// ---------------- Orders ----------------

export interface OrdersSummary {
  fetched: number
  new_sales: number
  stock_moves: number
}

export async function pullOrders(db: Db, ch: ChannelRow, adapter: ChannelAdapter, opts: { maxPages?: number } = {}): Promise<OrdersSummary> {
  // Always "...Z": the database returns "+00:00", which Wix rejects as a date filter.
  const since = new Date(ch.orders_synced_until ?? Date.now() - 30 * 24 * 3600 * 1000).toISOString()
  const summary: OrdersSummary = { fetched: 0, new_sales: 0, stock_moves: 0 }
  let cursor: string | null = null
  let until = since
  const all: MappedOrder[] = []
  for (let page = 0; page < (opts.maxPages ?? 5); page++) {
    const r = await adapter.ordersPage(since, cursor)
    for (const m of r.orders) {
      all.push(m)
      if (m.external_updated_at && m.external_updated_at > until) until = m.external_updated_at
    }
    cursor = r.next
    if (!cursor) break
  }
  summary.fetched = all.length
  if (!all.length) return summary

  const { data: before } = await db
    .from('channel_orders')
    .select('external_id, stock_applied_at')
    .eq('channel_id', ch.id)
    .in('external_id', all.map((o) => o.external_id))
  const seen = new Map((before ?? []).map((b) => [b.external_id as string, b]))

  const now = new Date().toISOString()
  for (const part of chunk(all, 200)) {
    const { error } = await db.from('channel_orders').upsert(
      part.map((o) => ({ ...o, account_id: ch.account_id, channel_id: ch.id, updated_at: now })),
      { onConflict: 'channel_id,external_id' },
    )
    if (error) throw new Error(`Could not save orders: ${error.message}`)
  }
  if (!ch.currency && all[0].currency) {
    await db.from('sales_channels').update({ currency: all[0].currency }).eq('id', ch.id)
  }

  // Stock: each paid order is taken off stock exactly once.
  const saleIds = all.filter(isSale).map((o) => o.external_id)
  const { data: rows } = saleIds.length
    ? await db
        .from('channel_orders')
        .select('id, external_id, number, items, total, currency, buyer_name, country, ordered_at, status, payment_status')
        .eq('channel_id', ch.id)
        .in('external_id', saleIds)
        .is('stock_applied_at', null)
    : { data: [] as never[] }
  if (rows?.length) {
    const { data: listings } = await allRows<{ variant_id: string; external_product_id: string; external_variant_id: string }>((a, b) =>
      db.from('channel_listings').select('variant_id, external_product_id, external_variant_id').eq('channel_id', ch.id).order('id').range(a, b),
    )
    const byVariant = new Map((listings ?? []).map((l) => [`${l.external_product_id}|${l.external_variant_id}`, l.variant_id as string]))
    const byProduct = new Map<string, string[]>()
    for (const l of listings ?? []) byProduct.set(l.external_product_id, [...(byProduct.get(l.external_product_id) ?? []), l.variant_id])

    for (const row of rows) {
      const old = !!row.ordered_at && row.ordered_at < ch.created_at
      const { data: claimed } = await db
        .from('channel_orders')
        .update({ stock_applied_at: now, stock_note: old ? 'Placed before the store was connected: stock not changed.' : null })
        .eq('id', row.id)
        .is('stock_applied_at', null)
        .select('id')
      if (!claimed?.length || old) continue

      const missing: string[] = []
      for (const it of (row.items ?? []) as MappedOrder['items']) {
        const pid = it.external_product_id ?? ''
        let variantId = byVariant.get(`${pid}|${it.external_variant_id ?? ''}`)
        if (!variantId && (byProduct.get(pid)?.length ?? 0) === 1) variantId = byProduct.get(pid)![0]
        if (!variantId || !(it.qty > 0)) {
          missing.push(it.name)
          continue
        }
        await applyMove(db, {
          accountId: ch.account_id,
          variantId,
          qtyChange: -it.qty,
          reason: 'sale',
          note: `${ch.name} order #${row.number ?? row.external_id}`,
        })
        summary.stock_moves++
      }
      if (missing.length) {
        await db
          .from('channel_orders')
          .update({ stock_note: `Not in OrchidBird stock: ${missing.join(', ').slice(0, 400)}` })
          .eq('id', row.id)
      }
      if (!seen.has(row.external_id as string)) {
        summary.new_sales++
        const items = ((row.items ?? []) as MappedOrder['items'])
          .map((i) => `${i.qty} × ${i.name}${i.option ? ` (${i.option})` : ''}`)
          .join('\n')
        await alertOwner({
          accountId: ch.account_id,
          kind: 'order',
          click: '/store/orders',
          title: `New ${ch.name} order #${row.number ?? ''}: ${row.currency ?? ''} ${row.total ?? ''}`,
          message: `${row.buyer_name ?? 'Buyer'}${row.country ? `, ${row.country}` : ''}\n${items}`,
          priority: 'high',
        })
      }
    }
  }

  await db.from('sales_channels').update({ orders_synced_until: until, updated_at: now }).eq('id', ch.id)
  return summary
}

// ---------------- Stock to the store ----------------

export interface PushSummary {
  checked: number
  updated: number
  failed: number
}

/**
 * Send OrchidBird quantities to Wix for linked variants whose stock is
 * managed in OrchidBird (at least one stock move). Off unless the owner
 * turns on "Send stock to Wix".
 */
export async function pushStock(db: Db, ch: ChannelRow, adapter: ChannelAdapter): Promise<PushSummary> {
  const summary: PushSummary = { checked: 0, updated: 0, failed: 0 }
  if (!ch.push_stock || !adapter.canPushStock()) return summary
  const { data: listings } = await allRows<Record<string, unknown> & { id: string; variant_id: string; inventory_item_id: string | null }>((a, b) =>
    db
      .from('channel_listings')
      .select('id, variant_id, external_product_id, external_variant_id, inventory_item_id, pushed_qty, variant:product_variants(qty)')
      .eq('channel_id', ch.id)
      .order('id')
      .range(a, b),
  )
  const rows = (listings ?? []).filter((l) => l.inventory_item_id)
  if (!rows.length) return summary

  const managed = new Set<string>()
  for (const part of chunk([...new Set(rows.map((r) => r.variant_id as string))], 300)) {
    const { data } = await db.from('inventory_moves').select('variant_id').eq('account_id', ch.account_id).in('variant_id', part).limit(100000)
    for (const d of data ?? []) managed.add(d.variant_id as string)
  }
  const qtyOf = (r: (typeof rows)[number]) => {
    const v = r.variant as unknown as { qty: number } | { qty: number }[] | null
    return storeQty(Array.isArray(v) ? (v[0]?.qty ?? 0) : (v?.qty ?? 0))
  }
  const due = rows.filter((r) => managed.has(r.variant_id as string) && Number(r.pushed_qty ?? -1) !== qtyOf(r))
  summary.checked = rows.length
  if (!due.length) return summary

  // Fresh revisions where the store needs them (Wix changes them on every stock change).
  const live = adapter.freshRevisions ? await adapter.freshRevisions() : null
  const now = new Date().toISOString()
  for (const part of chunk(due, 1000)) {
    const send = live ? part.filter((r) => live.has(r.inventory_item_id as string)) : part
    if (!send.length) continue
    const results = await adapter.setStock(
      send.map((r) => ({
        inventoryItemId: r.inventory_item_id as string,
        revision: live?.get(r.inventory_item_id as string) ?? null,
        quantity: qtyOf(r),
      })),
    )
    const byId = new Map(results.map((x) => [x.id, x]))
    for (const r of send) {
      const res = byId.get(r.inventory_item_id as string)
      if (res && res.ok) {
        summary.updated++
        await db
          .from('channel_listings')
          .update({ pushed_qty: qtyOf(r), inventory_revision: res.revision ?? null, tracked: true, updated_at: now })
          .eq('id', r.id)
      } else summary.failed++
    }
  }
  await db.from('sales_channels').update({ stock_pushed_at: now, updated_at: now }).eq('id', ch.id)
  return summary
}

// ---------------- One full run (cron and "Sync now") ----------------

export async function runChannel(db: Db, ch: ChannelRow, what: 'all' | 'products' | 'orders' | 'stock' = 'all') {
  const result: Record<string, unknown> = {}
  try {
    const adapter = adapterFor(ch, db)
    if (what === 'products') result.products = await importCatalog(db, ch, adapter)
    if ((what === 'all' || what === 'orders') && ch.import_orders) result.orders = await pullOrders(db, ch, adapter)
    if (what === 'all' || what === 'stock') result.stock = await pushStock(db, ch, adapter)
    await db.from('sales_channels').update({ status: 'ok', last_error: null }).eq('id', ch.id)
    return { ok: true as const, ...result }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Sync failed'
    await markBroken(db, { table: 'sales_channels', id: ch.id, accountId: ch.account_id, name: ch.name, message, link: '/store/marketplaces' })
    return { ok: false as const, error: message, ...result }
  }
}
