// ============================================================
// ARROW EXIM price list + order quote.
//
// The bot never does money maths itself: it emits a structured order
// ([[ORDER {...}]]) and this module prices it from the fixed list, so a
// payment link always carries the real price, discount, shipping and the
// payment fee. Prices in USD per piece (100 g).
// ============================================================

export const LENGTHS = [10, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30] as const

const row = (...p: number[]): Record<number, number> =>
  Object.fromEntries(LENGTHS.map((l, i) => [l, p[i]]))

/** Per-piece list price by product code and length (inches). */
export const PRICE_LIST: Record<string, { label: string; prices: Record<number, number> }> = {
  straight_1b: { label: 'Raw Indian straight bundle, natural 1B', prices: row(37, 40, 45, 65, 80, 83, 90, 100, 115, 120, 130) },
  wavy_1b: { label: 'Raw Indian wavy bundle, natural 1B', prices: row(42, 46, 50, 65, 85, 88, 93, 103, 120, 125, 135) },
  curly_1b: { label: 'Raw Indian curly / deep wave bundle, natural 1B', prices: row(45, 49, 54, 73, 90, 93, 98, 105, 125, 130, 140) },
  grey_wavy: { label: 'Natural grey wavy bundle (50/50)', prices: row(38, 41, 45, 52, 63, 67, 72, 86, 105, 108, 108) },
  grey_curly: { label: 'Natural grey curly bundle (50/50)', prices: row(41, 44, 49, 66, 77, 79, 85, 89, 109, 112, 112) },
  straight_613: { label: '613 blonde straight bundle', prices: row(48, 52, 59, 72, 87, 92, 100, 109, 135, 139, 143) },
  wavy_613: { label: '613 blonde wavy bundle', prices: row(55, 60, 65, 75, 91, 96, 104, 112, 139, 143, 150) },
  curly_613: { label: '613 blonde curly bundle', prices: row(59, 64, 70, 82, 98, 101, 109, 116, 144, 148, 152) },
  tip_1b: { label: 'Tip extensions (I-tip / K-tip / nano ring), 1B straight or wavy', prices: row(60, 65, 70, 80, 85, 95, 100, 105, 110, 115, 120) },
}

/** Reseller Sample Kit: three 16" 100 g 1B bundles (straight, wavy, curly). */
export const SAMPLE_KIT = { code: 'sample_kit', label: 'Reseller Sample Kit (3 x 16" bundles: straight, wavy, curly)', price: 199, pieces: 3 }

export const PAYMENT_FEE_PCT = 7

export type ShippingMethod = 'standard' | 'express'

export interface OrderItemInput {
  product: string
  length?: number
  qty: number
  /** product === 'catalog': the CRM product option to sell. */
  variant_id?: string
  /** Filled in by the server from the CRM catalog (never by the bot). */
  catalog?: CatalogLine
}

/** A catalog item priced from the CRM's own product list. */
export interface CatalogLine {
  label: string
  unitPrice: number
  /** Shipping weight in "bundle units" (1 = 100 g). */
  units: number
}

export const CATALOG_CODE = 'catalog'

export interface OrderInput {
  items: OrderItemInput[]
  shipping: ShippingMethod
  /** Buyer's email: PayPal also emails them the invoice. */
  email?: string | null
}

