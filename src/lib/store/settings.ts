// ============================================================
// Store settings, Shopify style: Shipping and delivery, Taxes and duties,
// Customer accounts. Pure functions; the checkout and the settings pages
// both use them, so the price a buyer sees is the price they pay.
//
// Defaults reproduce the store as it was: one Worldwide zone with a flat
// $59 Express rate, a 7% payment fee, no tax, duties paid on delivery.
// ============================================================

import type { Quote } from '@/lib/sales/pricing'
import { cleanWholesaleSettings, DEFAULT_WHOLESALE, type WholesaleSettings } from './wholesale'
import { COUNTRY_CODES } from './checkout'

const round2 = (n: number) => Math.round(n * 100) / 100
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max) : '')
const num = (v: unknown, min: number, max: number, dflt: number) => {
  const n = Number(v)
  return Number.isFinite(n) ? Math.min(max, Math.max(min, round2(n))) : dflt
}
const optNum = (v: unknown, max: number) => (v === null || v === undefined || v === '' ? null : num(v, 0, max, 0))
const id = (v: unknown, fallback: string) => (str(v, 40).replace(/[^\w-]/g, '') || fallback)
const country = (v: unknown) => {
  const c = str(v, 3).toUpperCase()
  return COUNTRY_CODES.includes(c) ? c : ''
}

/* ------------------------------------------------------------ shipping */

export type RateKind = 'flat' | 'weight' | 'free'
export interface ShippingRate {
  id: string
  name: string
  kind: RateKind
  /** Flat price, or the price of the first kg for "weight". */
  price: number
  /** Each kg after the first (weight rates). */
  per_kg: number
  /** Only offer this rate when the goods are worth at least / at most this. */
  min_subtotal: number | null
  max_subtotal: number | null
  /** Free when the goods are worth this much or more. */
  free_over: number | null
  /** Shown to buyers, e.g. "3-5 days". */
  days: string
}
export interface ShippingZone {
  id: string
  name: string
  /** ISO country codes; "*" means every other country. */
  countries: string[]
  rates: ShippingRate[]
}
export interface ShippingSettings {
  zones: ShippingZone[]
  /** Time to make or pack the order before it ships. */
  processing: string
  pickup: { enabled: boolean; name: string; address: string; note: string }
  /** Payment / handling fee, % of the order. */
  fee_pct: number
  fee_label: string
  /** Bulk discount by pieces in the basket (3% at 10, up to 15% at 100). Off for new stores. */
  volume_discounts: boolean
}

// A new store's starting point: free standard shipping worldwide, no fee,
// no bulk discount. The merchant sets real rates in Settings → Shipping.
// (Stores that existed before migration 118 had their old settings written
// out in full, so this never changes what they charge.)
export const DEFAULT_SHIPPING: ShippingSettings = {
  zones: [
    {
      id: 'world',
      name: 'Worldwide',
      countries: ['*'],
      rates: [{ id: 'standard', name: 'Standard shipping', kind: 'free', price: 0, per_kg: 0, min_subtotal: null, max_subtotal: null, free_over: null, days: '5-10 days' }],
    },
  ],
  processing: '1-2 working days',
  pickup: { enabled: false, name: 'Pick up from our store', address: '', note: '' },
  fee_pct: 0,
  fee_label: 'Payment fee',
  volume_discounts: false,
}

export function cleanShipping(raw: unknown): ShippingSettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  if (!Array.isArray(r.zones)) return { ...DEFAULT_SHIPPING, ...pickRest(r) }
  const zones: ShippingZone[] = []
  for (const [zi, z] of r.zones.slice(0, 30).entries()) {
    const o = (z && typeof z === 'object' ? z : {}) as Record<string, unknown>
    const list = Array.isArray(o.countries) ? o.countries : []
    const countries = list.includes('*') ? ['*'] : [...new Set(list.map(country).filter(Boolean))]
    if (!countries.length) continue
    const rates: ShippingRate[] = []
    for (const [ri, x] of (Array.isArray(o.rates) ? o.rates : []).slice(0, 10).entries()) {
      const q = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>
      const kind: RateKind = q.kind === 'weight' ? 'weight' : q.kind === 'free' ? 'free' : 'flat'
      const name = str(q.name, 80)
      if (!name) continue
      rates.push({
        id: id(q.id, `r${zi}-${ri}`),
        name,
        kind,
        price: kind === 'free' ? 0 : num(q.price, 0, 100000, 0),
        per_kg: kind === 'weight' ? num(q.per_kg, 0, 10000, 0) : 0,
        min_subtotal: optNum(q.min_subtotal, 10_000_000),
        max_subtotal: optNum(q.max_subtotal, 10_000_000),
        free_over: kind === 'free' ? null : optNum(q.free_over, 10_000_000),
        days: str(q.days, 40),
      })
    }
    zones.push({ id: id(o.id, `z${zi}`), name: str(o.name, 80) || 'Zone', countries, rates })
  }
  return { ...DEFAULT_SHIPPING, ...pickRest(r), zones }
}

