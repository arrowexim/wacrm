// ============================================================
// eBay connector (Sell Fulfillment + Sell Inventory APIs): orders,
// inventory items and stock.
//
// The owner makes a keyset at developer.ebay.com (Application Keys,
// Production) and a User Token with the sell.inventory and
// sell.fulfillment scopes, then gives OrchidBird the App ID (Client ID),
// Cert ID (Client Secret) and the refresh token (valid 18 months).
//
// eBay's Inventory API only lists items created through it; listings
// made by hand in Seller Hub still sync their orders, but their stock
// isn't set from OrchidBird.
// ============================================================

import {
  storeQty,
  toMoney,
  type ChannelAdapter,
  type ImportProduct,
  type MappedOrder,
  type OrderItem,
  type StockResult,
} from './types'

export interface EbayCreds {
  clientId: string
  clientSecret: string
  refreshToken: string
}

export class EbayError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message)
  }
}

type FetchLike = typeof fetch

const BASE = 'https://api.ebay.com'
const SCOPES = ['https://api.ebay.com/oauth/api_scope/sell.inventory', 'https://api.ebay.com/oauth/api_scope/sell.fulfillment'].join(' ')

// ---------------- Token ----------------

const tokens = new Map<string, { token: string; until: number }>()

export async function ebayToken(creds: EbayCreds, f: FetchLike = fetch): Promise<string> {
  const key = `${creds.clientId}:${creds.refreshToken}`
  const hit = tokens.get(key)
  if (hit && hit.until > Date.now()) return hit.token
  const ask = async (withScope: boolean) => {
    const res = await f(`${BASE}/identity/v1/oauth2/token`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${Buffer.from(`${creds.clientId}:${creds.clientSecret}`).toString('base64')}`,
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: creds.refreshToken, ...(withScope ? { scope: SCOPES } : {}) }).toString(),
    })
    const json = (await res.json().catch(() => null)) as { access_token?: string; expires_in?: number; error?: string; error_description?: string } | null
    return { res, json }
  }
  let r: Awaited<ReturnType<typeof ask>>
  try {
    r = await ask(true)
    // A token made with other scopes: ask again for the scopes it was given.
    if (!r.json?.access_token && r.json?.error === 'invalid_scope') r = await ask(false)
  } catch (err) {
    throw new EbayError(`Could not reach eBay (${err instanceof Error ? err.message : 'network error'}).`, 0)
  }
  const { res, json } = r
  if (!res.ok || !json?.access_token) {
    const why = [json?.error, json?.error_description].filter(Boolean).join(': ').slice(0, 200)
    // eBay refresh tokens carry "#r^1#"; the short-lived User Token does not.
    const looksAccess = !/#r\^1#/.test(creds.refreshToken)
    if (res.status === 400 || res.status === 401)
      throw new EbayError(
        `eBay did not accept the App ID, Cert ID and refresh token${why ? ` (${why})` : ''}. ${
          looksAccess
            ? 'That looks like the User Token, not the Refresh Token: on the User Tokens page copy the one labelled "Refresh Token".'
            : /client/i.test(why)
              ? 'Check the App ID and Cert ID are from the same Production keyset.'
              : 'Make a new token at User Tokens (OAuth, Production) and paste the Refresh Token again.'
        }`,
        res.status,
      )
    throw new EbayError(`eBay sign-in failed (${res.status}${why ? `: ${why}` : ''}).`, res.status)
  }
  tokens.set(key, { token: json.access_token, until: Date.now() + Math.max(60, (json.expires_in ?? 7200) - 120) * 1000 })
  return json.access_token
}

export async function ebayCall<T>(creds: EbayCreds, method: 'GET' | 'POST', path: string, body?: unknown, f: FetchLike = fetch): Promise<T> {
  const token = await ebayToken(creds, f)
  const ctrl = new AbortController()
  const t = setTimeout(() => ctrl.abort(), 30_000)
  let res: Response
  try {
    res = await f(`${BASE}${path}`, {
      method,
      signal: ctrl.signal,
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json', 'Content-Type': 'application/json', 'Content-Language': 'en-US' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch (err) {
    throw new EbayError(`Could not reach eBay (${err instanceof Error ? err.message : 'network error'}).`, 0)
  } finally {
    clearTimeout(t)
  }
  const json = (await res.json().catch(() => null)) as (T & { errors?: { message?: string }[] }) | null
  // bulk_update_price_quantity answers 207 with a result per SKU.
  if (!res.ok && res.status !== 207) {
    if (res.status === 401 || res.status === 403) throw new EbayError('eBay refused access. Check the token has the sell.inventory and sell.fulfillment scopes.', res.status)
    if (res.status === 429) throw new EbayError('eBay says too many requests. It will try again in 30 minutes.', 429)
    const msg = json?.errors?.[0]?.message
    throw new EbayError(`eBay error ${res.status}${msg ? `: ${msg}` : ''}.`, res.status)
  }
  return (json ?? ({} as T)) as T
}

// ---------------- Shapes ----------------

interface Amount {
  value?: string | number
  currency?: string
}
interface ELine {
  lineItemId?: string
  legacyItemId?: string
  legacyVariationId?: string
  sku?: string
  title?: string
  quantity?: number
  lineItemCost?: Amount
}
export interface EOrder {
  orderId: string
  creationDate?: string
  lastModifiedDate?: string
  orderFulfillmentStatus?: string
  orderPaymentStatus?: string
  cancelStatus?: { cancelState?: string }
  pricingSummary?: { total?: Amount }
  buyer?: { username?: string }
  fulfillmentStartInstructions?: { shippingStep?: { shipTo?: { fullName?: string; email?: string; primaryPhone?: { phoneNumber?: string }; contactAddress?: { countryCode?: string } } } }[]
  lineItems?: ELine[]
}
interface EInventoryItem {
  sku: string
  product?: { title?: string; imageUrls?: string[] }
  availability?: { shipToLocationAvailability?: { quantity?: number } }
}

// ---------------- Mapping ----------------

export function mapEbayInventory(items: EInventoryItem[]): ImportProduct[] {
  const seen = new Set<string>()
  const out: ImportProduct[] = []
  for (const it of items) {
    const sku = it.sku?.trim()
    if (!sku || seen.has(sku)) continue
    seen.add(sku)
    const q = it.availability?.shipToLocationAvailability?.quantity
    out.push({
      externalProductId: sku,
      name: (it.product?.title || sku).slice(0, 200),
      imageUrl: it.product?.imageUrls?.[0] ?? null,
      optionName: null,
      variants: [{ externalVariantId: sku, name: 'Default', sku, price: null, inventoryItemId: sku, revision: null, tracked: true, qty: typeof q === 'number' ? q : null }],
    })
  }
  return out
}

export function mapEbayOrder(o: EOrder): MappedOrder {
  const cancelled = o.cancelStatus?.cancelState === 'CANCELED'
  const pay = o.orderPaymentStatus
  const ship = o.fulfillmentStartInstructions?.[0]?.shippingStep?.shipTo
  const items: OrderItem[] = (o.lineItems ?? [])
    .filter((l) => (l.quantity ?? 0) > 0)
    .map((l) => {
      const sku = l.sku?.trim() || null
      const qty = Number(l.quantity) || 0
      const cost = toMoney(l.lineItemCost?.value)
      return {
        external_product_id: sku ?? l.legacyItemId ?? null,
        external_variant_id: sku ?? l.legacyVariationId ?? l.legacyItemId ?? null,
        name: l.title || sku || 'Item',
        option: null,
        sku,
        qty,
        price: cost !== null && qty ? toMoney(cost / qty) : null,
      }
    })
  return {
    external_id: o.orderId,
    number: o.orderId,
    status: cancelled ? 'CANCELED' : 'APPROVED',
    payment_status:
      pay === 'PAID' ? 'PAID' : pay === 'FULLY_REFUNDED' ? 'REFUNDED' : pay === 'PARTIALLY_REFUNDED' ? 'PAID' : 'NOT_PAID',
    fulfillment_status: o.orderFulfillmentStatus === 'FULFILLED' ? 'FULFILLED' : o.orderFulfillmentStatus === 'IN_PROGRESS' ? 'PARTIALLY_FULFILLED' : 'NOT_FULFILLED',
    currency: o.pricingSummary?.total?.currency ?? null,
    total: toMoney(o.pricingSummary?.total?.value),
    buyer_name: ship?.fullName?.trim() || o.buyer?.username || null,
    // eBay gives a relay address; replies reach the buyer through eBay.
    buyer_email: ship?.email || null,
    buyer_phone: ship?.primaryPhone?.phoneNumber || null,
    country: ship?.contactAddress?.countryCode?.toUpperCase() || null,
    items,
    ordered_at: o.creationDate ?? null,
    external_updated_at: o.lastModifiedDate ?? o.creationDate ?? null,
  }
}

// ---------------- Adapter ----------------

export function ebayAdapter(creds: EbayCreds, f: FetchLike = fetch): ChannelAdapter {
  return {
    kind: 'ebay',
    label: 'eBay',
    async connect() {
      await ebayToken(creds, f)
      await ebayCall(creds, 'GET', '/sell/fulfillment/v1/order?limit=1', undefined, f)
      return { externalId: `ebay:${creds.clientId}`, name: 'eBay' }
    },
    canImportProducts: () => true,
    async listCatalog() {
      const all: EInventoryItem[] = []
      for (let offset = 0, page = 0; page < 100; page++) {
        const r = await ebayCall<{ inventoryItems?: EInventoryItem[]; total?: number }>(creds, 'GET', `/sell/inventory/v1/inventory_item?limit=100&offset=${offset}`, undefined, f)
        const got = r.inventoryItems ?? []
        all.push(...got)
        offset += got.length
        if (!got.length || offset >= (r.total ?? 0)) break
      }
      return mapEbayInventory(all)
    },
    async ordersPage(since, cursor) {
      // eBay keeps two years of orders.
      const floor = Date.now() - 720 * 86_400_000
      const from = new Date(Math.max(new Date(since).getTime() || floor, floor)).toISOString()
      const offset = cursor ? Number(cursor) || 0 : 0
      const filter = encodeURIComponent(`lastmodifieddate:[${from}..]`)
      const r = await ebayCall<{ orders?: EOrder[]; total?: number }>(creds, 'GET', `/sell/fulfillment/v1/order?filter=${filter}&limit=200&offset=${offset}`, undefined, f)
      const got = r.orders ?? []
      const orders = got.map(mapEbayOrder)
      orders.sort((a, b) => (a.external_updated_at ?? '').localeCompare(b.external_updated_at ?? ''))
      const nextOffset = offset + got.length
      return { orders, next: got.length && nextOffset < (r.total ?? 0) ? String(nextOffset) : null }
    },
    canPushStock: () => true,
    async setStock(items) {
      const out: StockResult[] = []
      for (let i = 0; i < items.length; i += 25) {
        const batch = items.slice(i, i + 25)
        try {
          const r = await ebayCall<{ responses?: { sku?: string; statusCode?: number; errors?: { message?: string }[] }[] }>(
            creds,
            'POST',
            '/sell/inventory/v1/bulk_update_price_quantity',
            { requests: batch.map((b) => ({ sku: b.inventoryItemId, shipToLocationAvailability: { quantity: storeQty(b.quantity) } })) },
            f,
          )
          const bySku = new Map((r.responses ?? []).map((x) => [x.sku, x]))
          for (const b of batch) {
            const x = bySku.get(b.inventoryItemId)
            const ok = !!x && (x.statusCode ?? 0) >= 200 && (x.statusCode ?? 0) < 300
            out.push(ok ? { id: b.inventoryItemId, ok: true } : { id: b.inventoryItemId, ok: false, error: x?.errors?.[0]?.message ?? 'eBay did not accept the stock.' })
          }
        } catch (err) {
          for (const b of batch) out.push({ id: b.inventoryItemId, ok: false, error: err instanceof Error ? err.message : 'eBay error' })
        }
      }
      return out
    },
  }
}