const EMAIL_RE = /^[^\s@<>()"',;]+@[^\s@<>()"',;]+\.[a-z]{2,}$/i

/** A usable email, or null. */
export function cleanEmail(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const e = raw.trim().toLowerCase()
  return e.length <= 254 && EMAIL_RE.test(e) ? e : null
}

export interface QuoteLine {
  description: string
  qty: number
  unitPrice: number
  lineTotal: number
}

export interface Quote {
  lines: QuoteLine[]
  pieces: number
  subtotal: number
  discountPct: number
  discount: number
  shippingMethod: ShippingMethod
  weightKg: number
  shipping: number
  feePct: number
  fee: number
  total: number
}

export class QuoteError extends Error {}

const round2 = (n: number) => Math.round(n * 100) / 100

/** Discount per unit at the given %, rounded to the cent. */
export function unitDiscount(unitPrice: number, pct: number): number {
  return round2((unitPrice * pct) / 100)
}

/** Volume discount on total pieces (any mix). */
export function volumeDiscountPct(pieces: number): number {
  if (pieces >= 100) return 15
  if (pieces >= 50) return 10
  if (pieces >= 25) return 6
  if (pieces >= 10) return 3
  return 0
}

/** Shipping notice shown to buyers (matches arrowexim.com). */
export const SHIPPING_TERMS = 'Made in 3-4 working days, then 5-7 days delivery by DHL / FedEx (customs delays not included).'

/**
 * Flat USD 59 Express (DHL / FedEx) on every order, as on arrowexim.com.
 * The old $29 Standard option was retired in Dec 2026: "standard" is still
 * accepted from older order tags but is priced and shipped as Express.
 * 10 bundles ≈ 1 kg (weight is shown for reference only).
 */
export function shippingCost(_method: ShippingMethod, pieces: number): { kg: number; cost: number } {
  const kg = Math.max(1, Math.ceil(pieces / 10))
  return { kg, cost: 59 }
}

/** Price an order from the fixed list. Throws QuoteError on anything unknown. */
export function quoteOrder(order: OrderInput): Quote {
  if (!order || !Array.isArray(order.items) || order.items.length === 0) {
    throw new QuoteError('Order has no items')
  }
  if (order.shipping !== 'standard' && order.shipping !== 'express') {
    throw new QuoteError('Shipping must be standard or express')
  }
  const lines: QuoteLine[] = []
  let pieces = 0
  let discountable = 0
  let kitTotal = 0
  for (const it of order.items) {
    const qty = Number(it.qty)
    if (!Number.isInteger(qty) || qty < 1 || qty > 1000) throw new QuoteError(`Bad quantity for ${it.product}`)
    if (it.product === SAMPLE_KIT.code) {
      lines.push({ description: SAMPLE_KIT.label, qty, unitPrice: SAMPLE_KIT.price, lineTotal: SAMPLE_KIT.price * qty })
      kitTotal += SAMPLE_KIT.price * qty
      pieces += SAMPLE_KIT.pieces * qty
      continue
    }
    if (it.product === CATALOG_CODE) {
      const c = it.catalog
      if (!c || !(c.unitPrice > 0)) throw new QuoteError('Catalog item not found or has no price')
      lines.push({ description: c.label, qty, unitPrice: c.unitPrice, lineTotal: round2(c.unitPrice * qty) })
      discountable += c.unitPrice * qty
      pieces += Math.max(1, Math.round(c.units)) * qty
      continue
    }
    const p = PRICE_LIST[it.product]
    if (!p) throw new QuoteError(`Unknown product ${it.product}`)
    const length = Number(it.length)
    const unit = p.prices[length]
    if (!unit) throw new QuoteError(`No price for ${it.product} ${it.length}"`)
    lines.push({ description: `${p.label}, ${length}"`, qty, unitPrice: unit, lineTotal: unit * qty })
    discountable += unit * qty
    pieces += qty
  }
  // Volume discount counts items sold one by one (not the fixed-price
  // sample kit; a heavy catalog item such as a wig counts once).
  const listPieces = order.items
    .filter((i) => i.product !== SAMPLE_KIT.code)
    .reduce((s, i) => s + Number(i.qty), 0)
  const discountPct = volumeDiscountPct(listPieces)
  // Discount per unit, rounded to the cent, so every payment provider's
  // per-line amounts add up to exactly this quote.
  const discount = round2(
    lines
      .filter((l) => !l.description.startsWith(SAMPLE_KIT.label))
      .reduce((s, l) => s + unitDiscount(l.unitPrice, discountPct) * l.qty, 0),
  )
  const subtotal = round2(discountable + kitTotal)
  const { kg, cost } = shippingCost('express', pieces)
  const fee = round2(((subtotal - discount + cost) * PAYMENT_FEE_PCT) / 100)
  const total = round2(subtotal - discount + cost + fee)
  return {
    lines,
    pieces,
    subtotal,
    discountPct,
    discount,
    shippingMethod: 'express',
    weightKg: kg,
    shipping: cost,
    feePct: PAYMENT_FEE_PCT,
    fee,
    total,
  }
}

/** Short WhatsApp-friendly breakdown. */
export function formatQuote(q: Quote): string {
  const items = q.lines.map((l) => `${l.qty} x ${l.description} @ $${l.unitPrice}`).join('\n')
  const parts = [
    items,
    q.discount > 0 ? `Volume discount ${q.discountPct}%: -$${q.discount.toFixed(2)}` : null,
    `Shipping (Express DHL / FedEx, 5-7 days delivery): $${q.shipping.toFixed(2)}`,
    `Payment fee ${q.feePct}%: $${q.fee.toFixed(2)}`,
    `Total: $${q.total.toFixed(2)} USD`,
  ]
  return parts.filter(Boolean).join('\n')
}
