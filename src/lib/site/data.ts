// Everything the storefront shows, loaded for one account. Used by the
// public pages and by the editor's live preview, so both render the same.

import type { SupabaseClient } from '@supabase/supabase-js'
import { isMarketplaceProduct } from '@/lib/whatsapp/shop'
import { mergeBotPhotos, PRICE_PHOTO_KEY, type BotPhotoRow } from '@/lib/share'
import { PRICE_LIST, SAMPLE_KIT } from '@/lib/sales/pricing'
import { MARKETPLACE_CATEGORIES, pricedOptions } from '@/lib/sales/catalog'
import { cleanDoc, collectionHandle, type SiteDoc } from './doc'
import { cleanContent, liveContent, publicContent, type StoreContent } from './content'
import { rateSet, storeRates, usdPrice, translateContent, translateDoc, translator, UI_STRINGS } from './markets'
import { soldOutIds, unitsLeft } from '@/lib/inventory/managed'
import { usesHairCatalog } from '@/lib/account/hair-catalog'

export interface PriceRow {
  code: string
  label: string
  prices: Record<number, number>
  photo?: string | null
}
export interface StoreProduct {
  id: string
  name: string
  image: string | null
  category: string | null
  handle: string | null
  description: string
  /** soldOut: stock is tracked and none is left (shown, but can't be ordered). left: how many can be ordered. */
  options: { id: string; name: string; price: number; soldOut?: boolean; left?: number }[]
}
export interface BuyerInfo {
  /** Time to make or pack an order before it ships, e.g. "48-72 working hours". */
  processing: string
  /** The store's shipping rates, cheapest first (the first zone that covers every country, else the first zone). */
  rates: { name: string; from: number; perKg: number; freeOver: number | null; days: string; free: boolean }[]
  /** Payment fee added at checkout (%). */
  feePct: number
  feeLabel: string
  /** Brands buyers can pay with: card brands, PayPal, Apple Pay, UPI… */
  pay: string[]
  /** Bulk discount tiers, when the store turned them on. */
  bulk: { min: number; pct: number }[]
}

export interface StoreData {
  title: string
  whatsapp: string | null
  doc: SiteDoc
  priceRows: PriceRow[]
  sampleKit: { label: string; price: number }
  products: StoreProduct[]
  collections: { handle: string; name: string }[]
  gallery: { key: string; image: string; caption: string; url: string }[]
  /** Pages, blog posts, menus, preferences and app embeds (no password hash). */
  content: StoreContent
  /** The store has a password and this visitor hasn't entered it. */
  locked?: boolean
  /** Set when showing a draft theme from the library. */
  previewTheme?: string | null
  /** Link prefix for store pages: "/c/<token>", or "" on a custom domain. */
  base?: string
  /** The store link's token (for checkout). */
  token?: string
  /** Buyers can pay for the basket on the store (PayPal connected and turned on). */
  checkout?: boolean
  /** What buyers should know before checkout: dispatch time, shipping, ways to pay, bulk pricing. */
  buyer?: BuyerInfo
  /** Buyer's language ("en" when not translated). */
  lang?: string
  /** Translations of the storefront's fixed words for this language. */
  ui?: Record<string, string> | null
}

interface ProductRow {
  id: string
  name: string
  category: string | null
  description: string | null
  image_url: string | null
  price: number | null
  price_currency: string | null
  product_variants: { id: string; name: string; price: number | null; position: number | null; qty?: number | null }[]
}

/**
 * Every active product the store shows, in pages (a store can hold
 * thousands). Marketplace copies (Walmart, Amazon…) are left out: they
 * duplicate the shop's own products.
 */
async function storeProducts(db: SupabaseClient, accountId: string): Promise<{ data: ProductRow[] }> {
  const out: ProductRow[] = []
  for (let from = 0; from < 5000; from += 1000) {
    const { data, error } = await db
      .from('products')
      .select('id, name, category, description, image_url, price, price_currency, external_key, product_variants(id, name, price, position, qty)')
      .eq('account_id', accountId)
      .eq('active', true)
      .order('name')
      .range(from, from + 999)
    if (error || !data) break
    out.push(...(data as (ProductRow & { external_key: string | null })[]).filter((p) => !isMarketplaceProduct(p)))
    if (data.length < 1000) break
  }
  return { data: out }
}

