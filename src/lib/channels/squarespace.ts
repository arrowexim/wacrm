// ============================================================
// Squarespace Commerce connector (Commerce APIs 1.0).
//
// The owner creates an API key in Squarespace → Settings → Advanced →
// Developer API keys with Orders (read), Products (read), Inventory
// (read and write) and gives it to OrchidBird. Calls send a Bearer key
// and the User-Agent Squarespace asks for.
// ============================================================

import { randomUUID } from 'node:crypto'
import { storeQty, toMoney, type ChannelAdapter, type ImportProduct, type MappedOrder, type StockResult } from './types'

export interface SquarespaceCreds {
  apiKey: string
}

export class SquarespaceError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message)
  }
}

type FetchLike = typeof fetch
const BASE = 'https://api.squarespace.com/1.0'

async function sqCall<T>(creds: SquarespaceCreds, method: 'GET' | 'POST', path: string, body?: unknown, f: FetchLike = fetch): Promise<T> {
  const ctrl = new AbortController()
  const t = setTimeout(() => ctrl.abort(), 30_000)
  let res: Response
  try {
    res = await f(`${BASE}${path}`, {
      method,
      signal: ctrl.signal,
      headers: {
        Authorization: `Bearer ${creds.apiKey}`,
        'User-Agent': 'OrchidBird CRM',
        Accept: 'application/json',
        'Content-Type': 'application/json',
        ...(method === 'POST' ? { 'Idempotency-Key': randomUUID() } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch (err) {
    throw new SquarespaceError(`Could not reach Squarespace (${err instanceof Error ? err.message : 'network error'}).`, 0)
  } finally {
    clearTimeout(t)
  }
  if (res.status === 204) return {} as T
  const json = (await res.json().catch(() => null)) as (T & { message?: string }) | null
  if (!res.ok) {
    if (res.status === 401 || res.status === 403)
      throw new SquarespaceError('Squarespace did not accept the API key. Check it has Orders, Products and Inventory permissions, and that the site has a Commerce plan.', res.status)
    throw new SquarespaceError(`Squarespace error ${res.status}: ${(json as { message?: string } | null)?.message ?? ''}`.trim(), res.status)
  }
  return json as T
}

// ---------------- Shapes ----------------

interface SqMoney {
  currency?: string
  value?: string
}
interface SqVariant {
  id: string
  sku?: string
  pricing?: { basePrice?: SqMoney; onSale?: boolean; salePrice?: SqMoney }
  stock?: { quantity?: number; unlimited?: boolean }
  attributes?: Record<string, string>
}
interface SqProduct {
  id: string
  type?: string
  name?: string
  isVisible?: boolean
  variantAttributes?: string[]
  variants?: SqVariant[]
  images?: { url?: string }[]
}
export interface SqOrder {
  id: string
  orderNumber?: string
  createdOn?: string
  modifiedOn?: string
  customerEmail?: string
  billingAddress?: { firstName?: string; lastName?: string; countryCode?: string; phone?: string }
  shippingAddress?: { firstName?: string; lastName?: string; countryCode?: string; phone?: string }
  fulfillmentStatus?: 'PENDING' | 'FULFILLED' | 'CANCELED'
  refundedTotal?: SqMoney
  grandTotal?: SqMoney
  lineItems?: {
    productId?: string | null
    variantId?: string | null
    sku?: string | null
    productName?: string
    quantity?: number
    unitPricePaid?: SqMoney
    variantOptions?: { optionName?: string; value?: string }[] | null
  }[]
}

// ---------------- Mapping ----------------

export function mapSqProduct(p: SqProduct): ImportProduct {
  const variants = p.variants ?? []
  const attrs = p.variantAttributes ?? []
  const seen = new Set<string>()
  return {
    externalProductId: p.id,
    name: (p.name ?? 'Product').slice(0, 200),
    imageUrl: p.images?.[0]?.url ?? null,
    optionName: attrs.length ? attrs.join(' / ').slice(0, 60) : null,
    variants: variants.map((v) => {
      const base = (attrs.map((a) => v.attributes?.[a]).filter(Boolean).join(' / ') || (variants.length > 1 ? `Option ${v.sku || v.id.slice(-6)}` : 'Default')).slice(0, 110)
      let name = base
      for (let n = 2; seen.has(name.toLowerCase()); n++) name = `${base} (${n})`
      seen.add(name.toLowerCase())
      const price = v.pricing?.onSale ? v.pricing.salePrice : v.pricing?.basePrice
      const tracked = v.stock ? !v.stock.unlimited : null
      return {
        externalVariantId: v.id,
        name,
        sku: v.sku?.trim() || null,
        price: toMoney(price?.value),
        inventoryItemId: v.id,
        revision: null,
        tracked,
        qty: tracked ? Number(v.stock?.quantity ?? 0) : null,
      }
    }),
  }
}

export function mapSqOrder(o: SqOrder): MappedOrder {
  const a = o.billingAddress ?? o.shippingAddress ?? {}
  const s = o.shippingAddress ?? {}
  const name = [a.firstName, a.lastName].map((x) => x?.trim()).filter(Boolean).join(' ')
  const refunded = Number(o.refundedTotal?.value ?? 0) > 0 && Number(o.refundedTotal?.value) >= Number(o.grandTotal?.value ?? 0)
  return {
    external_id: o.id,
    number: o.orderNumber ?? o.id,
    status: o.fulfillmentStatus === 'CANCELED' ? 'CANCELED' : 'APPROVED',
    // Squarespace only creates orders once they are paid.
    payment_status: refunded ? 'REFUNDED' : 'PAID',
    fulfillment_status: o.fulfillmentStatus === 'FULFILLED' ? 'FULFILLED' : 'NOT_FULFILLED',
    currency: o.grandTotal?.currency ?? null,
    total: toMoney(o.grandTotal?.value),
    buyer_name: name || null,
    buyer_email: o.customerEmail || null,
    buyer_phone: a.phone || s.phone || null,
    country: s.countryCode || a.countryCode || null,
    items: (o.lineItems ?? []).map((li) => ({
      external_product_id: li.productId ?? null,
      external_variant_id: li.variantId ?? null,
      name: li.productName ?? 'Item',
      option: (li.variantOptions ?? []).map((x) => x.value).filter(Boolean).join(', ') || null,
      sku: li.sku ?? null,
      qty: Number(li.quantity ?? 0),
      price: toMoney(li.unitPricePaid?.value),
    })),
    ordered_at: o.createdOn ?? null,
    external_updated_at: o.modifiedOn ?? null,
  }
}

// ---------------- Adapter ----------------

export function squarespaceAdapter(creds: SquarespaceCreds, f: FetchLike = fetch): ChannelAdapter {
  return {
    kind: 'squarespace',
    label: 'Squarespace',
    async connect() {
      const w = await sqCall<{ id?: string; url?: string; siteTitle?: string }>(creds, 'GET', '/authorization/website', undefined, f)
      if (!w.id) throw new SquarespaceError('Squarespace did not say which site this key belongs to.', 502)
      let host = ''
      try {
        host = w.url ? new URL(w.url).hostname : ''
      } catch {
        host = ''
      }
      return { externalId: w.id, name: w.siteTitle || host || 'Squarespace store' }
    },
    canImportProducts: () => true,
    async listCatalog() {
      const out: ImportProduct[] = []
      let cursor: string | null = null
      for (let i = 0; i < 100; i++) {
        const q: string = cursor ? `?cursor=${encodeURIComponent(cursor)}` : '?type=PHYSICAL'
        const r: { products?: SqProduct[]; pagination?: { hasNextPage?: boolean; nextPageCursor?: string } } = await sqCall(creds, 'GET', `/commerce/products${q}`, undefined, f)
        for (const p of r.products ?? []) if (p.isVisible !== false && (p.variants ?? []).length) out.push(mapSqProduct(p))
        if (!r.pagination?.hasNextPage || !r.pagination.nextPageCursor) break
        cursor = r.pagination.nextPageCursor
      }
      return out
    },
    async ordersPage(since, cursor) {
      const q = cursor
        ? `cursor=${encodeURIComponent(cursor)}`
        : `modifiedAfter=${encodeURIComponent(new Date(since).toISOString())}&modifiedBefore=${encodeURIComponent(new Date().toISOString())}`
      const r = await sqCall<{ result?: SqOrder[]; pagination?: { hasNextPage?: boolean; nextPageCursor?: string } }>(creds, 'GET', `/commerce/orders?${q}`, undefined, f)
      const orders = (r.result ?? []).map(mapSqOrder).sort((a, b) => String(a.external_updated_at).localeCompare(String(b.external_updated_at)))
      return { orders, next: r.pagination?.hasNextPage ? (r.pagination.nextPageCursor ?? null) : null }
    },
    canPushStock: () => true,
    async setStock(items) {
      const out: StockResult[] = []
      for (let i = 0; i < items.length; i += 50) {
        const part = items.slice(i, i + 50)
        try {
          await sqCall(creds, 'POST', '/commerce/inventory/adjustments', { setFiniteOperations: part.map((p) => ({ variantId: p.inventoryItemId, quantity: storeQty(p.quantity) })) }, f)
          for (const p of part) out.push({ id: p.inventoryItemId, ok: true })
        } catch (err) {
          for (const p of part) out.push({ id: p.inventoryItemId, ok: false, error: err instanceof Error ? err.message : 'Failed' })
        }
      }
      return out
    },
  }
}
