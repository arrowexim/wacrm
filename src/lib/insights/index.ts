// ============================================================
// Insights for any business: buyer 360 and scores, possible duplicate
// buyers, sales by country and product, lead sources, a simple sales
// forecast, bot performance, production yield and a stock plan.
// Pure functions; the API reads the rows and passes them in.
// ============================================================

import { countryFromPhone } from '@/lib/leads'

const r2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100
const digits = (p: string | null | undefined) => (p ?? '').replace(/\D/g, '')
/** Last 10 digits: enough to match the same number written two ways. */
export const phoneKey = (p: string | null | undefined) => {
  const d = digits(p)
  return d.length >= 8 ? d.slice(-10) : null
}
export const emailKey = (e: string | null | undefined) => {
  const t = (e ?? '').trim().toLowerCase()
  return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(t) && !t.includes('relay.walmart') ? t : null
}

export interface ContactRow {
  id: string
  name: string | null
  phone: string | null
  email: string | null
  created_at: string
}
export interface QuoteRow {
  id: string
  contact_id: string | null
  status: string
  total_usd: number
  paid_at: string | null
  created_at: string
  source: string
  quote: { lines?: { description: string; qty: number; lineTotal: number }[] } | null
}
export interface StoreOrderRow {
  id: string
  buyer_name: string | null
  buyer_phone: string | null
  buyer_email: string | null
  country: string | null
  currency: string | null
  total: number | null
  payment_status: string | null
  status: string | null
  ordered_at: string | null
  items: { name: string; option: string | null; qty: number; price: number | null }[]
}
export interface InvoiceRow {
  id: string
  contact_id: string | null
  kind: string
  status: string
  currency: string
  total: number
  issued_on: string
  buyer_country: string | null
}
export interface LeadRow {
  id: string
  contact_id: string | null
  source: string
  status: string
  country: string | null
  created_at: string
}

const paidStore = (o: StoreOrderRow) => o.status !== 'CANCELED' && (o.payment_status === 'PAID' || o.payment_status === 'PARTIALLY_PAID')

/** Which contact a store order belongs to, by phone or email. */
export function matchStoreOrders(contacts: ContactRow[], orders: StoreOrderRow[]): Map<string, StoreOrderRow[]> {
  const byPhone = new Map<string, string>()
  const byEmail = new Map<string, string>()
  for (const c of contacts) {
    const p = phoneKey(c.phone)
    const e = emailKey(c.email)
    if (p && !byPhone.has(p)) byPhone.set(p, c.id)
    if (e && !byEmail.has(e)) byEmail.set(e, c.id)
  }
  const out = new Map<string, StoreOrderRow[]>()
  for (const o of orders) {
    const p = phoneKey(o.buyer_phone)
    const e = emailKey(o.buyer_email)
    const id = (p && byPhone.get(p)) || (e && byEmail.get(e))
    if (!id) continue
    out.set(id, [...(out.get(id) ?? []), o])
  }
  return out
}

export type BuyerScore = 'A' | 'B' | 'C' | 'lead'

export interface BuyerSummary {
  contact_id: string
  name: string | null
  phone: string | null
  country: string | null
  orders: number
  value_usd: number
  last_order_at: string | null
  score: BuyerScore
}

/** A: high value or repeat and recent; B: bought this year; C: bought before; lead: never bought. */
export function scoreBuyer(orders: number, valueUsd: number, lastOrderAt: string | null, today: string): BuyerScore {
  if (!orders || !lastOrderAt) return 'lead'
  const days = (Date.parse(today) - Date.parse(lastOrderAt.slice(0, 10))) / 86_400_000
  if ((valueUsd >= 1000 || orders >= 3) && days <= 120) return 'A'
  if (days <= 365) return 'B'
  return 'C'
}

