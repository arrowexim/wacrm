// ============================================================
// Wix store client (REST, API-key auth) + pure mapping helpers.
//
// Auth: the store owner creates an API key in their Wix account and
// pastes it with their site ID. Every call sends
//   Authorization: <api key>   wix-site-id: <site id>
// Catalog V3 is fully supported (products, stock both ways). Sites still
// on Catalog V1 get orders only; product import says so plainly.
// ============================================================

import {
  isSale,
  storeQty,
  toMoney,
  type ChannelAdapter,
  type ImportProduct,
  type MappedOrder,
  type StockResult,
  type ProductDetails,
  type AbandonedCart,
} from './types'

export { isSale }

const BASE = 'https://www.wixapis.com'

export interface WixCreds {
  apiKey: string
  siteId: string
}

export class WixError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message)
  }
}

type FetchLike = typeof fetch

export async function wixCall<T>(
  creds: WixCreds,
  method: 'GET' | 'POST' | 'PATCH',
  path: string,
  body?: unknown,
  fetchImpl: FetchLike = fetch,
): Promise<T> {
  const ctrl = new AbortController()
  const t = setTimeout(() => ctrl.abort(), 30_000)
  let res: Response
  try {
    res = await fetchImpl(`${BASE}${path}`, {
      method,
      signal: ctrl.signal,
      headers: {
        Authorization: creds.apiKey,
        'wix-site-id': creds.siteId,
        'Content-Type': 'application/json',
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch (err) {
    throw new WixError(`Could not reach Wix (${err instanceof Error ? err.message : 'network error'}).`, 0)
  } finally {
    clearTimeout(t)
  }
  const text = await res.text()
  let json: unknown = null
  try {
    json = text ? JSON.parse(text) : null
  } catch {
    /* not JSON */
  }
  if (!res.ok) {
    const detail = (json as { message?: string } | null)?.message ?? text.slice(0, 200)
    throw new WixError(explainWixError(res.status, detail), res.status)
  }
  return json as T
}

export function explainWixError(status: number, detail: string): string {
  if (status === 401) return 'Wix did not accept this API key. Check you copied the whole key.'
  if (status === 403)
    return 'The API key is missing a permission. Give it Wix Stores (products and inventory) and eCommerce (orders) permissions.'
  if (status === 404) return 'Wix could not find this site. Check the site ID.'
  if (status === 428) return 'This site has no Wix Stores app installed.'
  if (status === 429) return 'Wix is limiting requests right now; it will try again on the next sync.'
  return `Wix error ${status}: ${detail || 'unknown'}`
}

// ---------------- Wix response shapes (only the fields we read) ----------------

export interface WixV3Variant {
  id?: string
  variantId?: string
  sku?: string
  visible?: boolean
  optionChoices?: { optionChoiceNames?: { optionName?: string; choiceName?: string } }[]
  price?: { actualPrice?: { amount?: string } }
  media?: { image?: { url?: string } }
  productData?: { productId?: string; name?: string; visible?: boolean }
}

export interface WixInventoryItem {
  id: string
  revision?: string
  productId: string
  variantId: string
  trackQuantity?: boolean
  quantity?: number
  inStock?: boolean
}

export interface WixOrder {
  id: string
  number?: string
  status?: string
  paymentStatus?: string
  fulfillmentStatus?: string
  currency?: string
  createdDate?: string
  updatedDate?: string
  purchasedDate?: string
  priceSummary?: { total?: { amount?: string } }
  buyerInfo?: { email?: string }
  billingInfo?: { address?: { country?: string }; contactDetails?: { firstName?: string; lastName?: string; phone?: string } }
  recipientInfo?: { address?: { country?: string }; contactDetails?: { firstName?: string; lastName?: string; phone?: string } }
  lineItems?: {
    productName?: { original?: string }
    catalogReference?: { catalogItemId?: string; options?: { variantId?: string } }
    quantity?: number
    price?: { amount?: string }
    physicalProperties?: { sku?: string }
    descriptionLines?: { plainText?: { original?: string } }[]
  }[]
}

// ---------------- API calls ----------------

export async function getCatalogVersion(creds: WixCreds, f?: FetchLike): Promise<string> {
  const r = await wixCall<{ catalogVersion?: string }>(creds, 'GET', '/stores/v3/provision/version', undefined, f)
  return r?.catalogVersion ?? 'UNKNOWN'
}

const MAX_ROWS = 20_000

export async function listVariantsV3(creds: WixCreds, f?: FetchLike): Promise<WixV3Variant[]> {
  const out: WixV3Variant[] = []
  let body: unknown = { fields: [], query: { cursorPaging: { limit: 1000 } } }
  for (;;) {
    const page = await wixCall<{
      variants?: WixV3Variant[]
      pagingMetadata?: { hasNext?: boolean; cursors?: { next?: string } }
    }>(creds, 'POST', '/stores/v3/products/query-variants', body, f)
    out.push(...(page.variants ?? []))
    const next = page.pagingMetadata?.cursors?.next
    if (!page.pagingMetadata?.hasNext || !next || out.length >= MAX_ROWS) break
    body = { fields: [], query: { cursorPaging: { limit: 1000, cursor: next } } }
  }
  return out
}

interface WixV3Product {
  id?: string
  visible?: boolean
  url?: { url?: string }
  plainDescription?: string
  media?: { main?: { image?: { url?: string } } }
}

/** HTML from Wix descriptions → plain text with paragraph breaks. */
export function wixPlainText(html: string | null | undefined): string | null {
  if (!html) return null
  const t = html
    .replace(/<\/(p|div|h[1-6])>/gi, '\n\n')
    .replace(/<\/li>|<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n\n')
    .trim()
  return t ? t.slice(0, 5000) : null
}

/** Page link, description and main photo of every product. */
export async function listProductDetailsV3(creds: WixCreds, f?: FetchLike): Promise<Map<string, ProductDetails>> {
  const out = new Map<string, ProductDetails>()
  let body: unknown = { fields: ['URL', 'PLAIN_DESCRIPTION'], query: { cursorPaging: { limit: 100 } } }
  for (;;) {
    const page = await wixCall<{
      products?: WixV3Product[]
      pagingMetadata?: { hasNext?: boolean; cursors?: { next?: string } }
    }>(creds, 'POST', '/stores/v3/products/query', body, f)
    for (const p of page.products ?? []) {
      if (!p.id) continue
      out.set(p.id, {
        pageUrl: p.url?.url ?? null,
        description: wixPlainText(p.plainDescription),
        imageUrl: p.media?.main?.image?.url ?? null,
        visible: p.visible !== false,
      })
    }
    const next = page.pagingMetadata?.cursors?.next
    if (!page.pagingMetadata?.hasNext || !next || out.size >= MAX_ROWS) break
    body = { fields: ['URL', 'PLAIN_DESCRIPTION'], query: { cursorPaging: { limit: 100, cursor: next } } }
  }
  return out
}

interface WixCart {
  id?: string
  createdDate?: string
  status?: string
  buyerInfo?: { email?: string }
  contactDetails?: { firstName?: string; lastName?: string; phone?: string }
  currency?: string
  totalPrice?: { amount?: string }
  checkoutUrl?: string
  lineItems?: { quantity?: number; productName?: { original?: string }; price?: { amount?: string }; descriptionLines?: { plainText?: { original?: string } }[] }[]
}

export function mapWixCart(c: WixCart): AbandonedCart | null {
  if (!c.id) return null
  return {
    id: c.id,
    createdAt: c.createdDate ?? new Date().toISOString(),
    recovered: c.status === 'RECOVERED',
    firstName: c.contactDetails?.firstName?.trim() || null,
    lastName: c.contactDetails?.lastName?.trim() || null,
    email: c.buyerInfo?.email?.trim().toLowerCase() || null,
    phone: c.contactDetails?.phone?.trim() || null,
    currency: c.currency || 'USD',
    total: Number(c.totalPrice?.amount ?? 0),
    lines: (c.lineItems ?? []).map((l) => ({
      name: l.productName?.original ?? 'Item',
      option: l.descriptionLines?.map((d) => d.plainText?.original).filter(Boolean).join(', ') || null,
      qty: Number(l.quantity ?? 1),
      price: Number(l.price?.amount ?? 0),
    })),
    // Wix gives an http link that redirects to the buyer's checkout.
    checkoutUrl: c.checkoutUrl ? c.checkoutUrl.replace(/^http:\/\//, 'https://') : null,
  }
}

/** Abandoned (and recovered) checkouts updated since `since`. */
export async function listAbandonedCartsWix(creds: WixCreds, since: string, f?: FetchLike): Promise<AbandonedCart[]> {
  const out: AbandonedCart[] = []
  for (let offset = 0; offset < 1000; offset += 100) {
    const page = await wixCall<{ results?: WixCart[]; abandonedCheckouts?: WixCart[]; metadata?: { hasNext?: boolean } }>(
      creds,
      'POST',
      '/ecom/v1/abandoned-checkout/query',
      { query: { filter: { updatedDate: { $gte: since } }, sort: [{ fieldName: 'updatedDate', order: 'DESC' }], paging: { limit: 100, offset } } },
      f,
    )
    for (const c of page.results ?? page.abandonedCheckouts ?? []) {
      const m = mapWixCart(c)
      if (m) out.push(m)
    }
    if (!page.metadata?.hasNext) break
  }
  return out
}

export async function listInventoryV3(creds: WixCreds, f?: FetchLike): Promise<WixInventoryItem[]> {
  const out: WixInventoryItem[] = []
  let body: unknown = { query: { cursorPaging: { limit: 1000 } } }
  for (;;) {
    const page = await wixCall<{
      inventoryItems?: WixInventoryItem[]
      pagingMetadata?: { cursors?: { next?: string } }
    }>(creds, 'POST', '/stores/v3/inventory-items/query', body, f)
    out.push(...(page.inventoryItems ?? []))
    // Inventory paging has no hasNext: continue while a next cursor is given.
    const next = page.pagingMetadata?.cursors?.next
    if (!next || !(page.inventoryItems ?? []).length || out.length >= MAX_ROWS) break
    body = { query: { cursorPaging: { limit: 1000, cursor: next } } }
  }
  return out
}

/** One page of orders updated after `since`, oldest first. */
export async function searchOrdersPage(
  creds: WixCreds,
  since: string,
  cursor: string | null,
  f?: FetchLike,
): Promise<{ orders: WixOrder[]; next: string | null }> {
  const body = cursor
    ? { search: { cursorPaging: { limit: 100, cursor } } }
    : {
        search: {
          filter: { updatedDate: { $gt: since } },
          sort: [{ fieldName: 'updatedDate', order: 'ASC' }],
          cursorPaging: { limit: 100 },
        },
      }
  const r = await wixCall<{ orders?: WixOrder[]; metadata?: { hasNext?: boolean; cursors?: { next?: string } } }>(
    creds,
    'POST',
    '/ecom/v1/orders/search',
    body,
    f,
  )
  const next = r.metadata?.hasNext ? (r.metadata.cursors?.next ?? null) : null
  return { orders: r.orders ?? [], next }
}

export interface StockUpdate {
  id: string
  revision?: string
  quantity: number
}

/** Set quantities (max 1000 per call). Starts tracking on untracked items. */
export async function bulkSetStock(creds: WixCreds, items: StockUpdate[], f?: FetchLike): Promise<StockResult[]> {
  const r = await wixCall<{
    results?: {
      item?: { id?: string; revision?: string }
      itemMetadata?: { id?: string; success?: boolean; error?: { code?: string; description?: string } }
    }[]
  }>(
    creds,
    'POST',
    '/stores/v3/bulk/inventory-items/update',
    {
      inventoryItems: items.map((i) => ({
        inventoryItem: { id: i.id, ...(i.revision ? { revision: i.revision } : {}), quantity: i.quantity },
      })),
      reason: 'MANUAL',
      returnEntity: true,
    },
    f,
  )
  return (r.results ?? []).map((x, idx) => ({
    id: x.item?.id ?? x.itemMetadata?.id ?? items[idx]?.id ?? '',
    ok: x.itemMetadata?.success !== false,
    revision: x.item?.revision,
    error: x.itemMetadata?.error?.code,
  }))
}

// ---------------- Pure mapping ----------------

export function variantLabel(v: WixV3Variant): string {
  const parts = (v.optionChoices ?? [])
    .map((c) => c.optionChoiceNames?.choiceName?.trim())
    .filter((s): s is string => !!s)
  return (parts.join(' / ') || 'Default').slice(0, 120)
}

function optionLabel(v: WixV3Variant): string | null {
  const parts = (v.optionChoices ?? [])
    .map((c) => c.optionChoiceNames?.optionName?.trim())
    .filter((s): s is string => !!s)
  return parts.length ? parts.join(' / ').slice(0, 60) : null
}


/** Group V3 variants by product and join their inventory items. */
export function groupV3(variants: WixV3Variant[], inventory: WixInventoryItem[]): ImportProduct[] {
  const inv = new Map<string, WixInventoryItem>()
  for (const i of inventory) {
    // Several locations → keep the first item per variant (the default location).
    const k = `${i.productId}|${i.variantId}`
    if (!inv.has(k)) inv.set(k, i)
  }
  const byProduct = new Map<string, ImportProduct>()
  for (const v of variants) {
    const pid = v.productData?.productId
    const vid = v.variantId ?? v.id
    if (!pid || !vid) continue
    let p = byProduct.get(pid)
    if (!p) {
      p = {
        externalProductId: pid,
        name: (v.productData?.name ?? 'Wix product').trim().slice(0, 200) || 'Wix product',
        imageUrl: v.media?.image?.url ?? null,
        optionName: optionLabel(v),
        variants: [],
      }
      byProduct.set(pid, p)
    }
    const item = inv.get(`${pid}|${vid}`)
    // Variant names must be unique within a product.
    let name = variantLabel(v)
    const taken = new Set(p.variants.map((x) => x.name.toLowerCase()))
    for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${variantLabel(v).slice(0, 110)} (${n})`
    p.variants.push({
      externalVariantId: vid,
      name,
      sku: v.sku?.trim() || null,
      price: toMoney(v.price?.actualPrice?.amount),
      inventoryItemId: item?.id ?? null,
      revision: item?.revision ?? null,
      tracked: item ? !!item.trackQuantity : null,
      qty: item?.trackQuantity ? Number(item.quantity ?? 0) : null,
    })
  }
  return [...byProduct.values()]
}

export function mapOrder(o: WixOrder): MappedOrder {
  const contact = o.billingInfo?.contactDetails ?? o.recipientInfo?.contactDetails
  const name = [contact?.firstName, contact?.lastName].map((s) => s?.trim()).filter(Boolean).join(' ')
  return {
    external_id: o.id,
    number: o.number ?? null,
    status: o.status ?? null,
    payment_status: o.paymentStatus ?? null,
    fulfillment_status: o.fulfillmentStatus ?? null,
    currency: o.currency ?? null,
    total: toMoney(o.priceSummary?.total?.amount),
    buyer_name: name || null,
    buyer_email: o.buyerInfo?.email ?? null,
    buyer_phone: contact?.phone ?? null,
    country: o.recipientInfo?.address?.country ?? o.billingInfo?.address?.country ?? null,
    items: (o.lineItems ?? []).map((li) => ({
      external_product_id: li.catalogReference?.catalogItemId ?? null,
      external_variant_id: li.catalogReference?.options?.variantId ?? null,
      name: li.productName?.original ?? 'Item',
      option:
        (li.descriptionLines ?? [])
          .map((d) => d.plainText?.original)
          .filter(Boolean)
          .join(', ') || null,
      sku: li.physicalProperties?.sku ?? null,
      qty: Number(li.quantity ?? 0),
      price: toMoney(li.price?.amount),
    })),
    ordered_at: o.purchasedDate ?? o.createdDate ?? null,
    external_updated_at: o.updatedDate ?? null,
  }
}

export const wixQty = storeQty

// ---------------- Adapter ----------------

export function wixAdapter(creds: WixCreds, catalogVersion: string | null): ChannelAdapter {
  let version = catalogVersion
  const v3 = () => version === 'V3_CATALOG'
  return {
    kind: 'wix',
    label: 'Wix',
    async connect() {
      version = await getCatalogVersion(creds)
      await searchOrdersPage(creds, new Date().toISOString(), null)
      return {
        externalId: creds.siteId.toLowerCase(),
        catalogVersion: version,
        productsUnsupported: v3() ? null : 'This store uses the older Wix catalog. Orders sync now; product import for it is coming next.',
      }
    },
    canImportProducts: v3,
    async listCatalog() {
      const [variants, inventory] = await Promise.all([listVariantsV3(creds), listInventoryV3(creds)])
      return groupV3(variants, inventory)
    },
    async abandonedCarts(since: string) {
      return listAbandonedCartsWix(creds, since)
    },
    async productDetails() {
      return v3() ? listProductDetailsV3(creds) : new Map()
    },
    async ordersPage(since, cursor) {
      const r = await searchOrdersPage(creds, since, cursor)
      return { orders: r.orders.map(mapOrder), next: r.next }
    },
    canPushStock: v3,
    async freshRevisions() {
      return new Map((await listInventoryV3(creds)).map((i) => [i.id, i.revision ?? null]))
    },
    setStock(items) {
      return bulkSetStock(
        creds,
        items.map((i) => ({ id: i.inventoryItemId, revision: i.revision ?? undefined, quantity: i.quantity })),
      )
    },
  }
}

/** A Wix site contact (Contacts v4), reduced to what the CRM keeps. */
export interface WixContactRow {
  id: string
  name: string | null
  email: string | null
  /** International number with +, or the raw number when Wix had no E.164 form. */
  phone: string | null
  company: string | null
  /** ISO country Wix gave for the phone (or the contact's address); null if none. */
  country?: string | null
  /** The phone exactly as Wix stored it, before any country code was added. */
  phoneRaw?: string | null
}

interface WixV4Contact {
  id: string
  primaryInfo?: { email?: string; phone?: string }
  info?: {
    name?: { first?: string; last?: string }
    company?: string
    emails?: { items?: { email?: string; primary?: boolean }[] }
    phones?: { items?: { phone?: string; e164Phone?: string; countryCode?: string; primary?: boolean }[] }
    addresses?: { items?: { address?: { country?: string }; primary?: boolean }[] }
  }
}

export function mapWixContact(c: WixV4Contact): WixContactRow {
  const phones = c.info?.phones?.items ?? []
  const ph = phones.find((p) => p.primary) ?? phones[0]
  const emails = c.info?.emails?.items ?? []
  const email = (emails.find((e) => e.primary) ?? emails[0])?.email ?? c.primaryInfo?.email ?? null
  const name = [c.info?.name?.first, c.info?.name?.last].map((x) => x?.trim()).filter(Boolean).join(' ') || null
  const addrs = c.info?.addresses?.items ?? []
  const addrCountry = (addrs.find((a) => a.primary) ?? addrs[0])?.address?.country?.trim() || null
  const raw = ph?.phone?.trim() || c.primaryInfo?.phone?.trim() || null
  const country = ph?.countryCode?.trim() || addrCountry
  const row: WixContactRow = {
    id: c.id,
    name,
    email: email ? email.trim().toLowerCase() : null,
    phone: ph?.e164Phone?.trim() || raw,
    company: c.info?.company?.trim() || null,
  }
  if (country) row.country = country.toUpperCase()
  if (!ph?.e164Phone && raw) row.phoneRaw = raw
  return row
}

/** One page (up to 1000) of the site's contacts, oldest first. */
export async function listContactsPageWix(
  creds: WixCreds,
  offset: number,
  limit = 1000,
  f?: FetchLike,
): Promise<{ contacts: WixContactRow[]; total: number; hasNext: boolean }> {
  const q = `/contacts/v4/contacts?fieldsets=FULL&paging.limit=${limit}&paging.offset=${offset}&sort.fieldName=createdDate&sort.order=ASC`
  const r = await wixCall<{ contacts?: WixV4Contact[]; pagingMetadata?: { total?: number; count?: number; hasNext?: boolean } }>(creds, 'GET', q, undefined, f)
  const contacts = (r.contacts ?? []).map(mapWixContact)
  const total = r.pagingMetadata?.total ?? offset + contacts.length
  return { contacts, total, hasNext: r.pagingMetadata?.hasNext ?? offset + contacts.length < total }
}
