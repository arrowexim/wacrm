import { describe, expect, it } from 'vitest'
import {
  buyerSegments,
  buyerSummaries,
  countryBreakdown,
  forecastNextMonth,
  leadSources,
  matchStoreOrders,
  monthlySales,
  possibleDuplicates,
  productBreakdown,
  scoreBuyer,
  stockPlan,
  yieldByGrade,
  type ContactRow,
  type QuoteRow,
  type StoreOrderRow,
} from './index'

const contacts: ContactRow[] = [
  { id: 'c1', name: 'Ana Lee', phone: '+12672066944', email: 'ana@x.com', created_at: '2026-01-01' },
  { id: 'c2', name: 'Bola', phone: '+2348000000000', email: null, created_at: '2026-01-01' },
  { id: 'c3', name: 'ana lee', phone: '+447000000000', email: 'ANA@x.com', created_at: '2026-02-01' },
]
const quotes: QuoteRow[] = [
  { id: 'q1', contact_id: 'c1', status: 'paid', total_usd: 800, paid_at: '2026-11-20T10:00:00Z', created_at: '2026-11-19', source: 'bot', quote: { lines: [{ description: 'Wavy 18"', qty: 4, lineTotal: 340 }] } },
  { id: 'q2', contact_id: 'c1', status: 'paid', total_usd: 300, paid_at: '2026-10-01T10:00:00Z', created_at: '2026-10-01', source: 'manual', quote: { lines: [{ description: 'Wavy 18"', qty: 2, lineTotal: 170 }] } },
  { id: 'q3', contact_id: 'c2', status: 'sent', total_usd: 90, paid_at: null, created_at: '2026-11-01', source: 'bot', quote: null },
]
const store: StoreOrderRow[] = [
  { id: 'o1', buyer_name: 'A', buyer_phone: '(267) 206-6944', buyer_email: null, country: 'US', currency: 'USD', total: 100, payment_status: 'PAID', status: 'APPROVED', ordered_at: '2026-12-01T00:00:00Z', items: [{ name: 'Wig', option: '12"', qty: 1, price: 100 }] },
  { id: 'o2', buyer_name: 'Z', buyer_phone: null, buyer_email: 'z@y.com', country: 'GB', currency: 'GBP', total: 50, payment_status: 'PAID', status: 'APPROVED', ordered_at: '2026-12-02T00:00:00Z', items: [] },
]

describe('insights', () => {
  it('matches store orders to buyers by phone or email', () => {
    const m = matchStoreOrders(contacts, store)
    expect(m.get('c1')?.map((o) => o.id)).toEqual(['o1'])
    expect(m.size).toBe(1)
  })

  it('scores buyers on value, repeat orders and recency', () => {
    expect(scoreBuyer(0, 0, null, '2026-12-06')).toBe('lead')
    expect(scoreBuyer(1, 1200, '2026-11-01', '2026-12-06')).toBe('A')
    expect(scoreBuyer(1, 50, '2026-11-01', '2026-12-06')).toBe('B')
    expect(scoreBuyer(1, 5000, '2024-01-01', '2026-12-06')).toBe('C')
    const s = buyerSummaries(contacts, quotes, [], store, '2026-12-06')
    expect(s[0]).toMatchObject({ contact_id: 'c1', orders: 3, value_usd: 1200, score: 'A', country: 'USA / Canada' })
    expect(s[1]).toMatchObject({ contact_id: 'c2', orders: 0, score: 'lead' })
  })

  it('finds likely duplicates', () => {
    const d = possibleDuplicates(contacts)
    expect(d).toHaveLength(1)
    expect(d[0].reason).toContain('ana@x.com')
  })

  it('breaks sales down by country, product and month', () => {
    const c = countryBreakdown([{ id: 'l', contact_id: null, source: 'whatsapp', status: 'new', country: 'Nigeria', created_at: '' }], quotes, contacts, store)
    expect(c[0]).toMatchObject({ country: 'USA / Canada', orders: 2, value_usd: 1100 })
    expect(c.find((r) => r.country === 'Nigeria')?.leads).toBe(1)
    const p = productBreakdown(quotes, store)
    expect(p[0]).toEqual({ item: 'Wavy 18"', qty: 6, value_usd: 510 })
    const m = monthlySales(quotes, store)
    expect(m.map((x) => x.month)).toEqual(['2026-10', '2026-11', '2026-12'])
    expect(forecastNextMonth(m, '2026-12')).toEqual({ value_usd: 600, basis: ['2026-10', '2026-11'] })
    expect(forecastNextMonth(m.slice(0, 1), '2026-12')).toBeNull()
  })

  it('summarises lead sources, yield and stock plan', () => {
    expect(leadSources([
      { id: '1', contact_id: null, source: 'alibaba', status: 'won', country: null, created_at: '' },
      { id: '2', contact_id: null, source: 'alibaba', status: 'lost', country: null, created_at: '' },
      { id: '3', contact_id: null, source: 'whatsapp', status: 'new', country: null, created_at: '' },
    ])[0]).toEqual({ source: 'alibaba', leads: 2, won: 1, lost: 1, win_pct: 50 })
    expect(yieldByGrade([{ lot_id: 'L', raw_kg: 10, output_kg: 6.5, wastage_kg: 3.5 }], [{ id: 'L', grade: '18-28' }])).toEqual([
      { grade: '18-28', raw_kg: 10, output_kg: 6.5, wastage_kg: 3.5, yield_pct: 65 },
    ])
    const plan = stockPlan([{ variant_id: 'v1', name: 'Wavy 18"', qty: 10 }, { variant_id: 'v2', name: 'Slow', qty: 5 }], new Map([['v1', 30]]))
    expect(plan).toEqual([{ variant_id: 'v1', name: 'Wavy 18"', qty: 10, sold_30d: 30, days_left: 10, suggest: 50 }])
  })
})

describe('buyerSegments', () => {
  it('groups buyers by score, recency, order count and country', () => {
    const mk = (id: string, orders: number, last: string | null, score: 'A' | 'B' | 'C' | 'lead', country: string | null = null) =>
      ({ contact_id: id, name: id, phone: null, country, orders, value_usd: 0, last_order_at: last, score })
    const segs = buyerSegments(
      [mk('a', 4, '2026-11-20', 'A', 'US'), mk('b', 1, '2026-03-01', 'B', 'US'), mk('c', 0, null, 'lead'), mk('d', 1, '2026-11-01', 'B', 'UK')],
      '2026-12-06',
    )
    const get = (k: string) => segs.find((s) => s.key === k)?.contact_ids
    expect(get('top')).toEqual(['a'])
    expect(get('lapsed')).toEqual(['b'])
    expect(get('once')).toEqual(['b', 'd'])
    expect(get('repeat')).toEqual(['a'])
    expect(get('never')).toEqual(['c'])
    expect(get('country:US')).toEqual(['a', 'b'])
  })
})
