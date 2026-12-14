// ============================================================
// Amazon Seller Central connector (Selling Partner API): orders,
// listings and seller-fulfilled stock.
//
// The owner registers a private app in Seller Central (Apps & Services
// → Develop Apps), self-authorizes it and gives OrchidBird the LWA Client
// ID, Client Secret and Refresh Token, plus their Seller ID (Settings →
// Account Info → Merchant Token) and the marketplace they sell in.
//
// Amazon collects the buyer's payment, so an order counts as paid once
// it leaves Pending. Each Amazon SKU becomes one product with one option.
// Stock is only sent for seller-fulfilled listings; FBA stock is
// Amazon's.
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

export interface AmazonCreds {
  clientId: string
  clientSecret: string
  refreshToken: string
  sellerId: string
  marketplaceId: string
}

export class AmazonError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message)
  }
}

type FetchLike = typeof fetch

/** Marketplaces OrchidBird offers, with their SP-API region. */
export const AMAZON_MARKETPLACES: Record<string, { label: string; region: 'na' | 'eu' | 'fe'; currency: string }> = {
  ATVPDKIKX0DER: { label: 'United States', region: 'na', currency: 'USD' },
  A2EUQ1WTGCTBG2: { label: 'Canada', region: 'na', currency: 'CAD' },
  A1AM78C64UM0Y8: { label: 'Mexico', region: 'na', currency: 'MXN' },
  A2Q3Y263D00KWC: { label: 'Brazil', region: 'na', currency: 'BRL' },
  A1F83G8C2ARO7P: { label: 'United Kingdom', region: 'eu', currency: 'GBP' },
  A1PA6795UKMFR9: { label: 'Germany', region: 'eu', currency: 'EUR' },
  A13V1IB3VIYZZH: { label: 'France', region: 'eu', currency: 'EUR' },
  APJ6JRA9NG5V4: { label: 'Italy', region: 'eu', currency: 'EUR' },
  A1RKKUPIHCS9HS: { label: 'Spain', region: 'eu', currency: 'EUR' },
  A1805IZSGTT6HS: { label: 'Netherlands', region: 'eu', currency: 'EUR' },
  A2VIGQ35RCS4UG: { label: 'United Arab Emirates', region: 'eu', currency: 'AED' },
  A17E79C6D8DWNP: { label: 'Saudi Arabia', region: 'eu', currency: 'SAR' },
  A21TJRUUN4KGV: { label: 'India', region: 'eu', currency: 'INR' },
  A39IBJ37TRP1C6: { label: 'Australia', region: 'fe', currency: 'AUD' },
  A1VC38T7YXB528: { label: 'Japan', region: 'fe', currency: 'JPY' },
  A19VAU5U5O7RUS: { label: 'Singapore', region: 'fe', currency: 'SGD' },
}

const HOST = { na: 'https://sellingpartnerapi-na.amazon.com', eu: 'https://sellingpartnerapi-eu.amazon.com', fe: 'https://sellingpartnerapi-fe.amazon.com' }

export function amazonHost(marketplaceId: string): string {
  const m = AMAZON_MARKETPLACES[marketplaceId]
  if (!m) throw new AmazonError('Choose the Amazon marketplace you sell in.', 400)
  return HOST[m.region]
}

// ---------------- Token ----------------

const tokens = new Map<string, { token: string; until: number }>()

export async function amazonToken(creds: AmazonCreds, f: FetchLike = fetch): Promise<string> {
  const key = `${creds.clientId}:${creds.refreshToken}`
  const hit = tokens.get(key)
  if (hit && hit.until > Date.now()) return hit.token
  let res: Response
  try {
    res = await f('https://api.amazon.com/auth/o2/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: creds.refreshToken,
        client_id: creds.clientId,
        client_secret: creds.clientSecret,
      }).toString(),
    })
  } catch (err) {
    throw new AmazonError(`Could not reach Amazon (${err instanceof Error ? err.message : 'network error'}).`, 0)
  }
  const json = (await res.json().catch(() => null)) as { access_token?: string; expires_in?: number } | null
  if (!res.ok || !json?.access_token) {
    if (res.status === 400 || res.status === 401)
      throw new AmazonError('Amazon did not accept the Client ID, Client Secret and Refresh Token. Copy them again from Seller Central → Develop Apps.', res.status)
    throw new AmazonError(`Amazon sign-in failed (${res.status}).`, res.status)
  }
  tokens.set(key, { token: json.access_token, until: Date.now() + Math.max(60, (json.expires_in ?? 3600) - 120) * 1000 })
  return json.access_token
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

