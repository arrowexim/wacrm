// ============================================================
// Walmart Marketplace (US) connector: orders, items and stock.
//
// The owner creates API keys in Walmart Seller Center → Settings →
// API Key Management (Developer Portal) and gives OrchidBird the Client ID
// and Client Secret. OrchidBird swaps them for a 15-minute access token.
//
// Walmart collects the buyer's payment, so every order that isn't
// cancelled counts as paid. Each Walmart SKU becomes one product with
// one option, so order lines (which only carry the SKU) find their
// stock again.
// ============================================================

import { randomUUID } from 'node:crypto'
import {
  storeQty,
  toMoney,
  type ChannelAdapter,
  type ImportProduct,
  type MappedOrder,
  type OrderItem,
  type StockResult,
} from './types'

export interface WalmartCreds {
  clientId: string
  clientSecret: string
}

export class WalmartError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message)
  }
}

type FetchLike = typeof fetch

const BASE = 'https://marketplace.walmartapis.com'
const SVC = 'Walmart Marketplace'

// ---------------- Token ----------------

const tokens = new Map<string, { token: string; until: number }>()

export async function walmartToken(creds: WalmartCreds, f: FetchLike = fetch): Promise<string> {
  const key = `${creds.clientId}:${creds.clientSecret}`
  const hit = tokens.get(key)
  if (hit && hit.until > Date.now()) return hit.token
  let res: Response
  try {
    res = await f(`${BASE}/v3/token`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${Buffer.from(key).toString('base64')}`,
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
        'WM_SVC.NAME': SVC,
        'WM_QOS.CORRELATION_ID': randomUUID(),
      },
      body: 'grant_type=client_credentials',
    })
  } catch (err) {
    throw new WalmartError(`Could not reach Walmart (${err instanceof Error ? err.message : 'network error'}).`, 0)
  }
  const json = (await res.json().catch(() => null)) as { access_token?: string; expires_in?: number } | null
  if (!res.ok || !json?.access_token) {
    if (res.status === 400 || res.status === 401)
      throw new WalmartError('Walmart did not accept the Client ID and Client Secret. Copy them again from Seller Center → API Key Management.', res.status)
    throw new WalmartError(`Walmart sign-in failed (${res.status}).`, res.status)
  }
  // Renew a minute early.
  tokens.set(key, { token: json.access_token, until: Date.now() + Math.max(60, (json.expires_in ?? 900) - 60) * 1000 })
  return json.access_token
}

export async function walmartCall<T>(
  creds: WalmartCreds,
  method: 'GET' | 'PUT',
  path: string,
  body?: unknown,
  f: FetchLike = fetch,
): Promise<T> {
  const token = await walmartToken(creds, f)
  const ctrl = new AbortController()
  const t = setTimeout(() => ctrl.abort(), 30_000)
  let res: Response
  try {
    res = await f(`${BASE}${path}`, {
      method,
      signal: ctrl.signal,
      headers: {
        'WM_SEC.ACCESS_TOKEN': token,
        'WM_SVC.NAME': SVC,
        'WM_QOS.CORRELATION_ID': randomUUID(),
        'WM_MARKET': 'US',
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch (err) {
    throw new WalmartError(`Could not reach Walmart (${err instanceof Error ? err.message : 'network error'}).`, 0)
  } finally {
    clearTimeout(t)
  }
  const json = (await res.json().catch(() => null)) as (T & { errors?: unknown }) | null
  if (!res.ok) {
    if (res.status === 401 || res.status === 403)
      throw new WalmartError('Walmart refused access. Check the key has Orders, Items and Inventory permissions.', res.status)
    if (res.status === 429) throw new WalmartError('Walmart says too many requests. It will try again in 30 minutes.', 429)
    throw new WalmartError(`Walmart error ${res.status}.`, res.status)
  }
  return (json ?? ({} as T)) as T
}

// ---------------- Shapes ----------------

interface Money {
  currency?: string
  amount?: number | string
}
interface WCharge {
  chargeType?: string
  chargeAmount?: Money
  tax?: { taxAmount?: Money } | null
}
interface WLine {
  lineNumber?: string
  item?: { productName?: string; sku?: string }
  charges?: { charge?: WCharge[] }
  orderLineQuantity?: { amount?: string | number }
  orderLineStatuses?: { orderLineStatus?: { status?: string; statusQuantity?: { amount?: string | number } }[] }
  refund?: unknown
  statusDate?: number
}
export interface WOrder {
  purchaseOrderId: string
  customerOrderId?: string
  customerEmailId?: string
  orderDate?: number
  shippingInfo?: { phone?: string; postalAddress?: { name?: string; country?: string } }
  orderLines?: { orderLine?: WLine[] }
}
interface WItem {
  sku: string
  productName?: string
  price?: Money
  publishedStatus?: string
  lifecycleStatus?: string
}

const num = (v: unknown) => {
  const n = Number(v)
  return Number.isFinite(n) ? n : 0
}

// "USA" → "US"; Walmart US only ships inside the US.
const country = (c?: string) => {
  if (!c) return null
  const u = c.trim().toUpperCase()
  return u === 'USA' ? 'US' : u.slice(0, 2)
}

// ---------------- Mapping ----------------

export function mapWalmartItems(items: WItem[]): ImportProduct[] {
  const seen = new Set<string>()
  const out: ImportProduct[] = []
  for (const it of items) {
    const sku = it.sku?.trim()
    if (!sku || seen.has(sku)) continue
    if (it.lifecycleStatus && it.lifecycleStatus !== 'ACTIVE') continue
    seen.add(sku)
    out.push({
      externalProductId: sku,
      name: (it.productName || sku).slice(0, 200),
      imageUrl: null,
      optionName: null,
      variants: [
        {
          externalVariantId: sku,
          name: 'Default',
          sku,
          price: toMoney(it.price?.amount),
          inventoryItemId: sku,
          revision: null,
          tracked: null,
          qty: null,
        },
      ],
    })
  }
  return out
}

function lineState(l: WLine) {
  const ordered = num(l.orderLineQuantity?.amount)
  let cancelled = 0
  let shipped = 0
  for (const s of l.orderLineStatuses?.orderLineStatus ?? []) {
    const q = s.statusQuantity ? num(s.statusQuantity.amount) : ordered
    if (s.status === 'Cancelled') cancelled += q
    if (s.status === 'Shipped' || s.status === 'Delivered') shipped += q
  }
  const live = Math.max(0, ordered - cancelled)
  return { ordered, live, shipped: Math.min(shipped, live) }
}

export function mapWalmartOrder(o: WOrder): MappedOrder {
  const lines = o.orderLines?.orderLine ?? []
  let total = 0
  let currency: string | null = null
  let live = 0
  let shipped = 0
  let refunded = 0
  let lastUpdate = o.orderDate ?? 0
  const items: OrderItem[] = []
  for (const l of lines) {
    const st = lineState(l)
    live += st.live
    shipped += st.shipped
    if (l.refund) refunded++
    if (l.statusDate && l.statusDate > lastUpdate) lastUpdate = l.statusDate
    let lineTotal = 0
    let productTotal = 0
    for (const c of l.charges?.charge ?? []) {
      const a = num(c.chargeAmount?.amount)
      lineTotal += a + num(c.tax?.taxAmount?.amount)
      if (c.chargeType === 'PRODUCT') productTotal += a
      currency = currency ?? c.chargeAmount?.currency ?? null
    }
    // Cancelled units don't count toward the total.
    if (st.ordered > 0) total += (lineTotal * st.live) / st.ordered
    if (st.live > 0) {
      const sku = l.item?.sku?.trim() || null
      items.push({
        external_product_id: sku,
        external_variant_id: sku,
        name: l.item?.productName || sku || 'Item',
        option: null,
        sku,
        qty: st.live,
        price: st.ordered ? toMoney(productTotal / st.ordered) : null,
      })
    }
  }
  const cancelled = lines.length > 0 && live === 0
  const iso = (ms?: number) => (ms ? new Date(ms).toISOString() : null)
  return {
    external_id: o.purchaseOrderId,
    number: o.customerOrderId ?? o.purchaseOrderId,
    status: cancelled ? 'CANCELED' : 'APPROVED',
    payment_status: lines.length > 0 && refunded === lines.length ? 'REFUNDED' : cancelled ? 'NOT_PAID' : 'PAID',
    fulfillment_status: live > 0 && shipped >= live ? 'FULFILLED' : shipped > 0 ? 'PARTIALLY_FULFILLED' : 'NOT_FULFILLED',
    currency: currency ?? 'USD',
    total: toMoney(Math.round(total * 100) / 100),
    buyer_name: o.shippingInfo?.postalAddress?.name?.trim() || null,
    // Walmart gives a relay address; replies reach the buyer through Walmart.
    buyer_email: o.customerEmailId || null,
    buyer_phone: o.shippingInfo?.phone || null,
    country: country(o.shippingInfo?.postalAddress?.country),
    items,
    ordered_at: iso(o.orderDate),
    external_updated_at: iso(lastUpdate),
  }
}

/** Walmart wants "yyyy-MM-dd'T'HH:mm:ssZ" (no milliseconds). */
export const walmartDate = (iso: string) => new Date(iso).toISOString().replace(/\.\d{3}Z$/, 'Z')

// ---------------- Adapter ----------------

export function walmartAdapter(creds: WalmartCreds, f: FetchLike = fetch): ChannelAdapter {
  return {
    kind: 'walmart',
    label: 'Walmart',
    async connect() {
      await walmartToken(creds, f)
      // A light read proves the key can see orders.
      await walmartCall(creds, 'GET', '/v3/orders?limit=1', undefined, f)
      return { externalId: `walmart:${creds.clientId}`, name: 'Walmart US', currency: 'USD' }
    },
    canImportProducts: () => true,
    async listCatalog() {
      const all: WItem[] = []
      let cursor = '*'
      for (let page = 0; page < 50 && cursor; page++) {
        const r = await walmartCall<{ ItemResponse?: WItem[]; nextCursor?: string | null; totalItems?: number }>(
          creds,
          'GET',
          `/v3/items?limit=200&nextCursor=${encodeURIComponent(cursor)}`,
          undefined,
          f,
        )
        const got = r.ItemResponse ?? []
        all.push(...got)
        cursor = got.length && r.nextCursor ? r.nextCursor : ''
      }
      return mapWalmartItems(all)
    },
    async ordersPage(since, cursor) {
      // Walmart keeps 180 days of orders.
      const floor = Date.now() - 179 * 86_400_000
      const from = new Date(Math.max(new Date(since).getTime() || floor, floor)).toISOString()
      const path = cursor
        ? `/v3/orders${cursor.startsWith('?') ? cursor : `?${cursor}`}`
        : `/v3/orders?limit=200&lastModifiedStartDate=${encodeURIComponent(walmartDate(from))}`
      const r = await walmartCall<{ list?: { meta?: { nextCursor?: string | null }; elements?: { order?: WOrder[] } } }>(
        creds,
        'GET',
        path,
        undefined,
        f,
      )
      const orders = (r.list?.elements?.order ?? []).map(mapWalmartOrder)
      orders.sort((a, b) => (a.external_updated_at ?? '').localeCompare(b.external_updated_at ?? ''))
      return { orders, next: r.list?.meta?.nextCursor || null }
    },
    canPushStock: () => true,
    async setStock(items) {
      const out: StockResult[] = []
      for (const it of items) {
        try {
          await walmartCall(
            creds,
            'PUT',
            `/v3/inventory?sku=${encodeURIComponent(it.inventoryItemId)}`,
            { sku: it.inventoryItemId, quantity: { unit: 'EACH', amount: storeQty(it.quantity) } },
            f,
          )
          out.push({ id: it.inventoryItemId, ok: true })
        } catch (err) {
          out.push({ id: it.inventoryItemId, ok: false, error: err instanceof Error ? err.message : 'Walmart error' })
        }
      }
      return out
    },
  }
}
