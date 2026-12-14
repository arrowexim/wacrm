// ============================================================
// TikTok Shop connector (Partner API 202309).
//
// The owner creates an app in TikTok Shop Partner Center with the
// Product, Order and Inventory scopes and sets its redirect URL to
// OrchidBird's callback. They give OrchidBird the App key, App secret and
// Service ID; OrchidBird sends them to TikTok to authorize the shop,
// swaps the code for tokens and keeps them fresh. Every call is signed
// with HMAC-SHA256 as TikTok Shop requires.
// ============================================================

import { createHmac, randomBytes } from 'node:crypto'
import { storeQty, toMoney, type ChannelAdapter, type ImportProduct, type MappedOrder, type StockResult } from './types'

export interface TikTokCreds {
  appKey: string
  appSecret: string
  accessToken: string
  /** Unix seconds. */
  accessExpires: number
  refreshToken: string
  shopCipher: string
  shopId: string
}

export class TikTokError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message)
  }
}

type FetchLike = typeof fetch
const API = 'https://open-api.tiktokglobalshop.com'
const AUTH = 'https://auth.tiktok-shops.com'
export const TIKTOK_COOKIE = 'tts_connect'
export const TIKTOK_REGIONS = { global: 'https://services.tiktokshop.com', us: 'https://services.us.tiktokshop.com' } as const
export type TikTokRegion = keyof typeof TIKTOK_REGIONS

export function tiktokRedirectUri() {
  return `${(process.env.NEXT_PUBLIC_SITE_URL || 'https://crm.arrowexim.com').replace(/\/+$/, '')}/api/channels/tiktok/callback`
}

export function tiktokAuthorizeUrl(region: TikTokRegion, serviceId: string, state: string) {
  return `${TIKTOK_REGIONS[region]}/open/authorize?service_id=${encodeURIComponent(serviceId)}&state=${encodeURIComponent(state)}`
}

export const tiktokState = () => randomBytes(16).toString('base64url')

/** TikTok Shop request signature: HMAC-SHA256(secret, secret + path + sorted params + body + secret), hex. */
export function tiktokSign(secret: string, path: string, params: Record<string, string>, body = ''): string {
  const base = Object.keys(params)
    .filter((k) => k !== 'sign' && k !== 'access_token')
    .sort()
    .map((k) => `${k}${params[k]}`)
    .join('')
  return createHmac('sha256', secret).update(`${secret}${path}${base}${body}${secret}`).digest('hex')
}

/** What is kept (encrypted) for a TikTok shop; the shop id is the channel's external id. */
export function tiktokStored(c: TikTokCreds): Record<string, string> {
  return { appKey: c.appKey, appSecret: c.appSecret, accessToken: c.accessToken, accessExpires: String(c.accessExpires), refreshToken: c.refreshToken, shopCipher: c.shopCipher }
}

// ---------------- Tokens ----------------

interface TokenData {
  access_token: string
  access_token_expire_in: number
  refresh_token: string
  seller_name?: string
}

async function tokenCall(params: Record<string, string>, f: FetchLike): Promise<TokenData> {
  const res = await f(`${AUTH}/api/v2/token/get?${new URLSearchParams(params)}`, { headers: { Accept: 'application/json' } })
  const j = (await res.json().catch(() => null)) as { code?: number; message?: string; data?: TokenData } | null
  if (!res.ok || !j || j.code !== 0 || !j.data?.access_token) throw new TikTokError(`TikTok Shop did not give access: ${j?.message ?? res.status}`, res.status || 400)
  return j.data
}

export async function tiktokExchangeCode(appKey: string, appSecret: string, code: string, f: FetchLike = fetch) {
  return tokenCall({ app_key: appKey, app_secret: appSecret, auth_code: code, grant_type: 'authorized_code' }, f)
}

async function freshToken(creds: TikTokCreds, onRotate: ((c: TikTokCreds) => Promise<void> | void) | undefined, f: FetchLike) {
  if (creds.accessToken && creds.accessExpires - 600 > Date.now() / 1000) return creds.accessToken
  const t = await tokenCall({ app_key: creds.appKey, app_secret: creds.appSecret, refresh_token: creds.refreshToken, grant_type: 'refresh_token' }, f)
  creds.accessToken = t.access_token
  creds.accessExpires = t.access_token_expire_in
  creds.refreshToken = t.refresh_token || creds.refreshToken
  await onRotate?.({ ...creds })
  return creds.accessToken
}

