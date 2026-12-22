// ============================================================
// The CRM product catalog as a price source for the sales bot.
//
// The bot's fixed price list (pricing.ts) covers plain bundles. Wigs,
// closures, frontals, double drawn, bundle deals and the rest live in
// the CRM's Products (imported from the website). This module:
//   - finds the catalog products a chat is about and shows them to the
//     model with their option ids and prices, and
//   - re-prices an ORDER's catalog items from the database, so the
//     invoice always carries the catalog price, never one the model typed.
// ============================================================

import type { SupabaseClient } from '@supabase/supabase-js'
import { soldOutIds, unitsLeft } from '@/lib/inventory/managed'
import { usdPrice, type StoreRate } from '@/lib/site/markets'
import { CATALOG_CODE, type OrderInput } from './pricing'

/** Marketplace copies carry marked-up prices; the website list is the base. */
export const MARKETPLACE_CATEGORIES = ['Walmart store', 'Amazon store', 'eBay store', 'Etsy store']

/** Words that say what kind of product the buyer means. */
const TYPE_WORDS = [
  'closure', 'frontal', 'wig', 'double', 'drawn', 'super', 'ponytail', 'clip',
  'tape', 'topper', 'bulk', 'honey', 'blonde', '613', 'grey', 'gray', 'kinky', 'body', 'deep', 'deal', 'bundle',
]
const DETAIL_WORDS = ['straight', 'wavy', 'curly', 'wave', 'lace', 'swiss', '2x6', '4x4', '5x5', '13x4', '13x6', 'natural', 'raw', 'transparent']

interface ProductRow {
  id: string
  name: string
  category: string | null
  price: number | null
  product_variants: { id: string; name: string; price: number | null }[]
}

/** Singular form, so "closures" matches "closure" and "wigs" matches "wig". */
const stem = (w: string) => (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w)

function words(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9x\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 3 || /^\d/.test(w))
      .map(stem),
  )
}

/** Score a product name against the chat: type words count double. */
export function scoreProduct(name: string, chat: Set<string>): number {
  const n = words(name)
  let typeHits = 0
  let score = 0
  for (const w of n) {
    if (!chat.has(w)) continue
    if (TYPE_WORDS.includes(w)) {
      typeHits++
      score += 2
    } else if (DETAIL_WORDS.includes(w)) score += 1
  }
  return typeHits > 0 ? score : 0
}

async function loadCatalog(db: SupabaseClient, accountId: string): Promise<ProductRow[]> {
  const { data, error } = await db
    .from('products')
    .select('id, name, category, price, price_currency, product_variants(id, name, price)')
    .eq('account_id', accountId)
    .eq('active', true)
    .limit(1000)
  if (error || !data) return []
  // Quotes and invoices are in US dollars, so only dollar prices are offered.
  return (data as (ProductRow & { price_currency: string | null })[]).filter((p) => (p.price_currency || 'USD').toUpperCase() === 'USD' && !MARKETPLACE_CATEGORIES.includes(p.category ?? ''))
}

/**
 * The catalog products this chat is about, as prompt text with option ids
 * and prices. Null when nothing matches (plain bundle chats).
 */
