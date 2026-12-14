// ============================================================
// BigCommerce store connector (REST: catalog v3, orders v2).
//
// The owner creates a store-level API account in BigCommerce →
// Settings → Store-level API accounts with Products (modify), Orders
// (read-only) and Information & settings (read-only), and gives OrchidBird
// the store hash and access token. Calls send X-Auth-Token.
// ============================================================

import { storeQty, toMoney, type ChannelAdapter, type ImportProduct, type MappedOrder, type StockResult } from './types'

export interface BigCommerceCreds {
  storeHash: string
  accessToken: string
}

export class BigCommerceError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message)
  }
}

type FetchLike = typeof fetch

/** "stores/abc123", "https://api.bigcommerce.com/stores/abc123/v3" or "abc123" → "abc123". */
export function normalizeStoreHash(input: string): string | null {
  const s = input.trim()
  const m = /stores\/([a-z0-9]+)/i.exec(s) ?? /^([a-z0-9]{5,20})$/i.exec(s)
  return m ? m[1].toLowerCase() : null
}

async function bcCall<T>(creds: BigCommerceCreds, method: 'GET' | 'PUT', path: string, body?: unknown, f: FetchLike = fetch): Promise<T> {
  const ctrl = new AbortController()
  const t = setTimeout(() => ctrl.abort(), 30_000)
  let res: Response
  try {
    res = await f(`https://api.bigcommerce.com/stores/${creds.storeHash}${path}`, {
      method,
      signal: ctrl.signal,
      headers: { 'X-Auth-Token': creds.accessToken, Accept: 'application/json', 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch (err) {
    throw new BigCommerceError(`Could not reach BigCommerce (${err instanceof Error ? err.message : 'network error'}).`, 0)
  } finally {
    clearTimeout(t)
  }
  if (res.status === 204) return [] as unknown as T
  const json = (await res.json().catch(() => null)) as (T & { title?: string }) | null
  if (!res.ok) {
    if (res.status === 401 || res.status === 403)
      throw new BigCommerceError('BigCommerce did not accept the token. Check the store hash, the access token and the API account scopes.', res.status)
    if (res.status === 404) throw new BigCommerceError('No BigCommerce store with this store hash.', 404)
    throw new BigCommerceError(`BigCommerce error ${res.status}: ${(json as { title?: string } | null)?.title ?? ''}`.trim(), res.status)
  }
  return json as T
}

// ---------------- Shapes ----------------

interface BVariant {
  id: number
  product_id: number
  sku?: string
  price?: number | null
  calculated_price?: number
  inventory_level?: number
  option_values?: { label: string; option_display_name: string }[]
}
interface BProduct {
  id: number
  name: string
  sku?: string
  price?: number
  inventory_tracking?: 'none' | 'product' | 'variant'
  inventory_level?: number
  images?: { url_standard?: string; is_thumbnail?: boolean }[]
  variants?: BVariant[]
}
export interface BOrder {
  id: number
  status_id: number
  status?: string
  currency_code?: string
  total_inc_tax?: string
  date_created?: string
  date_modified?: string
  billing_address?: { first_name?: string; last_name?: string; email?: string; phone?: string; country_iso2?: string }
}
export interface BOrderProduct {
  product_id: number
  variant_id: number
  name: string
  sku?: string
  quantity: number
  price_inc_tax?: string
  product_options?: { display_value?: string }[]
}

// Stock item id: "p:<product id>" (product-level) or "v:<product id>:<variant id>".
export const bcStockId = (productId: number, variantId?: number) => (variantId ? `v:${productId}:${variantId}` : `p:${productId}`)

// ---------------- Mapping ----------------

export function mapBcProduct(p: BProduct): ImportProduct {
  const image = p.images?.find((i) => i.is_thumbnail)?.url_standard ?? p.images?.[0]?.url_standard ?? null
  const variants = p.variants ?? []
  const byVariant = p.inventory_tracking === 'variant'
  const withOptions = variants.filter((v) => (v.option_values ?? []).length)
  if (!withOptions.length) {
    const v = variants[0]
    const tracked = p.inventory_tracking === 'product' || p.inventory_tracking === 'variant'
    return {
      externalProductId: String(p.id),
      name: p.name.slice(0, 200) || 'Product',
      imageUrl: image,
      optionName: null,
      variants: [
        {
          externalVariantId: String(v?.id ?? p.id),
          name: 'Default',
          sku: (v?.sku || p.sku || '').trim() || null,
          price: toMoney(v?.calculated_price ?? p.price),
          inventoryItemId: byVariant && v ? bcStockId(p.id, v.id) : bcStockId(p.id),
          revision: null,
          tracked,
          qty: tracked ? Number((byVariant ? v?.inventory_level : p.inventory_level) ?? 0) : null,
        },
      ],
    }
  }
  const optionName = [...new Set(withOptions.flatMap((v) => (v.option_values ?? []).map((o) => o.option_display_name)))].join(' / ').slice(0, 60) || null
  const seen = new Set<string>()
  return {
    externalProductId: String(p.id),
    name: p.name.slice(0, 200) || 'Product',
    imageUrl: image,
    optionName,
    variants: withOptions.map((v) => {
      const base = ((v.option_values ?? []).map((o) => o.label).join(' / ') || `Option ${v.id}`).slice(0, 110)
      let name = base
      for (let n = 2; seen.has(name.toLowerCase()); n++) name = `${base} (${n})`
      seen.add(name.toLowerCase())
      return {
        externalVariantId: String(v.id),
        name,
        sku: v.sku?.trim() || null,
        price: toMoney(v.calculated_price ?? v.price ?? p.price),
        inventoryItemId: byVariant ? bcStockId(p.id, v.id) : bcStockId(p.id),
        revision: null,
        tracked: p.inventory_tracking !== 'none',
        qty: byVariant ? Number(v.inventory_level ?? 0) : p.inventory_tracking === 'product' ? Number(p.inventory_level ?? 0) : null,
      }
    }),
  }
}

// BigCommerce order status ids.
const PAID = new Set([2, 3, 8, 9, 10, 11, 14])
const FULFILLED = new Set([2, 10])
const CANCELLED = new Set([5, 6])

/** "Tue, 15 Dec 2026 10:00:00 +0000" → ISO. */
const iso = (s?: string) => {
  if (!s) return null
  const d = new Date(s)
  return Number.isNaN(d.getTime()) ? null : d.toISOString()
}

export function mapBcOrder(o: BOrder, lines: BOrderProduct[]): MappedOrder {
  const b = o.billing_address ?? {}
  const name = [b.first_name, b.last_name].map((x) => x?.trim()).filter(Boolean).join(' ')
  return {
    external_id: String(o.id),
    number: String(o.id),
    status: CANCELLED.has(o.status_id) ? 'CANCELED' : 'APPROVED',
    payment_status: o.status_id === 4 ? 'REFUNDED' : PAID.has(o.status_id) ? 'PAID' : 'NOT_PAID',
    fulfillment_status: FULFILLED.has(o.status_id) ? 'FULFILLED' : o.status_id === 3 ? 'PARTIALLY_FULFILLED' : 'NOT_FULFILLED',
    currency: o.currency_code ?? null,
    total: toMoney(o.total_inc_tax),
    buyer_name: name || null,
    buyer_email: b.email || null,
    buyer_phone: b.phone || null,
    country: b.country_iso2 || null,
    items: lines.map((li) => ({
      external_product_id: String(li.product_id),
      external_variant_id: li.variant_id ? String(li.variant_id) : String(li.product_id),
      name: li.name,
      option: (li.product_options ?? []).map((x) => x.display_value).filter(Boolean).join(', ') || null,
      sku: li.sku || null,
      qty: Number(li.quantity ?? 0),
      price: toMoney(li.price_inc_tax),
    })),
    ordered_at: iso(o.date_created),
    external_updated_at: iso(o.date_modified),
  }
}

// ---------------- Adapter ----------------

export function bigcommerceAdapter(creds: BigCommerceCreds, f: FetchLike = fetch): ChannelAdapter {
  return {
    kind: 'bigcommerce',
    label: 'BigCommerce',
    async connect() {
      const s = await bcCall<{ name?: string; domain?: string; currency?: string }>(creds, 'GET', '/v2/store', undefined, f)
      return { externalId: creds.storeHash, name: s.name || s.domain || 'BigCommerce store', currency: s.currency ?? null }
    },
    canImportProducts: () => true,
    async listCatalog() {
      const out: ImportProduct[] = []
      for (let page = 1; page <= 100; page++) {
        const r = await bcCall<{ data: BProduct[]; meta?: { pagination?: { total_pages?: number } } }>(
          creds,
          'GET',
          `/v3/catalog/products?is_visible=true&include=variants,images&limit=100&page=${page}`,
          undefined,
          f,
        )
        out.push(...r.data.map(mapBcProduct))
        if (!r.data.length || page >= (r.meta?.pagination?.total_pages ?? 1)) break
      }
      return out
    },
    async ordersPage(since, cursor) {
      const page = cursor ? Number(cursor) : 1
      const q = `min_date_modified=${encodeURIComponent(since)}&sort=date_modified:asc&limit=50&page=${page}`
      const orders = await bcCall<BOrder[]>(creds, 'GET', `/v2/orders?${q}`, undefined, f)
      const list = (Array.isArray(orders) ? orders : []).filter((o) => o.status_id !== 0)
      const mapped: MappedOrder[] = []
      for (const o of list) {
        const lines = await bcCall<BOrderProduct[]>(creds, 'GET', `/v2/orders/${o.id}/products?limit=250`, undefined, f)
        mapped.push(mapBcOrder(o, Array.isArray(lines) ? lines : []))
      }
      return { orders: mapped, next: Array.isArray(orders) && orders.length === 50 ? String(page + 1) : null }
    },
    canPushStock: () => true,
    async setStock(items) {
      const out: StockResult[] = []
      const variants = items.filter((i) => i.inventoryItemId.startsWith('v:'))
      const products = items.filter((i) => i.inventoryItemId.startsWith('p:'))
      for (let i = 0; i < variants.length; i += 50) {
        const part = variants.slice(i, i + 50)
        try {
          await bcCall(creds, 'PUT', '/v3/catalog/variants', part.map((p) => ({ id: Number(p.inventoryItemId.split(':')[2]), inventory_level: storeQty(p.quantity) })), f)
          for (const p of part) out.push({ id: p.inventoryItemId, ok: true })
        } catch (err) {
          for (const p of part) out.push({ id: p.inventoryItemId, ok: false, error: err instanceof Error ? err.message : 'Failed' })
        }
      }
      for (let i = 0; i < products.length; i += 10) {
        const part = products.slice(i, i + 10)
        try {
          await bcCall(creds, 'PUT', '/v3/catalog/products', part.map((p) => ({ id: Number(p.inventoryItemId.split(':')[1]), inventory_level: storeQty(p.quantity) })), f)
          for (const p of part) out.push({ id: p.inventoryItemId, ok: true })
        } catch (err) {
          for (const p of part) out.push({ id: p.inventoryItemId, ok: false, error: err instanceof Error ? err.message : 'Failed' })
        }
      }
      return out
    },
  }
}