export function buyerSummaries(
  contacts: ContactRow[],
  quotes: QuoteRow[],
  invoices: InvoiceRow[],
  storeOrders: StoreOrderRow[],
  today: string,
): BuyerSummary[] {
  const store = matchStoreOrders(contacts, storeOrders)
  const paidQuotes = new Map<string, QuoteRow[]>()
  for (const q of quotes) if (q.contact_id && q.status === 'paid') paidQuotes.set(q.contact_id, [...(paidQuotes.get(q.contact_id) ?? []), q])
  const paidInv = new Map<string, InvoiceRow[]>()
  for (const i of invoices) if (i.contact_id && i.kind === 'commercial' && i.status === 'paid') paidInv.set(i.contact_id, [...(paidInv.get(i.contact_id) ?? []), i])
  return contacts.map((c) => {
    const qs = paidQuotes.get(c.id) ?? []
    const so = (store.get(c.id) ?? []).filter(paidStore)
    // An invoice made from a paid quote is the same sale: count quotes, and
    // invoices only when there are no paid quotes for the buyer.
    const inv = qs.length ? [] : paidInv.get(c.id) ?? []
    const dates = [...qs.map((q) => q.paid_at ?? q.created_at), ...so.map((o) => o.ordered_at ?? ''), ...inv.map((i) => i.issued_on)].filter(Boolean).sort()
    const value =
      qs.reduce((s, q) => s + Number(q.total_usd), 0) +
      so.filter((o) => (o.currency ?? 'USD') === 'USD').reduce((s, o) => s + Number(o.total ?? 0), 0) +
      inv.filter((i) => i.currency === 'USD').reduce((s, i) => s + Number(i.total), 0)
    const orders = qs.length + so.length + inv.length
    const last = dates.length ? dates[dates.length - 1] : null
    return {
      contact_id: c.id,
      name: c.name,
      phone: c.phone,
      country: countryFromPhone(c.phone) ?? so.find((o) => o.country)?.country ?? null,
      orders,
      value_usd: r2(value),
      last_order_at: last,
      score: scoreBuyer(orders, value, last, today),
    }
  })
}

/** Buyers probably saved twice: same email, or same name with different numbers. */
export function possibleDuplicates(contacts: ContactRow[]): { reason: string; contacts: ContactRow[] }[] {
  const groups: { reason: string; contacts: ContactRow[] }[] = []
  const byEmail = new Map<string, ContactRow[]>()
  const byName = new Map<string, ContactRow[]>()
  for (const c of contacts) {
    const e = emailKey(c.email)
    if (e) byEmail.set(e, [...(byEmail.get(e) ?? []), c])
    const n = (c.name ?? '').toLowerCase().replace(/[^a-z\p{L}]/gu, '')
    if (n.length >= 5) byName.set(n, [...(byName.get(n) ?? []), c])
  }
  const seen = new Set<string>()
  for (const [e, list] of byEmail) if (list.length > 1) {
    groups.push({ reason: `Same email ${e}`, contacts: list })
    for (const c of list) seen.add(c.id)
  }
  for (const list of byName.values()) {
    const rest = list.filter((c) => !seen.has(c.id))
    const phones = new Set(rest.map((c) => phoneKey(c.phone)))
    if (rest.length > 1 && phones.size > 1) groups.push({ reason: `Same name “${rest[0].name}”`, contacts: rest })
  }
  return groups
}

export interface CountryRow {
  country: string
  leads: number
  orders: number
  value_usd: number
}

export function countryBreakdown(leads: LeadRow[], quotes: QuoteRow[], contacts: ContactRow[], storeOrders: StoreOrderRow[]): CountryRow[] {
  const m = new Map<string, CountryRow>()
  const get = (c: string | null) => {
    const k = (c || 'Unknown').trim() || 'Unknown'
    const v = m.get(k) ?? { country: k, leads: 0, orders: 0, value_usd: 0 }
    m.set(k, v)
    return v
  }
  for (const l of leads) get(l.country).leads++
  const phone = new Map(contacts.map((c) => [c.id, c.phone]))
  for (const q of quotes) {
    if (q.status !== 'paid') continue
    const row = get(countryFromPhone(q.contact_id ? phone.get(q.contact_id) : null))
    row.orders++
    row.value_usd += Number(q.total_usd)
  }
  for (const o of storeOrders) {
    if (!paidStore(o)) continue
    const row = get(o.country)
    row.orders++
    if ((o.currency ?? 'USD') === 'USD') row.value_usd += Number(o.total ?? 0)
  }
  return [...m.values()].map((r) => ({ ...r, value_usd: r2(r.value_usd) })).sort((a, b) => b.value_usd - a.value_usd || b.orders - a.orders || b.leads - a.leads)
}