export async function catalogForChat(
  db: SupabaseClient,
  accountId: string,
  chatText: string,
  maxProducts = 4,
  maxOptions = 24,
): Promise<string | null> {
  const chat = words(chatText)
  if (![...chat].some((w) => TYPE_WORDS.includes(w))) return null
  const products = await loadCatalog(db, accountId)
  const ranked = products
    .map((p) => ({ p, s: scoreProduct(p.name, chat) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s)
    .slice(0, maxProducts)
  if (!ranked.length) return null
  return ranked
    .map(({ p }) => {
      const opts = pricedOptions(p.product_variants, p.price)
        .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
        .slice(0, maxOptions)
        .map((v) => `  ${v.id} | ${v.name} | $${v.price}`)
      return `${p.name}\n${opts.join('\n')}`
    })
    .join('\n\n')
}

/**
 * The options of a product that can be sold, each with its price. Options
 * without a price take the product's price (that is how Add product saves
 * them). Once any option has its own price, those without one are not sold.
 * The store and the checkout both use this, so what is shown can be bought.
 */
export function pricedOptions<T extends { price: number | null }>(options: T[], productPrice: number | null): (Omit<T, 'price'> & { price: number })[] {
  const own = options.filter((v) => Number(v.price) > 0)
  if (own.length) return own.map((v) => ({ ...v, price: Number(v.price) }))
  return Number(productPrice) > 0 ? options.map((v) => ({ ...v, price: Number(productPrice) })) : []
}

/** A tracked option with none left, or fewer than the buyer wants. */
export class SoldOutError extends Error {
  constructor(label: string, left = 0) {
    super(left > 0 ? `Only ${left} left of ${label}. Please order ${left === 1 ? '1' : `${left} or fewer`}.` : `${label} is sold out. Please remove it from your basket.`)
  }
}

/** Shipping weight in 100 g units for a catalog item. */
export function catalogUnits(productName: string, optionName: string): number {
  const n = productName.toLowerCase()
  if (/\bwigs?\b/.test(n)) return 3
  // Bundle deals: "16+18+20 CL-18" → 3 bundles (+1 for the closure).
  const bundles = optionName.split('+').length
  if (bundles > 1) return bundles + (/closure|cl-/i.test(n + ' ' + optionName) ? 1 : 0)
  if (/closure|frontal|topper/.test(n)) return 1
  return 1
}

/**
 * Price every catalog item of an order from the CRM. Throws when an
 * option is unknown, belongs to another account, is hidden or has no
 * price, so the bot can never invoice a made-up item. Prices in another
 * currency are converted to US dollars with the store's own rates; without
 * a rate the item is not for sale. With `stock`, tracked options with none
 * left, or fewer than ordered, are refused too (the store checkout; the owner's bot still quotes them).
 */
export async function resolveCatalogItems(db: SupabaseClient, accountId: string, order: OrderInput, rates: StoreRate[] = [], opts: { stock?: boolean } = {}): Promise<OrderInput> {
  const items = await Promise.all(
    order.items.map(async (it) => {
      if (it.product !== CATALOG_CODE) return it
      const id = String(it.variant_id ?? '')
      if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Error('Catalog item without a valid variant_id')
      const { data } = await db
        .from('product_variants')
        .select('id, name, price, qty, products!inner(name, price, active, category, account_id, price_currency, product_variants(id, price))')
        .eq('id', id)
        .eq('account_id', accountId)
        .maybeSingle()
      const row = data as unknown as { name: string; qty?: number | null; products: { name: string; price: number | null; active: boolean; category: string | null; price_currency: string | null; product_variants: { id: string; price: number | null }[] } } | null
      const own = row?.products ? pricedOptions(row.products.product_variants ?? [], row.products.price).find((v) => v.id === id) : undefined
      const unitPrice = own ? usdPrice(own.price, row?.products?.price_currency, rates) : null
      if (!row || !row.products?.active || unitPrice === null) throw new Error(`Catalog option ${id} not found or not for sale`)
      if (MARKETPLACE_CATEGORIES.includes(row.products.category ?? '')) throw new Error('Marketplace listing cannot be invoiced directly')
      if (opts.stock) {
        const label = row.name === 'Default' ? row.products.name : `${row.products.name} (${row.name})`
        const left = unitsLeft(row.qty)
        if (left === null ? (await soldOutIds(db, accountId, [id])).has(id) : Number(it.qty) > left) throw new SoldOutError(label, left ?? 0)
      }
      return {
        product: CATALOG_CODE,
        variant_id: id,
        qty: it.qty,
        catalog: {
          label: (row.name === 'Default' ? row.products.name : `${row.products.name} - ${row.name}`).slice(0, 190),
          unitPrice,
          units: catalogUnits(row.products.name, row.name),
        },
      }
    }),
  )
  return { ...order, items }
}