export async function loadStore(
  db: SupabaseClient,
  link: { account_id: string; title: string | null; whatsapp: string | null; site?: unknown; store_content?: unknown },
  opts: { drafts?: boolean; lang?: string | null } = {},
): Promise<StoreData> {
  const [{ data: account }, { data: own }, { data: prods }, hair] = await Promise.all([
    db.from('accounts').select('name').eq('id', link.account_id).maybeSingle(),
    db.from('bot_photos').select('key, image_url, caption, page_url').eq('account_id', link.account_id),
    storeProducts(db, link.account_id),
    // ARROW EXIM's built-in hair price list, sample kit and photos are for its own store only.
    usesHairCatalog(db, link.account_id),
  ])
  const photos = mergeBotPhotos(own as BotPhotoRow[] | null, hair)
  const title = link.title || account?.name || 'Store'

  const priceRows: PriceRow[] = (hair ? Object.entries(PRICE_LIST) : []).map(([code, p]) => ({
    code,
    label: p.label,
    prices: p.prices as Record<number, number>,
    photo: photos[PRICE_PHOTO_KEY[code]]?.image ?? null,
  }))

  const rates = storeRates(link.store_content)
  // If stock can't be read the store still opens; the checkout checks again.
  const soldOut = await soldOutIds(db, link.account_id).catch((e) => {
    console.error('[store] stock check failed:', e)
    return new Set<string>()
  })
  const stockOf = (qty: unknown) => {
    const left = unitsLeft(qty)
    return left === null ? {} : left > 0 ? { left } : { soldOut: true }
  }
  const products: StoreProduct[] = ((prods ?? []) as ProductRow[])
    .filter((p) => !MARKETPLACE_CATEGORIES.includes(p.category ?? ''))
    .map((p) => {
      const variants = [...(p.product_variants ?? [])].sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
      // Stores show US dollars: other currencies are converted with the store's own rates.
      let options = pricedOptions(variants, p.price).flatMap((v) => {
        const price = usdPrice(v.price, p.price_currency, rates)
        return price === null ? [] : [{ id: v.id, name: !v.name || v.name === 'Default' ? 'Standard' : v.name, price, ...(soldOut.has(v.id) ? { soldOut: true } : stockOf(v.qty)) }]
      })
      // Lengths and sizes ("10 inch", "16\"") read best in number order.
      const num = (x: string) => Number(/^\s*(\d+(?:\.\d+)?)/.exec(x)?.[1] ?? NaN)
      if (options.length > 1 && options.every((o) => Number.isFinite(num(o.name)))) options = [...options].sort((a, b) => num(a.name) - num(b.name))
      return {
        id: p.id,
        name: p.name,
        image: p.image_url,
        category: p.category,
        handle: p.category ? collectionHandle(p.category) : null,
        description: (p.description ?? '').slice(0, 4000),
        options,
      }
    })
    .filter((p) => p.options.length > 0)

  const collections = Array.from(new Map(products.filter((p) => p.handle && p.category).map((p) => [p.handle!, p.category!])).entries())
    .map(([handle, name]) => ({ handle, name }))
    .sort((a, b) => a.name.localeCompare(b.name))

  const shown = new Set(Object.values(PRICE_PHOTO_KEY))
  const gallery = Object.entries(photos)
    .filter(([k]) => !shown.has(k))
    .map(([key, ph]) => ({ key, image: ph.image, caption: ph.caption, url: ph.url }))

  let doc = cleanDoc(link.site, { title, hair })
  let content: StoreContent = (() => {
    const c = publicContent(cleanContent(link.store_content, ((link.store_content ?? {}) as { prefs?: { password_hash?: string } }).prefs?.password_hash ?? ''))
    return opts.drafts ? c : liveContent(c)
  })()
  // Another language: translate what buyers read; keep only the fixed words' map for the page.
  const lang = opts.lang && content.markets.languages.includes(opts.lang) ? opts.lang : 'en'
  let ui: Record<string, string> | null = null
  let shownProducts = products
  let shownCollections = collections
  if (lang !== 'en') {
    const map = content.markets.translations[lang] ?? {}
    const tr = translator(map)
    doc = translateDoc(doc, tr)
    content = translateContent(content, tr)
    shownProducts = products.map((p) => ({ ...p, name: tr(p.name), description: tr(p.description) }))
    shownCollections = collections.map((c) => ({ ...c, name: tr(c.name) }))
    const keys = new Set<string>([...UI_STRINGS, ...priceRows.map((r) => r.label), SAMPLE_KIT.label])
    ui = Object.fromEntries(Object.entries(map).filter(([k]) => keys.has(k)))
  }
  // A currency without a real rate would show (and charge) the wrong amount: leave it out.
  content = { ...content, markets: { ...content.markets, currencies: content.markets.currencies.filter((c) => rateSet(c.rate)), translations: {} } }

  return {
    title,
    whatsapp: link.whatsapp,
    doc,
    content,
    priceRows,
    sampleKit: hair ? { label: SAMPLE_KIT.label, price: SAMPLE_KIT.price } : { label: '', price: 0 },
    products: shownProducts,
    collections: shownCollections,
    gallery,
    lang,
    ui,
  }
}

/** A readable product address: the name as words, then the first 8 characters of its id (so it stays unique). */
export function productSlug(p: { id: string; name: string }): string {
  const words = p.name.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 70).replace(/-+$/, '')
  const short = p.id.replace(/-/g, '').slice(0, 8)
  return words ? `${words}-${short}` : p.id
}

/** Finds a product by its readable address or by its plain id (old links keep working). */
export function findProduct<T extends { id: string; name: string }>(products: T[], key: string): T | undefined {
  const k = decodeURIComponent(key).toLowerCase()
  const byId = products.find((p) => p.id === k)
  if (byId) return byId
  const m = k.match(/-([0-9a-f]{8})$/)
  if (!m) return undefined
  const same = products.filter((p) => p.id.replace(/-/g, '').startsWith(m[1]))
  return same.find((p) => productSlug(p) === k) ?? same[0]
}
