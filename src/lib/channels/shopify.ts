// ============================================================
// Shopify store connector (GraphQL Admin API).
//
// Since 2026 new custom apps are made in Shopify's Dev Dashboard; the
// owner gives OrchidBird the shop domain plus the app's Client ID and
// Client secret, and OrchidBird asks Shopify for a short-lived token
// (client credentials grant). An older admin-made app's access token
// (shpat_…) works too.
// ============================================================

import {
  storeQty,
  toMoney,
  type ChannelAdapter,
  type ImportProduct,
  type MappedOrder,
  type StockResult,
} from './types'

export const SHOPIFY_API_VERSION = '2026-10'

export interface ShopifyCreds {
  shop: string // xxx.myshopify.com
  clientId?: string
  clientSecret?: string
  accessToken?: string
}

export class ShopifyError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message)
  }
}

type FetchLike = typeof fetch

/** "glamvilly", "https://glamvilly.myshopify.com/admin" → "glamvilly.myshopify.com". */
export function normalizeShop(input: string): string | null {
  const s = input.trim().toLowerCase().replace(/^https?:\/\//, '').split('/')[0]
  const host = s.includes('.') ? s : `${s}.myshopify.com`
  return /^[a-z0-9][a-z0-9-]*\.myshopify\.com$/.test(host) ? host : null
}

const tokenCache = new Map<string, { token: string; until: number }>()

async function timed(f: FetchLike, url: string, init: RequestInit): Promise<Response> {
  const ctrl = new AbortController()
  const t = setTimeout(() => ctrl.abort(), 30_000)
  try {
    return await f(url, { ...init, signal: ctrl.signal })
  } catch (err) {
    throw new ShopifyError(`Could not reach Shopify (${err instanceof Error ? err.message : 'network error'}).`, 0)
  } finally {
    clearTimeout(t)
  }
}

export async function shopifyToken(creds: ShopifyCreds, f: FetchLike = fetch): Promise<string> {
  if (creds.accessToken) return creds.accessToken
  const key = `${creds.shop}|${creds.clientId}`
  const hit = tokenCache.get(key)
  if (hit && hit.until > Date.now()) return hit.token
  const res = await timed(f, `https://${creds.shop}/admin/oauth/access_token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: new URLSearchParams({
      grant_type: 'client_credentials',
      client_id: creds.clientId ?? '',
      client_secret: creds.clientSecret ?? '',
    }).toString(),
  })
  const body = (await res.json().catch(() => null)) as { access_token?: string; expires_in?: number; error_description?: string } | null
  if (!res.ok || !body?.access_token) {
    if (res.status === 404) throw new ShopifyError('Shopify could not find this store. Check the store address (xxx.myshopify.com).', 404)
    throw new ShopifyError(
      `Shopify did not accept the Client ID and secret${body?.error_description ? `: ${body.error_description}` : ''}. The app must be made in the same Shopify organisation as the store and installed on it.`,
      res.status,
    )
  }
  const life = Math.max(60, Number(body.expires_in ?? 3600) - 120) * 1000
  tokenCache.set(key, { token: body.access_token, until: Date.now() + life })
  return body.access_token
}

export async function shopifyGql<T>(creds: ShopifyCreds, query: string, variables: Record<string, unknown> = {}, f: FetchLike = fetch): Promise<T> {
  const token = await shopifyToken(creds, f)
  const res = await timed(f, `https://${creds.shop}/admin/api/${SHOPIFY_API_VERSION}/graphql.json`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Shopify-Access-Token': token },
    body: JSON.stringify({ query, variables }),
  })
  const body = (await res.json().catch(() => null)) as { data?: T; errors?: { message?: string }[] | string } | null
  if (res.status === 401) {
    tokenCache.delete(`${creds.shop}|${creds.clientId}`)
    throw new ShopifyError('Shopify refused the access. Check the app is installed on this store.', 401)
  }
  if (res.status === 403) throw new ShopifyError('The Shopify app is missing a permission (read_products, read_inventory, write_inventory, read_orders).', 403)
  if (!res.ok) throw new ShopifyError(`Shopify error ${res.status}`, res.status)
  if (body?.errors) {
    const msg = typeof body.errors === 'string' ? body.errors : body.errors.map((e) => e.message).join('; ')
    throw new ShopifyError(/access denied|not approved/i.test(msg) ? `Shopify permission missing: ${msg}` : `Shopify: ${msg}`, 400)
  }
  return body?.data as T
}