export interface ProductRow {
  item: string
  qty: number
  value_usd: number
}

export function productBreakdown(quotes: QuoteRow[], storeOrders: StoreOrderRow[]): ProductRow[] {
  const m = new Map<string, ProductRow>()
  const add = (item: string, qty: number, value: number) => {
    const k = item.trim() || 'Item'
    const v = m.get(k) ?? { item: k, qty: 0, value_usd: 0 }
    v.qty += qty
    v.value_usd += value
    m.set(k, v)
  }
  for (const q of quotes) if (q.status === 'paid') for (const l of q.quote?.lines ?? []) add(l.description, Number(l.qty) || 0, Number(l.lineTotal) || 0)
  for (const o of storeOrders) {
    if (!paidStore(o)) continue
    const usd = (o.currency ?? 'USD') === 'USD'
    for (const it of o.items ?? []) add([it.name, it.option].filter(Boolean).join(', '), Number(it.qty) || 0, usd ? (Number(it.price) || 0) * (Number(it.qty) || 0) : 0)
  }
  return [...m.values()].map((r) => ({ ...r, value_usd: r2(r.value_usd) })).sort((a, b) => b.value_usd - a.value_usd || b.qty - a.qty)
}

export function leadSources(leads: LeadRow[]): { source: string; leads: number; won: number; lost: number; win_pct: number }[] {
  const m = new Map<string, { leads: number; won: number; lost: number }>()
  for (const l of leads) {
    const v = m.get(l.source) ?? { leads: 0, won: 0, lost: 0 }
    v.leads++
    if (l.status === 'won') v.won++
    if (l.status === 'lost') v.lost++
    m.set(l.source, v)
  }
  return [...m.entries()]
    .map(([source, v]) => ({ source, ...v, win_pct: v.leads ? Math.round((v.won / v.leads) * 1000) / 10 : 0 }))
    .sort((a, b) => b.leads - a.leads)
}

/** Paid sales in USD per month (YYYY-MM), oldest first. */
export function monthlySales(quotes: QuoteRow[], storeOrders: StoreOrderRow[]): { month: string; value_usd: number; orders: number }[] {
  const m = new Map<string, { value_usd: number; orders: number }>()
  const add = (d: string | null, v: number) => {
    if (!d) return
    const k = d.slice(0, 7)
    const x = m.get(k) ?? { value_usd: 0, orders: 0 }
    x.value_usd += v
    x.orders++
    m.set(k, x)
  }
  for (const q of quotes) if (q.status === 'paid') add(q.paid_at ?? q.created_at, Number(q.total_usd))
  for (const o of storeOrders) if (paidStore(o)) add(o.ordered_at, (o.currency ?? 'USD') === 'USD' ? Number(o.total ?? 0) : 0)
  return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([month, v]) => ({ month, value_usd: r2(v.value_usd), orders: v.orders }))
}

/**
 * Next month's sales from the last three full months, weighted toward
 * the latest (50/30/20). Null with fewer than two months of sales.
 */
export function forecastNextMonth(months: { month: string; value_usd: number }[], thisMonth: string): { value_usd: number; basis: string[] } | null {
  const full = months.filter((m) => m.month < thisMonth).slice(-3)
  if (full.length < 2) return null
  const w = full.length === 3 ? [0.2, 0.3, 0.5] : [0.4, 0.6]
  return { value_usd: r2(full.reduce((s, m, i) => s + m.value_usd * w[i], 0)), basis: full.map((m) => m.month) }
}

export interface BatchRow {
  lot_id: string
  raw_kg: number
  output_kg: number
  wastage_kg: number
}
export interface LotRow {
  id: string
  grade: string
}