function pickRest(r: Record<string, unknown>): Partial<ShippingSettings> {
  const out: Partial<ShippingSettings> = {}
  if (typeof r.processing === 'string') out.processing = str(r.processing, 60)
  if (r.fee_pct !== undefined) out.fee_pct = num(r.fee_pct, 0, 20, DEFAULT_SHIPPING.fee_pct)
  if (typeof r.volume_discounts === 'boolean') out.volume_discounts = r.volume_discounts
  if (typeof r.fee_label === 'string') out.fee_label = str(r.fee_label, 40) || DEFAULT_SHIPPING.fee_label
  if (r.pickup && typeof r.pickup === 'object') {
    const p = r.pickup as Record<string, unknown>
    out.pickup = { enabled: p.enabled === true, name: str(p.name, 80) || DEFAULT_SHIPPING.pickup.name, address: str(p.address, 300), note: str(p.note, 200) }
  }
  return out
}

/** The zone for a country: its own zone first, then "rest of world". */
export function zoneFor(s: ShippingSettings, c: string | null | undefined): ShippingZone | null {
  const cc = (c ?? '').toUpperCase()
  if (cc) {
    const own = s.zones.find((z) => z.countries.includes(cc))
    if (own) return own
  }
  return s.zones.find((z) => z.countries.includes('*')) ?? (cc ? null : s.zones[0] ?? null)
}

export interface RateOption { id: string; name: string; price: number; days: string; pickup?: boolean }

export function rateOptions(s: ShippingSettings, c: string | null | undefined, goods: number, kg: number): RateOption[] {
  const out: RateOption[] = []
  const zone = zoneFor(s, c)
  for (const r of zone?.rates ?? []) {
    if (r.min_subtotal !== null && goods < r.min_subtotal) continue
    if (r.max_subtotal !== null && goods > r.max_subtotal) continue
    let price = r.kind === 'free' ? 0 : r.kind === 'weight' ? r.price + r.per_kg * Math.max(0, Math.ceil(kg) - 1) : r.price
    if (r.free_over !== null && goods >= r.free_over) price = 0
    out.push({ id: r.id, name: r.name, price: round2(price), days: r.days })
  }
  if (s.pickup.enabled && s.pickup.address) out.push({ id: 'pickup', name: s.pickup.name, price: 0, days: s.pickup.note || s.pickup.address, pickup: true })
  return out
}

/* ------------------------------------------------------------ taxes and duties */

export interface TaxRegion { country: string; state: string; rate: number; name: string }
export interface TaxSettings {
  enabled: boolean
  /** Product prices already include tax (EU / UK / AU style). */
  prices_include: boolean
  on_shipping: boolean
  regions: TaxRegion[]
  duties: {
    /** ddu: buyer pays import duties on delivery. ddp: estimated duties are charged at checkout. */
    mode: 'ddu' | 'ddp'
    default_rate: number
    rates: { country: string; rate: number }[]
    note: string
  }
}

export const DEFAULT_DUTIES_NOTE = 'Import duties and taxes, if any, are charged by your country on delivery and paid by the buyer.'
export const DEFAULT_TAX: TaxSettings = {
  enabled: false,
  prices_include: false,
  on_shipping: false,
  regions: [],
  duties: { mode: 'ddu', default_rate: 0, rates: [], note: DEFAULT_DUTIES_NOTE },
}

export function cleanTax(raw: unknown): TaxSettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const regions: TaxRegion[] = []
  for (const x of (Array.isArray(r.regions) ? r.regions : []).slice(0, 300)) {
    const o = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>
    const c = country(o.country)
    if (!c) continue
    regions.push({ country: c, state: str(o.state, 60), rate: num(o.rate, 0, 50, 0), name: str(o.name, 40) || 'Tax' })
  }
  const d = (r.duties && typeof r.duties === 'object' ? r.duties : {}) as Record<string, unknown>
  const dutyRates = (Array.isArray(d.rates) ? d.rates : [])
    .slice(0, 250)
    .map((x) => ({ country: country((x as Record<string, unknown>)?.country), rate: num((x as Record<string, unknown>)?.rate, 0, 100, 0) }))
    .filter((x) => x.country)
  return {
    enabled: r.enabled === true,
    prices_include: r.prices_include === true,
    on_shipping: r.on_shipping === true,
    regions,
    duties: {
      mode: d.mode === 'ddp' ? 'ddp' : 'ddu',
      default_rate: num(d.default_rate, 0, 100, 0),
      rates: dutyRates,
      note: str(d.note, 300) || DEFAULT_DUTIES_NOTE,
    },
  }
}