// ---------------- Queries ----------------

const SHOP_Q = `query { shop { name currencyCode myshopifyDomain } locations(first: 20) { nodes { id name isActive fulfillsOnlineOrders } } }`

const PRODUCTS_Q = `query Products($after: String) {
  products(first: 50, after: $after) {
    pageInfo { hasNextPage endCursor }
    nodes {
      id title
      featuredMedia { preview { image { url } } }
      options { name }
      variants(first: 100) {
        nodes { id title sku price inventoryQuantity inventoryItem { id tracked } }
      }
    }
  }
}`

const ORDERS_FIELDS = `
  id name createdAt processedAt updatedAt cancelledAt
  displayFinancialStatus displayFulfillmentStatus currencyCode
  totalPriceSet { shopMoney { amount } }
  email phone
  shippingAddress { firstName lastName phone countryCodeV2 }
  billingAddress { firstName lastName phone countryCodeV2 }
  lineItems(first: 50) { nodes { title variantTitle sku quantity originalUnitPriceSet { shopMoney { amount } } product { id } variant { id } } }`

// Without buyer details, for stores whose app may not read customer data.
const ORDERS_FIELDS_NO_PII = `
  id name createdAt processedAt updatedAt cancelledAt
  displayFinancialStatus displayFulfillmentStatus currencyCode
  totalPriceSet { shopMoney { amount } }
  shippingAddress { countryCodeV2 }
  lineItems(first: 50) { nodes { title variantTitle sku quantity originalUnitPriceSet { shopMoney { amount } } product { id } variant { id } } }`

const ordersQuery = (fields: string) => `query Orders($q: String!, $after: String) {
  orders(first: 50, after: $after, query: $q, sortKey: UPDATED_AT) {
    pageInfo { hasNextPage endCursor }
    nodes { ${fields} }
  }
}`

const SET_STOCK_M = `mutation SetStock($input: InventorySetQuantitiesInput!, $key: String!) {
  inventorySetQuantities(input: $input) @idempotent(key: $key) {
    userErrors { code field message }
  }
}`

// ---------------- Shapes ----------------

interface SVariant {
  id: string
  title?: string
  sku?: string | null
  price?: string | null
  inventoryQuantity?: number | null
  inventoryItem?: { id: string; tracked?: boolean } | null
}
interface SProduct {
  id: string
  title: string
  featuredMedia?: { preview?: { image?: { url?: string } | null } | null } | null
  options?: { name: string }[]
  variants?: { nodes: SVariant[] }
}
export interface SOrder {
  id: string
  name?: string
  createdAt?: string
  processedAt?: string
  updatedAt?: string
  cancelledAt?: string | null
  displayFinancialStatus?: string | null
  displayFulfillmentStatus?: string | null
  currencyCode?: string
  totalPriceSet?: { shopMoney?: { amount?: string } }
  email?: string | null
  phone?: string | null
  shippingAddress?: { firstName?: string | null; lastName?: string | null; phone?: string | null; countryCodeV2?: string | null } | null
  billingAddress?: { firstName?: string | null; lastName?: string | null; phone?: string | null; countryCodeV2?: string | null } | null
  lineItems?: {
    nodes: {
      title: string
      variantTitle?: string | null
      sku?: string | null
      quantity: number
      originalUnitPriceSet?: { shopMoney?: { amount?: string } }
      product?: { id: string } | null
      variant?: { id: string } | null
    }[]
  }
}

