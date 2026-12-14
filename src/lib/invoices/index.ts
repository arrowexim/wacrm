// ============================================================
// Invoices: proforma and commercial invoices for any business.
//
// Pure helpers (no database): lines from a quote or a store order,
// totals, amount in words and input checks. The API saves the result.
// ============================================================

import type { Quote } from '@/lib/sales/pricing'

export type InvoiceKind = 'proforma' | 'commercial'
export type InvoiceStatus = 'issued' | 'paid' | 'void'

export interface InvoiceLine {
  description: string
  hs_code: string | null
  qty: number
  unit: string
  unit_price: number
  amount: number
}

export interface InvoiceTotals {
  subtotal: number
  discount: number
  shipping: number
  fee: number
  tax: number
  total: number
}

export interface BuyerDetails {
  buyer_name: string | null
  buyer_company: string | null
  buyer_address: string | null
  buyer_country: string | null
  buyer_phone: string | null
  buyer_email: string | null
}

export interface SellerDetails {
  seller_name: string | null
  seller_address: string | null
  seller_country: string | null
  seller_phone: string | null
  seller_email: string | null
  tax_id: string | null
  iec: string | null
  lut_arn: string | null
  bank_details: string | null
  footer: string | null
}

export const isInvoiceKind = (v: unknown): v is InvoiceKind => v === 'proforma' || v === 'commercial'
export const isInvoiceStatus = (v: unknown): v is InvoiceStatus => v === 'issued' || v === 'paid' || v === 'void'

export const round2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100

/** Sum the lines and add the extras. Discount is taken off; the rest added. */
export function invoiceTotals(lines: Pick<InvoiceLine, 'amount'>[], extra: Partial<Omit<InvoiceTotals, 'subtotal' | 'total'>> = {}): InvoiceTotals {
  const subtotal = round2(lines.reduce((s, l) => s + (Number(l.amount) || 0), 0))
  const discount = round2(Math.max(0, extra.discount ?? 0))
  const shipping = round2(Math.max(0, extra.shipping ?? 0))
  const fee = round2(Math.max(0, extra.fee ?? 0))
  const tax = round2(Math.max(0, extra.tax ?? 0))
  return { subtotal, discount, shipping, fee, tax, total: round2(subtotal - discount + shipping + fee + tax) }
}

/** Lines and extras from a OrchidBird quote (the WhatsApp bot's or the export desk's). */
export function fromQuote(q: Quote, hsCode: string | null = null): { lines: InvoiceLine[]; totals: InvoiceTotals } {
  const lines: InvoiceLine[] = q.lines.map((l) => ({
    description: l.description,
    hs_code: hsCode,
    qty: l.qty,
    unit: 'pcs',
    unit_price: round2(l.unitPrice),
    amount: round2(l.lineTotal),
  }))
  const totals = invoiceTotals(lines, { discount: q.discount, shipping: q.shipping, fee: q.fee })
  return { lines, totals }
}

interface StoreOrderLike {
  currency: string | null
  total: number | null
  items: { name: string; option: string | null; sku: string | null; qty: number; price: number | null }[]
}

/**
 * Lines from a store order (Wix, Shopify, WooCommerce, Walmart). Stores
 * give item prices but not always the shipping or tax split, so any
 * difference to the order total is shown as one "Shipping & other
 * charges" amount, never lost.
 */
export function fromStoreOrder(o: StoreOrderLike, hsCode: string | null = null): { lines: InvoiceLine[]; totals: InvoiceTotals } {
  const lines: InvoiceLine[] = (o.items ?? []).map((it) => {
    const qty = Number(it.qty) || 0
    const unit = round2(it.price ?? 0)
    return {
      description: [it.name, it.option].filter(Boolean).join(', ').slice(0, 300) || 'Item',
      hs_code: hsCode,
      qty,
      unit: 'pcs',
      unit_price: unit,
      amount: round2(unit * qty),
    }
  })
  const base = invoiceTotals(lines)
  const rest = o.total !== null && o.total !== undefined ? round2(Number(o.total) - base.subtotal) : 0
  return {
    lines,
    totals: rest > 0 ? invoiceTotals(lines, { shipping: rest }) : rest < 0 ? invoiceTotals(lines, { discount: -rest }) : base,
  }
}

/** Clean lines typed in by a person. Returns an error message or the lines. */
export function cleanLines(raw: unknown): InvoiceLine[] | string {
  if (!Array.isArray(raw) || raw.length === 0) return 'Add at least one line.'
  if (raw.length > 200) return 'An invoice can have at most 200 lines.'
  const out: InvoiceLine[] = []
  for (const [i, r] of raw.entries()) {
    const o = (r ?? {}) as Record<string, unknown>
    const description = typeof o.description === 'string' ? o.description.trim().slice(0, 300) : ''
    const qty = Number(o.qty)
    const unitPrice = Number(o.unit_price)
    if (!description) return `Line ${i + 1}: add a description.`
    if (!Number.isFinite(qty) || qty <= 0 || qty > 1_000_000) return `Line ${i + 1}: quantity must be more than 0.`
    if (!Number.isFinite(unitPrice) || unitPrice < 0 || unitPrice > 100_000_000) return `Line ${i + 1}: check the price.`
    out.push({
      description,
      hs_code: typeof o.hs_code === 'string' && o.hs_code.trim() ? o.hs_code.trim().slice(0, 20) : null,
      qty,
      unit: typeof o.unit === 'string' && o.unit.trim() ? o.unit.trim().slice(0, 20) : 'pcs',
      unit_price: round2(unitPrice),
      amount: round2(qty * unitPrice),
    })
  }
  return out
}