export function taxRegion(t: TaxSettings, c: string | null | undefined, state?: string | null): TaxRegion | null {
  if (!t.enabled || !c) return null
  const cc = c.toUpperCase()
  const st = (state ?? '').trim().toLowerCase()
  return (st && t.regions.find((r) => r.country === cc && r.state && r.state.toLowerCase() === st)) || t.regions.find((r) => r.country === cc && !r.state) || null
}

export function dutyRate(t: TaxSettings, c: string | null | undefined): number {
  if (t.duties.mode !== 'ddp' || !c) return 0
  return t.duties.rates.find((r) => r.country === c.toUpperCase())?.rate ?? t.duties.default_rate
}

/* ------------------------------------------------------------ customer accounts */

export interface CustomerSettings {
  /** off: no sign-in. optional: buyers may sign in. required: sign in before paying. */
  mode: 'off' | 'optional' | 'required'
  /** Tick "email me offers" by default at sign-up. */
  marketing_default: boolean
  welcome: string
  /** Trade buyers apply on the store's wholesale page; approved ones get their price. */
  wholesale: WholesaleSettings
}
export const DEFAULT_CUSTOMERS: CustomerSettings = { mode: 'off', marketing_default: false, welcome: 'Sign in to see your orders and check out faster.', wholesale: DEFAULT_WHOLESALE }

/** Sign-in is open when accounts are on, or when the wholesale page is (trade buyers need an account). */
export const signInOpen = (c: CustomerSettings) => c.mode !== 'off' || c.wholesale.on
export function cleanCustomers(raw: unknown): CustomerSettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  return {
    mode: r.mode === 'optional' || r.mode === 'required' ? r.mode : 'off',
    marketing_default: r.marketing_default === true,
    welcome: str(r.welcome, 200) || DEFAULT_CUSTOMERS.welcome,
    wholesale: cleanWholesaleSettings(r.wholesale),
  }
}

/* ------------------------------------------------------------ the final price */

export interface FinalQuote extends Quote {
  code?: string
  codeDiscount?: number
  rates: RateOption[]
  shippingRateId: string | null
  shippingName: string
  shippingDays: string
  /** No rate ships to the buyer's country. */
  shipError: string | null
  tax: number
  taxIncluded: boolean
  taxName: string
  taxRate: number
  duties: number
  dutiesMode: 'ddu' | 'ddp'
  dutiesNote: string
  processing: string
}

/**
 * Shipping, tax, duties and the payment fee on top of a priced (and maybe
 * discounted) basket, for the buyer's country and chosen rate.
 */
export function finalizeQuote(
  q: Quote & { code?: string; codeDiscount?: number },
  s: { shipping: ShippingSettings; tax: TaxSettings },
  ctx: { country?: string | null; state?: string | null; rateId?: string | null },
): FinalQuote {
  const goods = round2(q.subtotal - q.discount)
  const rates = rateOptions(s.shipping, ctx.country, goods, q.weightKg)
  const chosen = rates.find((r) => r.id === ctx.rateId) ?? rates.find((r) => !r.pickup) ?? rates[0] ?? null
  const shipError = chosen ? null : ctx.country ? 'Sorry, we do not ship to this country yet.' : null
  const shipping = chosen?.price ?? 0

  const region = taxRegion(s.tax, ctx.country, ctx.state)
  const taxRate = region?.rate ?? 0
  const base = goods + (s.tax.on_shipping ? shipping : 0)
  const taxIncluded = s.tax.prices_include
  const tax = round2(taxRate ? (taxIncluded ? base - base / (1 + taxRate / 100) : (base * taxRate) / 100) : 0)
  const addedTax = taxIncluded ? 0 : tax
  const duties = round2((goods * dutyRate(s.tax, ctx.country)) / 100)

  const feePct = s.shipping.fee_pct
  const fee = round2(((goods + shipping + addedTax + duties) * feePct) / 100)
  const total = round2(goods + shipping + addedTax + duties + fee)
  return {
    ...q,
    rates,
    shippingRateId: chosen?.id ?? null,
    shippingName: chosen?.name ?? '',
    shippingDays: chosen?.days ?? '',
    shipError,
    shipping,
    tax,
    taxIncluded,
    taxName: region?.name ?? '',
    taxRate,
    duties,
    dutiesMode: s.tax.duties.mode,
    dutiesNote: s.tax.duties.mode === 'ddu' ? s.tax.duties.note : '',
    processing: s.shipping.processing,
    feePct,
    fee,
    total,
  }
}