export function yieldByGrade(batches: BatchRow[], lots: LotRow[]): { grade: string; raw_kg: number; output_kg: number; wastage_kg: number; yield_pct: number }[] {
  const grade = new Map(lots.map((l) => [l.id, l.grade]))
  const m = new Map<string, { raw_kg: number; output_kg: number; wastage_kg: number }>()
  for (const b of batches) {
    const g = grade.get(b.lot_id) ?? 'Other'
    const v = m.get(g) ?? { raw_kg: 0, output_kg: 0, wastage_kg: 0 }
    v.raw_kg += Number(b.raw_kg) || 0
    v.output_kg += Number(b.output_kg) || 0
    v.wastage_kg += Number(b.wastage_kg) || 0
    m.set(g, v)
  }
  return [...m.entries()].map(([g, v]) => ({
    grade: g,
    raw_kg: Math.round(v.raw_kg * 1000) / 1000,
    output_kg: Math.round(v.output_kg * 1000) / 1000,
    wastage_kg: Math.round(v.wastage_kg * 1000) / 1000,
    yield_pct: v.raw_kg ? Math.round((v.output_kg / v.raw_kg) * 1000) / 10 : 0,
  }))
}

export interface VariantStock {
  variant_id: string
  name: string
  qty: number
}

/**
 * What to make or buy next: days of stock left at the last 30 days'
 * sales pace, and how many to add for `coverDays` of stock.
 */
export function stockPlan(
  variants: VariantStock[],
  sales30: Map<string, number>,
  coverDays = 60,
): { variant_id: string; name: string; qty: number; sold_30d: number; days_left: number | null; suggest: number }[] {
  return variants
    .map((v) => {
      const sold = sales30.get(v.variant_id) ?? 0
      const perDay = sold / 30
      const daysLeft = perDay > 0 ? Math.floor(Math.max(0, v.qty) / perDay) : null
      const suggest = perDay > 0 ? Math.max(0, Math.ceil(perDay * coverDays - Math.max(0, v.qty))) : 0
      return { variant_id: v.variant_id, name: v.name, qty: Number(v.qty), sold_30d: sold, days_left: daysLeft, suggest }
    })
    .filter((r) => r.sold_30d > 0)
    .sort((a, b) => (a.days_left ?? 1e9) - (b.days_left ?? 1e9))
}

export interface Segment {
  key: string
  label: string
  hint: string
  contact_ids: string[]
}

/** Ready-made groups of buyers for follow-ups and campaigns. */
export function buyerSegments(buyers: BuyerSummary[], today: string): Segment[] {
  const days = (d: string | null) => (d ? (Date.parse(today) - Date.parse(d.slice(0, 10))) / 86_400_000 : Infinity)
  const ids = (f: (b: BuyerSummary) => boolean) => buyers.filter(f).map((b) => b.contact_id)
  const segs: Segment[] = [
    { key: 'top', label: 'Top buyers', hint: 'Score A: high value or repeat, bought in the last 4 months', contact_ids: ids((b) => b.score === 'A') },
    { key: 'lapsed', label: 'Gone quiet', hint: 'Bought before, nothing in 120+ days', contact_ids: ids((b) => b.orders > 0 && days(b.last_order_at) > 120) },
    { key: 'once', label: 'Bought once', hint: 'One order so far: good for a second-order offer', contact_ids: ids((b) => b.orders === 1) },
    { key: 'repeat', label: 'Repeat buyers', hint: '3 or more orders', contact_ids: ids((b) => b.orders >= 3) },
    { key: 'never', label: 'Never bought', hint: 'Chatted or enquired, no paid order yet', contact_ids: ids((b) => b.orders === 0) },
  ]
  const byCountry = new Map<string, string[]>()
  for (const b of buyers) if (b.country && b.orders > 0) byCountry.set(b.country, [...(byCountry.get(b.country) ?? []), b.contact_id])
  for (const [country, list] of [...byCountry.entries()].sort((a, b) => b[1].length - a[1].length).slice(0, 8)) {
    segs.push({ key: `country:${country}`, label: `Buyers in ${country}`, hint: 'Paid at least once', contact_ids: list })
  }
  return segs
}
