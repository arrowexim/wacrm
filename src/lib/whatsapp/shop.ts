// WhatsApp shop: the Meta catalog linked to the business's WhatsApp
// number. OrchidBird products are copied into it (one catalog item per
// option, retailer id = the option's id), buyers see them as product
// cards and a cart inside WhatsApp, and a cart they send becomes a store
// order waiting for payment.

import type { SupabaseClient } from '@supabase/supabase-js'
import { decrypt } from '@/lib/whatsapp/encryption'
import { META_API_BASE } from '@/lib/whatsapp/meta-api'

export interface ShopConfig {
  catalogId: string | null
  phoneNumberId: string
  wabaId: string | null
  token: string
  syncedAt: string | null
  note: string | null
}

export class ShopError extends Error {}

export async function loadShop(db: SupabaseClient, accountId: string): Promise<ShopConfig | null> {
  const { data, error } = await db
    .from('whatsapp_config')
    .select('phone_number_id, waba_id, access_token, catalog_id, catalog_synced_at, catalog_sync_note')
    .eq('account_id', accountId)
    .maybeSingle()
  if (error) {
    if (/catalog_/.test(error.message)) throw new ShopError('Run migration 121 in Supabase to turn on the WhatsApp shop.')
    throw new ShopError('Could not read your WhatsApp settings.')
  }
  if (!data?.phone_number_id || !data.access_token) return null
  let token: string
  try {
    token = decrypt(data.access_token as string)
  } catch {
    throw new ShopError('Your WhatsApp connection needs to be set up again.')
  }
  return {
    catalogId: (data.catalog_id as string | null) ?? null,
    phoneNumberId: data.phone_number_id as string,
    wabaId: (data.waba_id as string | null) ?? null,
    token,
    syncedAt: (data.catalog_synced_at as string | null) ?? null,
    note: (data.catalog_sync_note as string | null) ?? null,
  }
}

async function graph<T>(token: string, path: string, init: { method?: string; body?: unknown; query?: Record<string, string> } = {}): Promise<T> {
  const q = init.query ? `?${new URLSearchParams(init.query)}` : ''
  const r = await fetch(`${META_API_BASE}/${path}${q}`, {
    method: init.method ?? (init.body ? 'POST' : 'GET'),
    headers: { Authorization: `Bearer ${token}`, ...(init.body ? { 'Content-Type': 'application/json' } : {}) },
    body: init.body ? JSON.stringify(init.body) : undefined,
    cache: 'no-store',
  })
  const j = (await r.json().catch(() => ({}))) as T & { error?: { message?: string; code?: number; error_user_msg?: string } }
  if (!r.ok || j.error) {
    const m = j.error?.error_user_msg || j.error?.message || `Meta did not answer (${r.status}).`
    if (j.error?.code === 10 || j.error?.code === 200 || /permission/i.test(m)) {
      throw new ShopError(`Meta says: ${m} Your WhatsApp connection needs the catalog_management permission; reconnect WhatsApp, or add that permission to the system user's token.`)
    }
    throw new ShopError(`Meta says: ${m}`)
  }
  return j
}

/** Read a catalog's name, to check the id and the token's access before saving. */
export async function checkCatalog(token: string, catalogId: string): Promise<{ name: string; products: number | null }> {
  if (!/^[0-9]{5,25}$/.test(catalogId)) throw new ShopError('A catalog ID is a long number from Commerce Manager → Catalog → Settings.')
  const j = await graph<{ name?: string; product_count?: number }>(token, catalogId, { query: { fields: 'name,product_count' } })
  return { name: j.name ?? 'Catalog', products: typeof j.product_count === 'number' ? j.product_count : null }
}

/**
 * The catalog for this WhatsApp account, made if there is none: a catalog
 * already linked to the WhatsApp account is reused; otherwise a new
 * e-commerce catalog is made in the business that owns it. Needs the
 * catalog_management permission on the token.
 */
