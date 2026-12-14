// ============================================================
// Etsy connector (Open API v3): receipts (orders), listings with their
// variations, and stock.
//
// The owner makes an app at etsy.com/developers (callback
// https://<crm>/api/channels/etsy/callback), pastes its keystring and
// shared secret, and signs in to Etsy once to allow access. Etsy gives a
// new refresh token every time OrchidBird renews access, so the adapter
// hands each new one back to be saved.
// ============================================================

import { createHash, randomBytes } from 'node:crypto'
import {
  storeQty,
  type ChannelAdapter,
  type ImportProduct,
  type MappedOrder,
  type OrderItem,
  type StockResult,
} from './types'

export interface EtsyCreds {
  keystring: string
  secret: string
  refreshToken: string
  shopId: string
}

export class EtsyError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message)
  }
}

type FetchLike = typeof fetch

const API = 'https://api.etsy.com/v3/application'
const TOKEN_URL = 'https://api.etsy.com/v3/public/oauth/token'
export const ETSY_SCOPES = 'shops_r listings_r listings_w transactions_r'
export const ETSY_COOKIE = 'etsy_oauth'

/** The callback address the owner registers in their Etsy app. */
export function etsyRedirectUri() {
  return `${(process.env.NEXT_PUBLIC_SITE_URL || 'https://crm.arrowexim.com').replace(/\/+$/, '')}/api/channels/etsy/callback`
}

// ---------------- Sign-in (OAuth 2 with PKCE) ----------------

export function etsyPkce() {
  const verifier = randomBytes(32).toString('base64url')
  const challenge = createHash('sha256').update(verifier).digest('base64url')
  const state = randomBytes(18).toString('base64url')
  return { verifier, challenge, state }
}

export function etsyAuthorizeUrl(keystring: string, redirectUri: string, challenge: string, state: string): string {
  const q = new URLSearchParams({
    response_type: 'code',
    client_id: keystring,
    redirect_uri: redirectUri,
    scope: ETSY_SCOPES,
    state,
    code_challenge: challenge,
    code_challenge_method: 'S256',
  })
  return `https://www.etsy.com/oauth/connect?${q.toString()}`
}

interface TokenResponse {
  access_token?: string
  refresh_token?: string
  expires_in?: number
  error_description?: string
}

async function postToken(body: Record<string, string>, f: FetchLike): Promise<TokenResponse & { ok: boolean; status: number }> {
  let res: Response
  try {
    res = await f(TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body: new URLSearchParams(body).toString(),
    })
  } catch (err) {
    throw new EtsyError(`Could not reach Etsy (${err instanceof Error ? err.message : 'network error'}).`, 0)
  }
  const json = ((await res.json().catch(() => null)) ?? {}) as TokenResponse
  return { ...json, ok: res.ok, status: res.status }
}

/** Swap the sign-in code for tokens and find the seller's shop. */
export async function etsyExchangeCode(
  keystring: string,
  secret: string,
  code: string,
  verifier: string,
  redirectUri: string,
  f: FetchLike = fetch,
): Promise<{ refreshToken: string; shopId: string }> {
  const t = await postToken({ grant_type: 'authorization_code', client_id: keystring, redirect_uri: redirectUri, code, code_verifier: verifier }, f)
  if (!t.ok || !t.access_token || !t.refresh_token) throw new EtsyError('Etsy did not finish the sign-in. Try Connect Etsy again.', t.status)
  const me = await rawCall<{ user_id?: number; shop_id?: number }>(keystring, secret, t.access_token, 'GET', '/users/me', undefined, f)
  if (!me.shop_id) throw new EtsyError('This Etsy account has no shop.', 404)
  return { refreshToken: t.refresh_token, shopId: String(me.shop_id) }
}

// ---------------- Calls ----------------

const tokens = new Map<string, { token: string; until: number }>()