export async function amazonCall<T>(
  creds: AmazonCreds,
  method: 'GET' | 'PATCH',
  path: string,
  body?: unknown,
  f: FetchLike = fetch,
): Promise<T> {
  const token = await amazonToken(creds, f)
  for (let attempt = 0; ; attempt++) {
    const ctrl = new AbortController()
    const t = setTimeout(() => ctrl.abort(), 30_000)
    let res: Response
    try {
      res = await f(`${amazonHost(creds.marketplaceId)}${path}`, {
        method,
        signal: ctrl.signal,
        headers: { 'x-amz-access-token': token, Accept: 'application/json', 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      })
    } catch (err) {
      throw new AmazonError(`Could not reach Amazon (${err instanceof Error ? err.message : 'network error'}).`, 0)
    } finally {
      clearTimeout(t)
    }
    // Throttled: wait briefly and try once or twice more.
    if (res.status === 429 && attempt < 2) {
      await sleep(2000 * (attempt + 1))
      continue
    }
    const json = (await res.json().catch(() => null)) as (T & { errors?: { message?: string }[] }) | null
    if (!res.ok) {
      if (res.status === 401 || res.status === 403)
        throw new AmazonError('Amazon refused access. Check the app has the Product Listing, Inventory and Order roles and that the Seller ID is right.', res.status)
      if (res.status === 429) throw new AmazonError('Amazon says too many requests. It will try again in 30 minutes.', 429)
      const msg = json?.errors?.[0]?.message
      throw new AmazonError(`Amazon error ${res.status}${msg ? `: ${msg}` : ''}.`, res.status)
    }
    return (json ?? ({} as T)) as T
  }
}

// ---------------- Shapes ----------------

interface Money {
  amount?: number | string
  currencyCode?: string
}
interface AItem {
  orderItemId?: string
  quantityOrdered?: number
  product?: { asin?: string; title?: string; sellerSku?: string; price?: { unitPrice?: Money } }
  proceeds?: { proceedsTotal?: Money }
}
export interface AOrder {
  orderId: string
  createdTime?: string
  lastUpdatedTime?: string
  proceeds?: { grandTotal?: Money }
  fulfillment?: { fulfillmentStatus?: string; fulfilledBy?: string }
  orderItems?: AItem[]
}
interface AListing {
  sku: string
  summaries?: { marketplaceId?: string; asin?: string; productType?: string; itemName?: string; status?: string[]; mainImage?: { link?: string } }[]
  fulfillmentAvailability?: { fulfillmentChannelCode?: string; quantity?: number }[]
  offers?: { marketplaceId?: string; offerType?: string; price?: Money }[]
}

// ---------------- Mapping ----------------

/** inventoryItemId keeps the SKU and product type, both needed to set stock. */
export const amazonStockId = (sku: string, productType: string) => JSON.stringify([sku, productType])
export function parseAmazonStockId(id: string): { sku: string; productType: string } | null {
  try {
    const v = JSON.parse(id)
    if (Array.isArray(v) && typeof v[0] === 'string' && typeof v[1] === 'string') return { sku: v[0], productType: v[1] }
  } catch {
    /* not ours */
  }
  return null
}

export function mapAmazonListings(items: AListing[], marketplaceId: string): ImportProduct[] {
  const seen = new Set<string>()
  const out: ImportProduct[] = []
  for (const it of items) {
    const sku = it.sku?.trim()
    if (!sku || seen.has(sku)) continue
    seen.add(sku)
    const s = it.summaries?.find((x) => x.marketplaceId === marketplaceId) ?? it.summaries?.[0]
    const merchant = (it.fulfillmentAvailability ?? []).find((fa) => fa.fulfillmentChannelCode === 'DEFAULT')
    const offer = (it.offers ?? []).find((o) => o.offerType === 'B2C' && (!o.marketplaceId || o.marketplaceId === marketplaceId)) ?? it.offers?.[0]
    const productType = s?.productType || 'PRODUCT'
    out.push({
      externalProductId: sku,
      name: (s?.itemName || sku).slice(0, 200),
      imageUrl: s?.mainImage?.link || null,
      optionName: null,
      variants: [
        {
          externalVariantId: sku,
          name: 'Default',
          sku,
          price: toMoney(offer?.price?.amount),
          // Only seller-fulfilled listings take stock from OrchidBird.
          inventoryItemId: merchant ? amazonStockId(sku, productType) : null,
          revision: null,
          tracked: merchant ? true : false,
          qty: merchant && typeof merchant.quantity === 'number' ? merchant.quantity : null,
        },
      ],
    })
  }
  return out
}

export function mapAmazonOrder(o: AOrder): MappedOrder {
  const st = o.fulfillment?.fulfillmentStatus ?? ''
  const cancelled = st === 'CANCELLED'
  const pending = st === 'PENDING' || st === 'PENDING_AVAILABILITY'
  const items: OrderItem[] = (o.orderItems ?? [])
    .filter((i) => (i.quantityOrdered ?? 0) > 0)
    .map((i) => {
      const sku = i.product?.sellerSku?.trim() || null
      return {
        external_product_id: sku,
        external_variant_id: sku,
        name: i.product?.title || sku || i.product?.asin || 'Item',
        option: null,
        sku,
        qty: Number(i.quantityOrdered) || 0,
        price: toMoney(i.product?.price?.unitPrice?.amount),
      }
    })
  return {
    external_id: o.orderId,
    number: o.orderId,
    status: cancelled ? 'CANCELED' : 'APPROVED',
    payment_status: cancelled || pending ? 'NOT_PAID' : 'PAID',
    fulfillment_status: st === 'SHIPPED' ? 'FULFILLED' : st === 'PARTIALLY_SHIPPED' ? 'PARTIALLY_FULFILLED' : 'NOT_FULFILLED',
    currency: o.proceeds?.grandTotal?.currencyCode ?? null,
    total: toMoney(o.proceeds?.grandTotal?.amount),
    // Buyer details are restricted data on Amazon; messages go through Amazon.
    buyer_name: null,
    buyer_email: null,
    buyer_phone: null,
    country: null,
    items,
    ordered_at: o.createdTime ?? null,
    external_updated_at: o.lastUpdatedTime ?? o.createdTime ?? null,
  }
}

// ---------------- Adapter ----------------

export function amazonAdapter(creds: AmazonCreds, f: FetchLike = fetch): ChannelAdapter {
  const mp = AMAZON_MARKETPLACES[creds.marketplaceId]
  const seller = encodeURIComponent(creds.sellerId)
  return {
    kind: 'amazon',
    label: 'Amazon',
    async connect() {
      if (!mp) throw new AmazonError('Choose the Amazon marketplace you sell in.', 400)
      const r = await amazonCall<{ payload?: { marketplace?: { id?: string }; participation?: { isParticipating?: boolean } }[] }>(
        creds,
        'GET',
        '/sellers/v1/marketplaceParticipations',
        undefined,
        f,
      )
      const ok = (r.payload ?? []).some((p) => p.marketplace?.id === creds.marketplaceId && p.participation?.isParticipating !== false)
      if (!ok) throw new AmazonError(`This seller account doesn't sell on Amazon ${mp.label}. Choose another marketplace.`, 400)
      // Proves the Seller ID and listing access.
      await amazonCall(creds, 'GET', `/listings/2021-08-01/items/${seller}?marketplaceIds=${creds.marketplaceId}&pageSize=1`, undefined, f)
      return { externalId: `amazon:${creds.sellerId}:${creds.marketplaceId}`, name: `Amazon ${mp.label}`, currency: mp.currency }
    },
    canImportProducts: () => true,
    async listCatalog() {
      const all: AListing[] = []
      let token: string | null = null
      // Amazon pages through at most 1000 listings, 20 at a time.
      for (let page = 0; page < 50; page++) {
        const q = new URLSearchParams({
          marketplaceIds: creds.marketplaceId,
          includedData: 'summaries,offers,fulfillmentAvailability',
          pageSize: '20',
        })
        if (token) q.set('pageToken', token)
        const r: { items?: AListing[]; pagination?: { nextToken?: string } } = await amazonCall(
          creds,
          'GET',
          `/listings/2021-08-01/items/${seller}?${q.toString()}`,
          undefined,
          f,
        )
        all.push(...(r.items ?? []))
        token = r.pagination?.nextToken ?? null
        if (!token) break
        await sleep(250)
      }
      return mapAmazonListings(all, creds.marketplaceId)
    },
    async ordersPage(since, cursor) {
      const floor = Date.now() - 365 * 86_400_000
      const from = new Date(Math.max(new Date(since).getTime() || floor, floor)).toISOString()
      const q = new URLSearchParams({
        marketplaceIds: creds.marketplaceId,
        lastUpdatedAfter: from,
        includedData: 'PROCEEDS,FULFILLMENT',
        maxResultsPerPage: '100',
      })
      if (cursor) q.set('paginationToken', cursor)
      const r = await amazonCall<{ orders?: AOrder[]; pagination?: { nextToken?: string } }>(creds, 'GET', `/orders/2026-01-01/orders?${q.toString()}`, undefined, f)
      const orders = (r.orders ?? []).map(mapAmazonOrder)
      orders.sort((a, b) => (a.external_updated_at ?? '').localeCompare(b.external_updated_at ?? ''))
      return { orders, next: r.pagination?.nextToken || null }
    },
    canPushStock: () => true,
    async setStock(items) {
      const out: StockResult[] = []
      for (const it of items) {
        const id = parseAmazonStockId(it.inventoryItemId)
        if (!id) {
          out.push({ id: it.inventoryItemId, ok: false, error: 'Not a seller-fulfilled Amazon listing.' })
          continue
        }
        try {
          const r = await amazonCall<{ status?: string; issues?: { severity?: string; message?: string }[] }>(
            creds,
            'PATCH',
            `/listings/2021-08-01/items/${seller}/${encodeURIComponent(id.sku)}?marketplaceIds=${creds.marketplaceId}`,
            {
              productType: id.productType,
              patches: [
                {
                  op: 'replace',
                  path: '/attributes/fulfillment_availability',
                  value: [{ fulfillment_channel_code: 'DEFAULT', quantity: storeQty(it.quantity) }],
                },
              ],
            },
            f,
          )
          const err = r.issues?.find((i) => i.severity === 'ERROR')
          out.push(r.status === 'INVALID' || err ? { id: it.inventoryItemId, ok: false, error: err?.message ?? 'Amazon did not accept the stock.' } : { id: it.inventoryItemId, ok: true })
        } catch (err) {
          out.push({ id: it.inventoryItemId, ok: false, error: err instanceof Error ? err.message : 'Amazon error' })
        }
        await sleep(250)
      }
      return out
    },
  }
}