/** One signed call. `cipher` false for calls that are not about one shop. */
export async function tiktokCall<T>(
  creds: Pick<TikTokCreds, 'appKey' | 'appSecret' | 'shopCipher'>,
  token: string,
  method: 'GET' | 'POST',
  path: string,
  query: Record<string, string> = {},
  body?: unknown,
  f: FetchLike = fetch,
  cipher = true,
): Promise<T> {
  const params: Record<string, string> = { ...query, app_key: creds.appKey, timestamp: String(Math.floor(Date.now() / 1000)) }
  if (cipher && creds.shopCipher) params.shop_cipher = creds.shopCipher
  const raw = body === undefined ? '' : JSON.stringify(body)
  params.sign = tiktokSign(creds.appSecret, path, params, raw)
  const ctrl = new AbortController()
  const t = setTimeout(() => ctrl.abort(), 30_000)
  let res: Response
  try {
    res = await f(`${API}${path}?${new URLSearchParams(params)}`, {
      method,
      signal: ctrl.signal,
      headers: { 'x-tts-access-token': token, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: raw || undefined,
    })
  } catch (err) {
    throw new TikTokError(`Could not reach TikTok Shop (${err instanceof Error ? err.message : 'network error'}).`, 0)
  } finally {
    clearTimeout(t)
  }
  const j = (await res.json().catch(() => null)) as { code?: number; message?: string; data?: T } | null
  if (!j || j.code !== 0) {
    const msg = j?.message ?? `HTTP ${res.status}`
    if (res.status === 401 || /access.?token|unauthori/i.test(msg)) throw new TikTokError('TikTok Shop access ended. Connect TikTok Shop again.', 401)
    throw new TikTokError(`TikTok Shop error: ${msg}`, res.status || 400)
  }
  return (j.data ?? {}) as T
}

/** The first authorized shop for these tokens. */
export async function tiktokFirstShop(appKey: string, appSecret: string, token: string, f: FetchLike = fetch) {
  const d = await tiktokCall<{ shops?: { id: string; name?: string; region?: string; cipher: string }[] }>(
    { appKey, appSecret, shopCipher: '' },
    token,
    'GET',
    '/authorization/202309/shops',
    {},
    undefined,
    f,
    false,
  )
  const s = d.shops?.[0]
  if (!s) throw new TikTokError('No TikTok shop was authorized for this app.', 400)
  return s
}

// ---------------- Shapes ----------------

interface TSku {
  id: string
  seller_sku?: string
  price?: { currency?: string; sale_price?: string; tax_exclusive_price?: string }
  inventory?: { quantity?: number; warehouse_id?: string }[]
  sales_attributes?: { name?: string; value_name?: string }[]
}
interface TProduct {
  id: string
  title?: string
  status?: string
  main_images?: { urls?: string[] }[]
  skus?: TSku[]
}
export interface TOrder {
  id: string
  status?: string
  create_time?: number
  update_time?: number
  buyer_email?: string
  payment?: { currency?: string; total_amount?: string }
  recipient_address?: { name?: string; phone_number?: string; region_code?: string }
  line_items?: { product_id?: string; sku_id?: string; product_name?: string; sku_name?: string; seller_sku?: string; sale_price?: string }[]
}

// Stock item id: "<product id>:<sku id>:<warehouse id>".
export const tiktokStockId = (productId: string, skuId: string, warehouseId: string) => `${productId}:${skuId}:${warehouseId}`

// ---------------- Mapping ----------------

export function mapTikTokProduct(p: TProduct): ImportProduct {
  const skus = p.skus ?? []
  const optionName = [...new Set(skus.flatMap((s) => (s.sales_attributes ?? []).map((a) => a.name).filter(Boolean) as string[]))].join(' / ').slice(0, 60) || null
  const seen = new Set<string>()
  return {
    externalProductId: p.id,
    name: (p.title ?? 'Product').slice(0, 200),
    imageUrl: p.main_images?.[0]?.urls?.[0] ?? null,
    optionName,
    variants: skus.map((s) => {
      const base = ((s.sales_attributes ?? []).map((a) => a.value_name).filter(Boolean).join(' / ') || (skus.length > 1 ? `Option ${s.seller_sku || s.id.slice(-6)}` : 'Default')).slice(0, 110)
      let name = base
      for (let n = 2; seen.has(name.toLowerCase()); n++) name = `${base} (${n})`
      seen.add(name.toLowerCase())
      const inv = s.inventory?.[0]
      return {
        externalVariantId: s.id,
        name,
        sku: s.seller_sku?.trim() || null,
        price: toMoney(s.price?.sale_price ?? s.price?.tax_exclusive_price),
        inventoryItemId: inv?.warehouse_id ? tiktokStockId(p.id, s.id, inv.warehouse_id) : null,
        revision: null,
        tracked: inv ? true : null,
        qty: inv ? Number(inv.quantity ?? 0) : null,
      }
    }),
  }
}

const SHIPPED = new Set(['IN_TRANSIT', 'DELIVERED', 'COMPLETED'])

export function mapTikTokOrder(o: TOrder): MappedOrder {
  // TikTok lists one line per unit: group them by SKU.
  const lines = new Map<string, MappedOrder['items'][number]>()
  for (const li of o.line_items ?? []) {
    const key = li.sku_id ?? li.product_id ?? li.product_name ?? 'item'
    const cur = lines.get(key)
    if (cur) cur.qty += 1
    else
      lines.set(key, {
        external_product_id: li.product_id ?? null,
        external_variant_id: li.sku_id ?? null,
        name: li.product_name ?? 'Item',
        option: li.sku_name && li.sku_name !== 'Default' ? li.sku_name : null,
        sku: li.seller_sku ?? null,
        qty: 1,
        price: toMoney(li.sale_price),
      })
  }
  const st = o.status ?? ''
  const at = (s?: number) => (s ? new Date(s * 1000).toISOString() : null)
  return {
    external_id: o.id,
    number: o.id,
    status: st === 'CANCELLED' ? 'CANCELED' : 'APPROVED',
    payment_status: st === 'UNPAID' ? 'NOT_PAID' : st === 'CANCELLED' ? 'NOT_PAID' : 'PAID',
    fulfillment_status: SHIPPED.has(st) ? 'FULFILLED' : st === 'PARTIALLY_SHIPPING' ? 'PARTIALLY_FULFILLED' : 'NOT_FULFILLED',
    currency: o.payment?.currency ?? null,
    total: toMoney(o.payment?.total_amount),
    buyer_name: o.recipient_address?.name || null,
    buyer_email: o.buyer_email || null,
    buyer_phone: o.recipient_address?.phone_number || null,
    country: o.recipient_address?.region_code || null,
    items: [...lines.values()],
    ordered_at: at(o.create_time),
    external_updated_at: at(o.update_time),
  }
}

// ---------------- Adapter ----------------

export function tiktokAdapter(creds: TikTokCreds, onRotate?: (c: TikTokCreds) => Promise<void> | void, f: FetchLike = fetch): ChannelAdapter {
  const call = async <T,>(method: 'GET' | 'POST', path: string, query: Record<string, string> = {}, body?: unknown) =>
    tiktokCall<T>(creds, await freshToken(creds, onRotate, f), method, path, query, body, f)
  return {
    kind: 'tiktok',
    label: 'TikTok Shop',
    async connect() {
      const token = await freshToken(creds, onRotate, f)
      const shop = await tiktokFirstShop(creds.appKey, creds.appSecret, token, f)
      return { externalId: shop.id, name: shop.name ? `${shop.name} (TikTok Shop)` : 'TikTok Shop', settings: { region: shop.region ?? null } }
    },
    canImportProducts: () => true,
    async listCatalog() {
      const ids: string[] = []
      let page: string | undefined
      for (let i = 0; i < 50; i++) {
        const d = await call<{ products?: { id: string }[]; next_page_token?: string }>('POST', '/product/202309/products/search', { page_size: '100', ...(page ? { page_token: page } : {}) }, { status: 'ACTIVATE' })
        ids.push(...(d.products ?? []).map((p) => p.id))
        if (!d.next_page_token) break
        page = d.next_page_token
      }
      const out: ImportProduct[] = []
      for (const id of ids) out.push(mapTikTokProduct(await call<TProduct>('GET', `/product/202309/products/${id}`)))
      return out
    },
    async ordersPage(since, cursor) {
      const d = await call<{ orders?: TOrder[]; next_page_token?: string }>(
        'POST',
        '/order/202309/orders/search',
        { page_size: '50', sort_field: 'update_time', sort_order: 'ASC', ...(cursor ? { page_token: cursor } : {}) },
        { update_time_ge: Math.floor(new Date(since).getTime() / 1000) },
      )
      return { orders: (d.orders ?? []).map(mapTikTokOrder), next: d.next_page_token || null }
    },
    canPushStock: () => true,
    async setStock(items) {
      const out: StockResult[] = []
      const byProduct = new Map<string, typeof items>()
      for (const i of items) {
        const pid = i.inventoryItemId.split(':')[0]
        byProduct.set(pid, [...(byProduct.get(pid) ?? []), i])
      }
      for (const [pid, list] of byProduct) {
        try {
          await call('POST', `/product/202309/products/${pid}/inventory/update`, {}, {
            skus: list.map((p) => {
              const [, sku, wh] = p.inventoryItemId.split(':')
              return { id: sku, inventory: [{ warehouse_id: wh, quantity: storeQty(p.quantity) }] }
            }),
          })
          for (const p of list) out.push({ id: p.inventoryItemId, ok: true })
        } catch (err) {
          for (const p of list) out.push({ id: p.inventoryItemId, ok: false, error: err instanceof Error ? err.message : 'Failed' })
        }
      }
      return out
    },
  }
}