export async function findOrCreateCatalog(c: ShopConfig, name: string): Promise<{ id: string; created: boolean }> {
  if (!c.wabaId) throw new ShopError('Your WhatsApp account ID is missing. Reconnect WhatsApp above, then try again.')
  const linked = await graph<{ data?: { id: string }[] }>(c.token, `${c.wabaId}/product_catalogs`).catch(() => ({ data: [] as { id: string }[] }))
  if (linked.data?.[0]?.id) return { id: linked.data[0].id, created: false }
  const waba = await graph<{ owner_business_info?: { id?: string }; on_behalf_of_business_info?: { id?: string } }>(c.token, c.wabaId, {
    query: { fields: 'owner_business_info,on_behalf_of_business_info' },
  })
  const businessId = waba.on_behalf_of_business_info?.id || waba.owner_business_info?.id
  if (!businessId) throw new ShopError('Meta did not say which business owns your WhatsApp account.')
  const made = await graph<{ id?: string }>(c.token, `${businessId}/owned_product_catalogs`, {
    body: { name: name.slice(0, 100), vertical: 'commerce' },
  })
  if (!made.id) throw new ShopError('Meta did not make the catalog.')
  return { id: made.id, created: true }
}

/** Link the catalog to the WhatsApp account and turn on the cart and catalog button. */
export async function linkCatalog(c: ShopConfig, catalogId: string, opts: { cart: boolean; visible: boolean }): Promise<string[]> {
  const notes: string[] = []
  if (c.wabaId) {
    try {
      await graph(c.token, `${c.wabaId}/product_catalogs`, { body: { catalog_id: catalogId } })
    } catch (e) {
      // Already linked, or linked in WhatsApp Manager by hand: both fine.
      const m = e instanceof Error ? e.message : ''
      if (!/already|exist/i.test(m)) notes.push(`Link it to your WhatsApp account in WhatsApp Manager → Catalog if products don't show. (${m})`)
    }
  }
  await graph(c.token, `${c.phoneNumberId}/whatsapp_commerce_settings`, { method: 'POST', query: { is_cart_enabled: String(opts.cart), is_catalog_visible: String(opts.visible) } })
  return notes
}

export async function commerceSettings(c: ShopConfig): Promise<{ cart: boolean; visible: boolean } | null> {
  try {
    const j = await graph<{ data?: { is_cart_enabled?: boolean; is_catalog_visible?: boolean }[] }>(c.token, `${c.phoneNumberId}/whatsapp_commerce_settings`)
    const d = j.data?.[0]
    return d ? { cart: !!d.is_cart_enabled, visible: !!d.is_catalog_visible } : null
  } catch {
    return null
  }
}

/* ------------------------------------------------------------ products */

export interface ShopProduct {
  id: string
  name: string
  description: string | null
  image_url: string | null
  price: number | null
  price_currency: string | null
  category: string | null
  active: boolean
  /** "<channel>:<account>:<id>" for products copied in from a sales channel. */
  external_key?: string | null
  variants: { id: string; name: string; price: number | null; qty: number | null; sku: string | null }[]
}

/** Marketplace listings copied into OrchidBird. They stay out of the WhatsApp shop: they duplicate your own products. */
export const MARKETPLACES = ['amazon', 'ebay', 'etsy', 'walmart', 'tiktok'] as const

export function isMarketplaceProduct(p: { external_key?: string | null }): boolean {
  const kind = (p.external_key ?? '').split(':')[0]
  return (MARKETPLACES as readonly string[]).includes(kind)
}

export interface CatalogRequest {
  method: 'UPDATE' | 'DELETE'
  data: Record<string, unknown>
}

const money = (n: number, cur: string) => `${n.toFixed(2)} ${cur.toUpperCase()}`
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s)

/**
 * Catalog changes for OrchidBird products: one item per option (grouped by
 * product), updated when the product can be sold, removed when it is
 * archived. Products without a photo or a price are skipped (Meta needs
 * both) and counted. Marketplace listings are kept out (see MARKETPLACES).
 */