// ---------------- Mapping ----------------

export function mapShopifyProducts(products: SProduct[]): ImportProduct[] {
  return products.map((p) => {
    const opts = (p.options ?? []).map((o) => o.name).filter((n) => n && n !== 'Title')
    const seen = new Set<string>()
    return {
      externalProductId: p.id,
      name: p.title.slice(0, 200) || 'Shopify product',
      imageUrl: p.featuredMedia?.preview?.image?.url ?? null,
      optionName: opts.length ? opts.join(' / ').slice(0, 60) : null,
      variants: (p.variants?.nodes ?? []).map((v) => {
        let name = (!v.title || v.title === 'Default Title' ? 'Default' : v.title).slice(0, 110)
        const base = name
        for (let n = 2; seen.has(name.toLowerCase()); n++) name = `${base} (${n})`
        seen.add(name.toLowerCase())
        const tracked = v.inventoryItem ? !!v.inventoryItem.tracked : null
        return {
          externalVariantId: v.id,
          name,
          sku: v.sku?.trim() || null,
          price: toMoney(v.price),
          inventoryItemId: v.inventoryItem?.id ?? null,
          revision: null,
          tracked,
          qty: tracked ? Number(v.inventoryQuantity ?? 0) : null,
        }
      }),
    }
  })
}

const FIN: Record<string, MappedOrder['payment_status']> = {
  PAID: 'PAID',
  PARTIALLY_REFUNDED: 'PAID',
  PARTIALLY_PAID: 'PARTIALLY_PAID',
  REFUNDED: 'REFUNDED',
  VOIDED: 'NOT_PAID',
  PENDING: 'NOT_PAID',
  AUTHORIZED: 'NOT_PAID',
  EXPIRED: 'NOT_PAID',
}
const FUL: Record<string, MappedOrder['fulfillment_status']> = {
  FULFILLED: 'FULFILLED',
  PARTIALLY_FULFILLED: 'PARTIALLY_FULFILLED',
}

