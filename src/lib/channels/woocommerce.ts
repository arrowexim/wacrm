// ============================================================
// WooCommerce store connector (REST API v3).
//
// The owner creates a key in WooCommerce → Settings → Advanced →
// REST API (Read/Write) and gives OrchidBird the site address, Consumer
// key and Consumer secret. Calls use HTTPS basic auth.
// ============================================================

import {
  storeQty,
  toMoney,
  type ChannelAdapter,
  type ImportProduct,
  type MappedOrder,
  type StockResult,
} from './types'

export interface WooCreds {
  url: string // https://shop.example.com
  key: string
  secret: string
}

export class WooError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message)
  }
}

type FetchLike = typeof fetch

/** "shop.com/" → "https://shop.com". HTTPS only (keys travel in the header). */
export function normalizeWooUrl(input: string): string | null {
  let s = input.trim()
  if (!s) return null
  if (!/^https?:\/\//i.test(s)) s = `https://${s}`
  try {
    const u = new URL(s)
    if (u.protocol !== 'https:') return null
    return `${u.origin}${u.pathname.replace(/\/+$/, '').replace(/\/wp-admin.*$/, '')}`
  } catch {
    return null
  }
}

export async function wooCall<T>(
  creds: WooCreds,
  method: 'GET' | 'POST' | 'PUT',
  path: string,
  body?: unknown,
  f: FetchLike = fetch,
): Promise<{ data: T; totalPages: number }> {
  const ctrl = new AbortController()
  const t = setTimeout(() => ctrl.abort(), 30_000)
  let res: Response
  try {
    res = await f(`${creds.url}/wp-json/wc/v3${path}`, {
      method,
      signal: ctrl.signal,
      headers: {
        Authorization: `Basic ${Buffer.from(`${creds.key}:${creds.secret}`).toString('base64')}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch (err) {
    throw new WooError(`Could not reach the store (${err instanceof Error ? err.message : 'network error'}).`, 0)
  } finally {
    clearTimeout(t)
  }
  const json = (await res.json().catch(() => null)) as (T & { message?: string; code?: string }) | null
  if (!res.ok) {
    if (res.status === 401 || res.status === 403)
      throw new WooError('WooCommerce did not accept the key. Check the Consumer key and secret, with Read/Write permission.', res.status)
    if (res.status === 404) throw new WooError('No WooCommerce API at this address. Check the site address and that permalinks are on.', 404)
    throw new WooError(`WooCommerce error ${res.status}: ${json?.message ?? ''}`.trim(), res.status)
  }
  if (json === null) throw new WooError('The store did not answer with WooCommerce data. Check the site address.', 502)
  return { data: json as T, totalPages: Number(res.headers.get('x-wp-totalpages') ?? 1) || 1 }
}

// ---------------- Shapes ----------------

interface WProduct {
  id: number
  name: string
  type: string
  sku?: string
  price?: string
  manage_stock?: boolean | 'parent'
  stock_quantity?: number | null
  images?: { src?: string }[]
  attributes?: { name: string; variation?: boolean }[]
}
interface WVariation {
  id: number
  sku?: string
  price?: string
  manage_stock?: boolean | 'parent'
  stock_quantity?: number | null
  attributes?: { name: string; option: string }[]
}
export interface WOrder {
  id: number
  number?: string
  status: string
  currency?: string
  total?: string
  date_created_gmt?: string
  date_paid_gmt?: string | null
  date_modified_gmt?: string
  billing?: { first_name?: string; last_name?: string; email?: string; phone?: string; country?: string }
  shipping?: { first_name?: string; last_name?: string; phone?: string; country?: string }
  line_items?: { name: string; product_id: number; variation_id: number; quantity: number; price?: number | string; sku?: string; meta_data?: { display_key?: string; display_value?: string }[] }[]
}

const gmt = (s?: string | null) => (s ? (s.endsWith('Z') ? s : `${s}Z`) : null)

// Stock item id: "<product id>" or "<product id>:<variation id>".
export const wooStockId = (productId: number, variationId?: number) => (variationId ? `${productId}:${variationId}` : String(productId))

// ---------------- Mapping ----------------

export function mapWooProduct(p: WProduct, variations: WVariation[]): ImportProduct {
  const optionNames = (p.attributes ?? []).filter((a) => a.variation).map((a) => a.name)
  const tracked = (m?: boolean | 'parent') => m === true
  if (p.type !== 'variable' || !variations.length) {
    return {
      externalProductId: String(p.id),
      name: p.name.slice(0, 200) || 'Product',
      imageUrl: p.images?.[0]?.src ?? null,
      optionName: null,
      variants: [
        {
          externalVariantId: String(p.id),
          name: 'Default',
          sku: p.sku?.trim() || null,
          price: toMoney(p.price),
          inventoryItemId: wooStockId(p.id),
          revision: null,
          tracked: tracked(p.manage_stock),
          qty: tracked(p.manage_stock) ? Number(p.stock_quantity ?? 0) : null,
        },
      ],
    }
  }
  const seen = new Set<string>()
  return {
    externalProductId: String(p.id),
    name: p.name.slice(0, 200) || 'Product',
    imageUrl: p.images?.[0]?.src ?? null,
    optionName: optionNames.length ? optionNames.join(' / ').slice(0, 60) : null,
    variants: variations.map((v) => {
      const base = ((v.attributes ?? []).map((a) => a.option).filter(Boolean).join(' / ') || `Option ${v.id}`).slice(0, 110)
      let name = base
      for (let n = 2; seen.has(name.toLowerCase()); n++) name = `${base} (${n})`
      seen.add(name.toLowerCase())
      // A variation set to "parent" uses the product's stock: push to the product.
      const own = tracked(v.manage_stock)
      return {
        externalVariantId: String(v.id),
        name,
        sku: v.sku?.trim() || null,
        price: toMoney(v.price),
        inventoryItemId: wooStockId(p.id, v.id),
        revision: null,
        tracked: own,
        qty: own ? Number(v.stock_quantity ?? 0) : null,
      }
    }),
  }
}

const PAID_STATES = new Set(['processing', 'completed'])

export function mapWooOrder(o: WOrder): MappedOrder {
  const b = o.billing ?? {}
  const s = o.shipping ?? {}
  const name = [b.first_name || s.first_name, b.last_name || s.last_name].map((x) => x?.trim()).filter(Boolean).join(' ')
  const cancelled = ['cancelled', 'failed', 'trash'].includes(o.status)
  return {
    external_id: String(o.id),
    number: o.number ?? String(o.id),
    status: cancelled ? 'CANCELED' : 'APPROVED',
    payment_status: o.status === 'refunded' ? 'REFUNDED' : PAID_STATES.has(o.status) ? 'PAID' : 'NOT_PAID',
    fulfillment_status: o.status === 'completed' ? 'FULFILLED' : 'NOT_FULFILLED',
    currency: o.currency ?? null,
    total: toMoney(o.total),
    buyer_name: name || null,
    buyer_email: b.email || null,
    buyer_phone: b.phone || s.phone || null,
    country: s.country || b.country || null,
    items: (o.line_items ?? []).map((li) => ({
      external_product_id: String(li.product_id),
      external_variant_id: String(li.variation_id || li.product_id),
      name: li.name,
      option:
        (li.meta_data ?? [])
          .filter((m) => m.display_key && m.display_value && !m.display_key.startsWith('_'))
          .map((m) => m.display_value)
          .join(', ') || null,
      sku: li.sku || null,
      qty: Number(li.quantity ?? 0),
      price: toMoney(li.price),
    })),
    ordered_at: gmt(o.date_created_gmt),
    external_updated_at: gmt(o.date_modified_gmt),
  }
}

// ---------------- Adapter ----------------

export function wooAdapter(creds: WooCreds, f: FetchLike = fetch): ChannelAdapter {
  return {
    kind: 'woocommerce',
    label: 'WooCommerce',
    async connect() {
      const { data } = await wooCall<{ environment?: { site_url?: string }; settings?: { currency?: string } }>(
        creds,
        'GET',
        '/system_status?_fields=environment,settings',
        undefined,
        f,
      ).catch(async (err) => {
        // Some hosts block system_status: fall back to a light orders read.
        if (err instanceof WooError && (err.status === 401 || err.status === 404)) throw err
        await wooCall(creds, 'GET', '/orders?per_page=1', undefined, f)
        return { data: {} as { environment?: { site_url?: string }; settings?: { currency?: string } }, totalPages: 1 }
      })
      await wooCall(creds, 'GET', '/orders?per_page=1', undefined, f)
      return {
        externalId: creds.url.toLowerCase(),
        name: new URL(creds.url).hostname,
        currency: data.settings?.currency ?? null,
      }
    },
    canImportProducts: () => true,
    async listCatalog() {
      const products: WProduct[] = []
      for (let page = 1; page <= 100; page++) {
        const r = await wooCall<WProduct[]>(creds, 'GET', `/products?per_page=100&page=${page}&status=publish`, undefined, f)
        products.push(...r.data)
        if (page >= r.totalPages || !r.data.length) break
      }
      const out: ImportProduct[] = []
      for (const p of products) {
        let variations: WVariation[] = []
        if (p.type === 'variable') {
          for (let page = 1; page <= 10; page++) {
            const r = await wooCall<WVariation[]>(creds, 'GET', `/products/${p.id}/variations?per_page=100&page=${page}`, undefined, f)
            variations.push(...r.data)
            if (page >= r.totalPages || !r.data.length) break
          }
        } else variations = []
        out.push(mapWooProduct(p, variations))
      }
      return out
    },
    async ordersPage(since, cursor) {
      const page = cursor ? Number(cursor) : 1
      const r = await wooCall<WOrder[]>(
        creds,
        'GET',
        `/orders?per_page=100&page=${page}&orderby=modified&order=asc&dates_are_gmt=true&modified_after=${encodeURIComponent(since.replace(/\.\d+Z$|Z$/, ''))}`,
        undefined,
        f,
      )
      return { orders: r.data.map(mapWooOrder), next: page < r.totalPages ? String(page + 1) : null }
    },
    canPushStock: () => true,
    async setStock(items) {
      const out: StockResult[] = []
      const simple = items.filter((i) => !i.inventoryItemId.includes(':'))
      const byParent = new Map<string, typeof items>()
      for (const i of items.filter((x) => x.inventoryItemId.includes(':'))) {
        const parent = i.inventoryItemId.split(':')[0]
        byParent.set(parent, [...(byParent.get(parent) ?? []), i])
      }
      for (let i = 0; i < simple.length; i += 100) {
        const part = simple.slice(i, i + 100)
        const r = await wooCall<{ update?: { id: number; error?: { message?: string } }[] }>(
          creds,
          'POST',
          '/products/batch',
          { update: part.map((p) => ({ id: Number(p.inventoryItemId), manage_stock: true, stock_quantity: storeQty(p.quantity) })) },
          f,
        )
        const res = new Map((r.data.update ?? []).map((u) => [String(u.id), u]))
        for (const p of part) {
          const u = res.get(p.inventoryItemId)
          out.push({ id: p.inventoryItemId, ok: !!u && !u.error, error: u?.error?.message })
        }
      }
      for (const [parent, list] of byParent) {
        for (let i = 0; i < list.length; i += 100) {
          const part = list.slice(i, i + 100)
          const r = await wooCall<{ update?: { id: number; error?: { message?: string } }[] }>(
            creds,
            'POST',
            `/products/${parent}/variations/batch`,
            { update: part.map((p) => ({ id: Number(p.inventoryItemId.split(':')[1]), manage_stock: true, stock_quantity: storeQty(p.quantity) })) },
            f,
          )
          const res = new Map((r.data.update ?? []).map((u) => [String(u.id), u]))
          for (const p of part) {
            const u = res.get(p.inventoryItemId.split(':')[1])
            out.push({ id: p.inventoryItemId, ok: !!u && !u.error, error: u?.error?.message })
          }
        }
      }
      return out
    },
  }
}