export function catalogRequests(products: ShopProduct[], o: { productUrl: (id: string) => string; brand: string }): { requests: CatalogRequest[]; skipped: { name: string; why: string }[]; marketplace: number } {
  const requests: CatalogRequest[] = []
  const skipped: { name: string; why: string }[] = []
  let marketplace = 0
  for (const p of products) {
    const options = p.variants.length ? p.variants : [{ id: p.id, name: 'Default', price: p.price, qty: null, sku: null }]
    // Marketplace copies (Walmart, Amazon…) never go in, and are taken out if they were sent before.
    if (isMarketplaceProduct(p)) {
      marketplace++
      for (const v of options) requests.push({ method: 'DELETE', data: { id: v.id } })
      continue
    }
    if (!p.active) {
      for (const v of options) requests.push({ method: 'DELETE', data: { id: v.id } })
      continue
    }
    if (!p.image_url || !/^https:\/\//.test(p.image_url)) {
      skipped.push({ name: p.name, why: 'no photo' })
      continue
    }
    const many = options.length > 1
    for (const v of options) {
      const price = v.price ?? p.price
      if (price === null || price === undefined || !(Number(price) > 0)) {
        skipped.push({ name: many ? `${p.name} · ${v.name}` : p.name, why: 'no price' })
        continue
      }
      const title = many && v.name !== 'Default' ? `${p.name} - ${v.name}` : p.name
      requests.push({
        method: 'UPDATE',
        data: {
          id: v.id,
          title: clip(title, 150),
          description: clip((p.description || p.name).replace(/\s+/g, ' ').trim(), 5000),
          availability: 'in stock',
          condition: 'new',
          price: money(Number(price), p.price_currency || 'USD'),
          link: o.productUrl(p.id),
          image_link: p.image_url,
          brand: clip(o.brand || 'Shop', 100),
          ...(many ? { item_group_id: p.id } : {}),
          ...(p.category ? { product_type: clip(p.category, 750) } : {}),
          ...(v.sku ? { mpn: clip(v.sku, 100) } : {}),
        },
      })
    }
  }
  return { requests, skipped, marketplace }
}

/** Send catalog changes in batches. Meta applies them in the background. */
export async function pushCatalog(token: string, catalogId: string, requests: CatalogRequest[]): Promise<number> {
  let sent = 0
  for (let i = 0; i < requests.length; i += 500) {
    const chunk = requests.slice(i, i + 500)
    await graph(token, `${catalogId}/items_batch`, { body: { allow_upsert: true, item_type: 'PRODUCT_ITEM', requests: chunk } })
    sent += chunk.length
  }
  return sent
}

/* --------------------------------------------------------------- orders */

export interface WaOrderItem { product_retailer_id: string; quantity: number | string; item_price: number | string; currency: string }
export interface WaOrder { catalog_id?: string; text?: string; product_items?: WaOrderItem[] }

export interface OrderLine { description: string; qty: number; unitPrice: number; lineTotal: number; variantId?: string; productId?: string }

const r2 = (n: number) => Math.round(n * 100) / 100

/** Lines and total of a WhatsApp cart, named from OrchidBird's own products when found. */
export function orderLines(order: WaOrder, names: Map<string, { product: string; option: string; productId: string }>): { lines: OrderLine[]; pieces: number; total: number; currency: string } {
  const items = (order.product_items ?? []).filter((x) => x && x.product_retailer_id)
  const lines = items.map((x) => {
    const qty = Math.max(1, Math.round(Number(x.quantity) || 1))
    const unit = r2(Number(x.item_price) || 0)
    const n = names.get(x.product_retailer_id)
    const description = n ? (n.option && n.option !== 'Default' ? `${n.product} · ${n.option}` : n.product) : `Item ${x.product_retailer_id}`
    return { description: description.slice(0, 200), qty, unitPrice: unit, lineTotal: r2(unit * qty), ...(n ? { variantId: x.product_retailer_id, productId: n.productId } : {}) }
  })
  const currency = (items[0]?.currency || 'USD').toUpperCase().slice(0, 3)
  return { lines, pieces: lines.reduce((s, l) => s + l.qty, 0), total: r2(lines.reduce((s, l) => s + l.lineTotal, 0)), currency }
}

/** One-line chat summary of a cart. */
export function orderSummary(lines: OrderLine[], total: number, currency: string): string {
  const head = lines.slice(0, 5).map((l) => `${l.qty} × ${l.description}`).join(', ')
  const more = lines.length > 5 ? ` and ${lines.length - 5} more` : ''
  return `🛒 Order: ${head}${more}. Total ${currency} ${total.toFixed(2)}`
}