export function mapShopifyOrder(o: SOrder): MappedOrder {
  const addr = o.shippingAddress ?? o.billingAddress
  const name = [addr?.firstName, addr?.lastName].map((s) => s?.trim()).filter(Boolean).join(' ')
  return {
    external_id: o.id,
    number: o.name ? o.name.replace(/^#/, '') : null,
    status: o.cancelledAt ? 'CANCELED' : 'APPROVED',
    payment_status: FIN[o.displayFinancialStatus ?? ''] ?? 'NOT_PAID',
    fulfillment_status: FUL[o.displayFulfillmentStatus ?? ''] ?? 'NOT_FULFILLED',
    currency: o.currencyCode ?? null,
    total: toMoney(o.totalPriceSet?.shopMoney?.amount),
    buyer_name: name || null,
    buyer_email: o.email ?? null,
    buyer_phone: o.phone ?? addr?.phone ?? null,
    country: addr?.countryCodeV2 ?? null,
    items: (o.lineItems?.nodes ?? []).map((li) => ({
      external_product_id: li.product?.id ?? null,
      external_variant_id: li.variant?.id ?? null,
      name: li.title,
      option: li.variantTitle && li.variantTitle !== 'Default Title' ? li.variantTitle : null,
      sku: li.sku ?? null,
      qty: Number(li.quantity ?? 0),
      price: toMoney(li.originalUnitPriceSet?.shopMoney?.amount),
    })),
    ordered_at: o.processedAt ?? o.createdAt ?? null,
    external_updated_at: o.updatedAt ?? null,
  }
}

// ---------------- Adapter ----------------

export function shopifyAdapter(creds: ShopifyCreds, settings: Record<string, unknown> = {}, f: FetchLike = fetch): ChannelAdapter {
  let locationId = typeof settings.location_id === 'string' ? settings.location_id : null
  let pii = settings.orders_without_buyer !== true
  return {
    kind: 'shopify',
    label: 'Shopify',
    async connect() {
      const r = await shopifyGql<{
        shop: { name: string; currencyCode: string; myshopifyDomain: string }
        locations: { nodes: { id: string; name: string; isActive: boolean; fulfillsOnlineOrders: boolean }[] }
      }>(creds, SHOP_Q, {}, f)
      const loc = r.locations.nodes.find((l) => l.isActive && l.fulfillsOnlineOrders) ?? r.locations.nodes.find((l) => l.isActive)
      locationId = loc?.id ?? null
      // Check order access now, falling back to orders without buyer details.
      try {
        await shopifyGql(creds, ordersQuery(ORDERS_FIELDS), { q: `updated_at:>'${new Date().toISOString()}'` }, f)
      } catch (err) {
        if (!(err instanceof ShopifyError) || !/permission|access/i.test(err.message)) throw err
        await shopifyGql(creds, ordersQuery(ORDERS_FIELDS_NO_PII), { q: `updated_at:>'${new Date().toISOString()}'` }, f)
        pii = false
      }
      return {
        externalId: r.shop.myshopifyDomain.toLowerCase(),
        name: r.shop.name,
        currency: r.shop.currencyCode,
        settings: { location_id: locationId, location_name: loc?.name ?? null, orders_without_buyer: !pii },
      }
    },
    canImportProducts: () => true,
    async listCatalog() {
      const all: SProduct[] = []
      let after: string | null = null
      for (let i = 0; i < 200; i++) {
        const r: { products: { pageInfo: { hasNextPage: boolean; endCursor: string | null }; nodes: SProduct[] } } = await shopifyGql(
          creds,
          PRODUCTS_Q,
          { after },
          f,
        )
        all.push(...r.products.nodes)
        if (!r.products.pageInfo.hasNextPage) break
        after = r.products.pageInfo.endCursor
      }
      return mapShopifyProducts(all)
    },
    async ordersPage(since, cursor) {
      const r = await shopifyGql<{ orders: { pageInfo: { hasNextPage: boolean; endCursor: string | null }; nodes: SOrder[] } }>(
        creds,
        ordersQuery(pii ? ORDERS_FIELDS : ORDERS_FIELDS_NO_PII),
        { q: `updated_at:>'${since}'`, after: cursor },
        f,
      )
      return {
        orders: r.orders.nodes.map(mapShopifyOrder),
        next: r.orders.pageInfo.hasNextPage ? r.orders.pageInfo.endCursor : null,
      }
    },
    canPushStock: () => !!locationId,
    async setStock(items) {
      const out: StockResult[] = []
      for (let i = 0; i < items.length; i += 100) {
        const part = items.slice(i, i + 100)
        const r = await shopifyGql<{ inventorySetQuantities: { userErrors: { code?: string; field?: string[]; message: string }[] } }>(
          creds,
          SET_STOCK_M,
          {
            key: crypto.randomUUID(),
            input: {
              name: 'available',
              reason: 'correction',
              referenceDocumentUri: 'sellora://stock-sync',
              quantities: part.map((p) => ({
                inventoryItemId: p.inventoryItemId,
                locationId,
                quantity: storeQty(p.quantity),
                changeFromQuantity: null,
              })),
            },
          },
          f,
        )
        const errs = r.inventorySetQuantities.userErrors
        // Errors name the quantity index in `field` (quantities, N, …).
        const bad = new Map<number, string>()
        for (const e of errs) {
          const idx = Number((e.field ?? []).find((x) => /^\d+$/.test(x)))
          bad.set(Number.isFinite(idx) ? idx : -1, e.code ?? e.message)
        }
        part.forEach((p, idx) => {
          const err = bad.get(idx) ?? bad.get(-1)
          out.push({ id: p.inventoryItemId, ok: !err, error: err })
        })
      }
      return out
    },
  }
}