export async function etsyToken(creds: EtsyCreds, onRotate?: (c: EtsyCreds) => Promise<void> | void, f: FetchLike = fetch): Promise<string> {
  const hit = tokens.get(creds.shopId)
  if (hit && hit.until > Date.now()) return hit.token
  const t = await postToken({ grant_type: 'refresh_token', client_id: creds.keystring, refresh_token: creds.refreshToken }, f)
  if (!t.ok || !t.access_token) {
    if (t.status === 400 || t.status === 401)
      throw new EtsyError('Etsy access has expired or was removed. Disconnect Etsy and connect it again.', t.status)
    throw new EtsyError(`Etsy sign-in failed (${t.status}).`, t.status)
  }
  if (t.refresh_token && t.refresh_token !== creds.refreshToken) {
    creds.refreshToken = t.refresh_token
    await onRotate?.({ ...creds })
  }
  tokens.set(creds.shopId, { token: t.access_token, until: Date.now() + Math.max(60, (t.expires_in ?? 3600) - 120) * 1000 })
  return t.access_token
}

async function rawCall<T>(keystring: string, secret: string, token: string, method: 'GET' | 'PUT', path: string, body: unknown, f: FetchLike): Promise<T> {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 30_000)
  let res: Response
  try {
    res = await f(`${API}${path}`, {
      method,
      signal: ctrl.signal,
      headers: { 'x-api-key': `${keystring}:${secret}`, Authorization: `Bearer ${token}`, Accept: 'application/json', 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch (err) {
    throw new EtsyError(`Could not reach Etsy (${err instanceof Error ? err.message : 'network error'}).`, 0)
  } finally {
    clearTimeout(timer)
  }
  const json = (await res.json().catch(() => null)) as (T & { error?: string }) | null
  if (!res.ok) {
    if (res.status === 401 || res.status === 403) throw new EtsyError('Etsy refused access. Disconnect Etsy and connect it again.', res.status)
    if (res.status === 429) throw new EtsyError('Etsy says too many requests. It will try again in 30 minutes.', 429)
    throw new EtsyError(`Etsy error ${res.status}${json?.error ? `: ${json.error}` : ''}.`, res.status)
  }
  return (json ?? ({} as T)) as T
}

// ---------------- Shapes ----------------

interface EMoney {
  amount?: number
  divisor?: number
  currency_code?: string
}
const money = (m?: EMoney | null) => (m && typeof m.amount === 'number' && m.divisor ? Math.round((m.amount / m.divisor) * 100) / 100 : null)

interface EOffering {
  offering_id?: number
  price?: EMoney | number
  quantity?: number
  is_enabled?: boolean
  is_deleted?: boolean
  readiness_state_id?: number | null
}
interface EPropertyValue {
  property_id?: number
  property_name?: string
  scale_id?: number | null
  scale_name?: string | null
  value_ids?: number[]
  values?: string[]
}
interface EProduct {
  product_id?: number
  sku?: string
  is_deleted?: boolean
  offerings?: EOffering[]
  property_values?: EPropertyValue[]
}
export interface EInventory {
  products?: EProduct[]
  price_on_property?: number[]
  quantity_on_property?: number[]
  sku_on_property?: number[]
  readiness_state_on_property?: number[]
}
interface EListing {
  listing_id: number
  title?: string
  price?: EMoney
  images?: { url_570xN?: string; url_fullxfull?: string }[]
  inventory?: EInventory
}
interface ETransaction {
  transaction_id?: number
  title?: string
  quantity?: number
  listing_id?: number
  product_id?: number
  sku?: string
  price?: EMoney
  variations?: { formatted_name?: string; formatted_value?: string }[]
}
export interface EReceipt {
  receipt_id: number
  name?: string
  buyer_email?: string
  status?: string
  is_paid?: boolean
  is_shipped?: boolean
  country_iso?: string
  create_timestamp?: number
  updated_timestamp?: number
  grandtotal?: EMoney
  transactions?: ETransaction[]
}

// ---------------- Mapping ----------------

export function mapEtsyListings(listings: EListing[]): ImportProduct[] {
  return listings.map((l) => {
    const products = (l.inventory?.products ?? []).filter((p) => !p.is_deleted && p.product_id)
    const optionName = products[0]?.property_values?.map((v) => v.property_name).filter(Boolean).join(' / ') || null
    return {
      externalProductId: String(l.listing_id),
      name: (l.title || `Etsy listing ${l.listing_id}`).slice(0, 200),
      imageUrl: l.images?.[0]?.url_570xN ?? l.images?.[0]?.url_fullxfull ?? null,
      optionName,
      variants: products.map((p) => {
        const off = (p.offerings ?? []).find((o) => !o.is_deleted) ?? p.offerings?.[0]
        const name = (p.property_values ?? []).map((v) => (v.values ?? []).join(' ')).filter(Boolean).join(' / ') || 'Default'
        return {
          externalVariantId: String(p.product_id),
          name: name.slice(0, 120),
          sku: p.sku?.trim() || null,
          price: typeof off?.price === 'object' ? money(off.price) : typeof off?.price === 'number' ? off.price : money(l.price),
          inventoryItemId: `${l.listing_id}:${p.product_id}`,
          revision: null,
          tracked: true,
          qty: typeof off?.quantity === 'number' ? off.quantity : null,
        }
      }),
    }
  })
}

export function mapEtsyReceipt(r: EReceipt): MappedOrder {
  const st = (r.status ?? '').toLowerCase()
  const cancelled = st === 'canceled' || st === 'cancelled'
  const items: OrderItem[] = (r.transactions ?? [])
    .filter((t) => (t.quantity ?? 0) > 0)
    .map((t) => ({
      external_product_id: t.listing_id ? String(t.listing_id) : null,
      external_variant_id: t.product_id ? String(t.product_id) : null,
      name: t.title || t.sku || 'Item',
      option: (t.variations ?? []).map((v) => `${v.formatted_name}: ${v.formatted_value}`).join(', ') || null,
      sku: t.sku?.trim() || null,
      qty: Number(t.quantity) || 0,
      price: money(t.price),
    }))
  const iso = (s?: number) => (s ? new Date(s * 1000).toISOString() : null)
  return {
    external_id: String(r.receipt_id),
    number: String(r.receipt_id),
    status: cancelled ? 'CANCELED' : 'APPROVED',
    payment_status: st === 'fully refunded' ? 'REFUNDED' : r.is_paid ? 'PAID' : 'NOT_PAID',
    fulfillment_status: r.is_shipped || st === 'completed' ? 'FULFILLED' : 'NOT_FULFILLED',
    currency: r.grandtotal?.currency_code ?? null,
    total: money(r.grandtotal),
    buyer_name: r.name?.trim() || null,
    buyer_email: r.buyer_email || null,
    buyer_phone: null,
    country: r.country_iso?.toUpperCase() || null,
    items,
    ordered_at: iso(r.create_timestamp),
    external_updated_at: iso(r.updated_timestamp ?? r.create_timestamp),
  }
}

/** Etsy's PUT wants the whole inventory back, minus read-only fields, prices as decimals. */
export function etsyInventoryUpdate(inv: EInventory, qtyByProduct: Map<string, number>) {
  return {
    products: (inv.products ?? [])
      .filter((p) => !p.is_deleted)
      .map((p) => ({
        sku: p.sku ?? '',
        property_values: (p.property_values ?? []).map((v) => ({
          property_id: v.property_id,
          property_name: v.property_name,
          scale_id: v.scale_id ?? null,
          value_ids: v.value_ids ?? [],
          values: v.values ?? [],
        })),
        offerings: (p.offerings ?? [])
          .filter((o) => !o.is_deleted)
          .map((o) => {
            const q = qtyByProduct.get(String(p.product_id))
            const out: Record<string, unknown> = {
              price: typeof o.price === 'object' ? money(o.price) : o.price,
              quantity: q === undefined ? o.quantity : Math.min(999, storeQty(q)),
              is_enabled: o.is_enabled ?? true,
            }
            if (o.readiness_state_id != null) out.readiness_state_id = o.readiness_state_id
            return out
          }),
      })),
    price_on_property: inv.price_on_property ?? [],
    quantity_on_property: inv.quantity_on_property ?? [],
    sku_on_property: inv.sku_on_property ?? [],
    ...(inv.readiness_state_on_property ? { readiness_state_on_property: inv.readiness_state_on_property } : {}),
  }
}

// ---------------- Adapter ----------------

export function etsyAdapter(creds: EtsyCreds, onRotate?: (c: EtsyCreds) => Promise<void> | void, f: FetchLike = fetch): ChannelAdapter {
  const call = async <T,>(method: 'GET' | 'PUT', path: string, body?: unknown) =>
    rawCall<T>(creds.keystring, creds.secret, await etsyToken(creds, onRotate, f), method, path, body, f)
  const shop = encodeURIComponent(creds.shopId)
  return {
    kind: 'etsy',
    label: 'Etsy',
    async connect() {
      const s = await call<{ shop_name?: string; currency_code?: string }>('GET', `/shops/${shop}`)
      return { externalId: `etsy:${creds.shopId}`, name: s.shop_name ? `Etsy · ${s.shop_name}` : 'Etsy', currency: s.currency_code ?? null }
    },
    canImportProducts: () => true,
    async listCatalog() {
      const all: EListing[] = []
      for (let offset = 0, page = 0; page < 50; page++) {
        const r = await call<{ count?: number; results?: EListing[] }>('GET', `/shops/${shop}/listings?state=active&limit=100&offset=${offset}&includes=Images,Inventory`)
        const got = r.results ?? []
        all.push(...got)
        offset += got.length
        if (!got.length || offset >= (r.count ?? 0)) break
      }
      return mapEtsyListings(all)
    },
    async ordersPage(since, cursor) {
      const floor = Date.now() - 365 * 86_400_000
      const from = Math.floor(Math.max(new Date(since).getTime() || floor, floor) / 1000)
      const offset = cursor ? Number(cursor) || 0 : 0
      const r = await call<{ count?: number; results?: EReceipt[] }>(
        'GET',
        `/shops/${shop}/receipts?min_last_modified=${from}&limit=100&offset=${offset}&sort_on=updated&sort_order=asc`,
      )
      const got = r.results ?? []
      const orders = got.map(mapEtsyReceipt)
      orders.sort((a, b) => (a.external_updated_at ?? '').localeCompare(b.external_updated_at ?? ''))
      const next = offset + got.length
      return { orders, next: got.length && next < (r.count ?? 0) ? String(next) : null }
    },
    canPushStock: () => true,
    async setStock(items) {
      const out: StockResult[] = []
      const byListing = new Map<string, { id: string; product: string; qty: number }[]>()
      for (const it of items) {
        const [listing, product] = it.inventoryItemId.split(':')
        if (!listing || !product) {
          out.push({ id: it.inventoryItemId, ok: false, error: 'Not an Etsy listing.' })
          continue
        }
        byListing.set(listing, [...(byListing.get(listing) ?? []), { id: it.inventoryItemId, product, qty: it.quantity }])
      }
      for (const [listing, list] of byListing) {
        try {
          const inv = await call<EInventory>('GET', `/listings/${encodeURIComponent(listing)}/inventory`)
          await call('PUT', `/listings/${encodeURIComponent(listing)}/inventory`, etsyInventoryUpdate(inv, new Map(list.map((x) => [x.product, x.qty]))))
          for (const x of list) out.push({ id: x.id, ok: true })
        } catch (err) {
          for (const x of list) out.push({ id: x.id, ok: false, error: err instanceof Error ? err.message : 'Etsy error' })
        }
      }
      return out
    },
  }
}