// ---------------- Amount in words ----------------

const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve',
  'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen']
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety']

function under1000(n: number): string {
  const h = Math.floor(n / 100)
  const r = n % 100
  const parts: string[] = []
  if (h) parts.push(`${ONES[h]} hundred`)
  if (r) parts.push(r < 20 ? ONES[r] : `${TENS[Math.floor(r / 10)]}${r % 10 ? `-${ONES[r % 10]}` : ''}`)
  return parts.join(' ')
}

/** International grouping (thousand, million, billion). */
export function numberToWords(n: number): string {
  n = Math.floor(Math.abs(n))
  if (n === 0) return 'zero'
  const scales = ['', ' thousand', ' million', ' billion']
  const parts: string[] = []
  for (let i = 0; n > 0 && i < scales.length; i++) {
    const chunk = n % 1000
    if (chunk) parts.unshift(`${under1000(chunk)}${scales[i]}`)
    n = Math.floor(n / 1000)
  }
  return parts.join(' ')
}

const CURRENCY_WORDS: Record<string, [string, string]> = {
  USD: ['US dollars', 'cents'],
  EUR: ['euros', 'cents'],
  GBP: ['pounds sterling', 'pence'],
  INR: ['rupees', 'paise'],
  AED: ['UAE dirhams', 'fils'],
  CAD: ['Canadian dollars', 'cents'],
  AUD: ['Australian dollars', 'cents'],
}

/** "Two hundred forty-five US dollars and three cents only". */
export function amountInWords(total: number, currency: string): string {
  const cents = Math.round(round2(total) * 100)
  const whole = Math.floor(cents / 100)
  const frac = cents % 100
  const [major, minor] = CURRENCY_WORDS[currency.toUpperCase()] ?? [currency.toUpperCase(), 'cents']
  const text = `${numberToWords(whole)} ${major}${frac ? ` and ${numberToWords(frac)} ${minor}` : ''} only`
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/** Seller block copied onto an invoice from the account's settings. */
export function sellerSnapshot(s: Partial<SellerDetails> | null | undefined): SellerDetails {
  const v = (k: keyof SellerDetails) => {
    const x = s?.[k]
    return typeof x === 'string' && x.trim() ? x.trim() : null
  }
  return {
    seller_name: v('seller_name'),
    seller_address: v('seller_address'),
    seller_country: v('seller_country'),
    seller_phone: v('seller_phone'),
    seller_email: v('seller_email'),
    tax_id: v('tax_id'),
    iec: v('iec'),
    lut_arn: v('lut_arn'),
    bank_details: v('bank_details'),
    footer: v('footer'),
  }
}

const SETTING_LIMITS: Record<string, number> = {
  seller_name: 200, seller_address: 600, seller_country: 80, seller_phone: 40, seller_email: 200,
  tax_id: 40, iec: 20, lut_arn: 60, bank_details: 800, invoice_prefix: 20, proforma_prefix: 20,
  default_currency: 3, default_terms: 1500, default_hs_code: 20, footer: 800,
}

/** Only the known settings fields, trimmed; empty strings become null. */
export function cleanSettings(raw: unknown): Record<string, string | null> | string {
  const o = (raw ?? {}) as Record<string, unknown>
  const out: Record<string, string | null> = {}
  for (const [k, max] of Object.entries(SETTING_LIMITS)) {
    if (!(k in o)) continue
    const val = o[k]
    if (val === null || val === undefined || val === '') {
      if (k === 'invoice_prefix' || k === 'proforma_prefix' || k === 'default_currency') continue
      out[k] = null
      continue
    }
    if (typeof val !== 'string') return `${k} must be text.`
    const t = val.trim()
    if (t.length > max) return `${k} is too long (at most ${max} characters).`
    out[k] = t || null
  }
  if ('lut_valid_until' in o) {
    const d = o.lut_valid_until
    if (d === null || d === '' || d === undefined) out.lut_valid_until = null
    else if (typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)) out.lut_valid_until = d
    else return 'LUT valid-until must be a date.'
  }
  if (out.default_currency && !/^[A-Z]{3}$/.test(out.default_currency.toUpperCase())) return 'Currency is a 3-letter code, e.g. USD.'
  if (out.default_currency) out.default_currency = out.default_currency.toUpperCase()
  return out
}

export const EMPTY_BUYER: BuyerDetails = {
  buyer_name: null, buyer_company: null, buyer_address: null, buyer_country: null, buyer_phone: null, buyer_email: null,
}

/** Buyer fields typed in by a person, trimmed and capped. */
export function cleanBuyer(raw: unknown): BuyerDetails {
  const o = (raw ?? {}) as Record<string, unknown>
  const s = (k: string, max: number) => (typeof o[k] === 'string' && (o[k] as string).trim() ? (o[k] as string).trim().slice(0, max) : null)
  return {
    buyer_name: s('buyer_name', 200),
    buyer_company: s('buyer_company', 200),
    buyer_address: s('buyer_address', 600),
    buyer_country: s('buyer_country', 80),
    buyer_phone: s('buyer_phone', 40),
    buyer_email: s('buyer_email', 200),
  }
}
