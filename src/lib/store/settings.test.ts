import { describe, expect, it } from 'vitest'
import { quoteOrder } from '@/lib/sales/pricing'
import { cleanCustomers, cleanShipping, cleanTax, DEFAULT_SHIPPING, DEFAULT_TAX, finalizeQuote, rateOptions, zoneFor } from './settings'

const base = () => quoteOrder({ items: [{ product: 'straight_1b', length: 16, qty: 2 }], shipping: 'express' })

// What migration 118 writes into every store that existed before it.
const LEGACY = cleanShipping({
  zones: [{ id: 'world', name: 'Worldwide', countries: ['*'], rates: [{ id: 'express', name: 'Express (DHL / FedEx)', kind: 'flat', price: 59, per_kg: 0, min_subtotal: null, max_subtotal: null, free_over: null, days: '5-7 days' }] }],
  processing: '3-4 working days', fee_pct: 7, fee_label: 'Payment fee', volume_discounts: true,
})

describe('store settings: defaults', () => {
  it('give a new store free standard shipping, no fee and no bulk discount', () => {
    const f = finalizeQuote(base(), { shipping: DEFAULT_SHIPPING, tax: DEFAULT_TAX }, { country: 'US' })
    expect(f.shipping).toBe(0)
    expect(f.fee).toBe(0)
    expect(DEFAULT_SHIPPING.volume_discounts).toBe(false)
    expect(f.tax).toBe(0)
    expect(f.dutiesMode).toBe('ddu')
    expect(cleanShipping({})).toEqual(DEFAULT_SHIPPING)
  })
  it('keep stores from before migration 118 on the old checkout exactly ($59 express + 7% fee)', () => {
    const q = base()
    const f = finalizeQuote(q, { shipping: LEGACY, tax: DEFAULT_TAX }, { country: 'US' })
    expect(LEGACY.volume_discounts).toBe(true)
    expect(f.shipping).toBe(59)
    expect(f.fee).toBe(q.fee)
    expect(f.total).toBe(q.total)
  })
})

describe('shipping zones and rates', () => {
  const s = cleanShipping({
    zones: [
      { id: 'us', name: 'USA', countries: ['us', 'XX1'], rates: [
        { id: 'std', name: 'Standard', kind: 'weight', price: 20, per_kg: 5, free_over: 300, days: '7-10 days' },
        { id: 'exp', name: 'Express', kind: 'flat', price: 45, min_subtotal: 100 },
      ] },
      { name: 'Rest', countries: ['*'], rates: [{ name: 'Intl', price: 70 }] },
      { name: 'Empty', countries: [] },
    ],
    pickup: { enabled: true, address: 'Chennai' },
    fee_pct: 3,
  })
  it('cleans input', () => {
    expect(s.zones).toHaveLength(2)
    expect(s.zones[0].countries).toEqual(['US'])
    expect(s.fee_pct).toBe(3)
    expect(zoneFor(s, 'us')?.name).toBe('USA')
    expect(zoneFor(s, 'FR')?.name).toBe('Rest')
  })
  it('prices by weight, value limits, free over, pickup', () => {
    expect(rateOptions(s, 'US', 80, 3).map((r) => [r.id, r.price])).toEqual([['std', 30], ['pickup', 0]])
    expect(rateOptions(s, 'US', 350, 3).map((r) => [r.id, r.price])).toEqual([['std', 0], ['exp', 45], ['pickup', 0]])
    expect(rateOptions(s, 'DE', 80, 1)[0]).toMatchObject({ name: 'Intl', price: 70 })
  })
  it('says when nothing ships there', () => {
    const only = cleanShipping({ zones: [{ name: 'USA', countries: ['US'], rates: [{ name: 'Std', price: 10 }] }] })
    const f = finalizeQuote(base(), { shipping: only, tax: DEFAULT_TAX }, { country: 'FR' })
    expect(f.shipError).toMatch(/do not ship/)
  })
})

describe('taxes and duties', () => {
  it('adds tax, by state, on shipping', () => {
    const t = cleanTax({ enabled: true, on_shipping: true, regions: [{ country: 'US', rate: 5, name: 'Sales tax' }, { country: 'us', state: 'CA', rate: 10, name: 'CA tax' }] })
    const q = base()
    const goods = q.subtotal - q.discount
    const f = finalizeQuote(q, { shipping: LEGACY, tax: t }, { country: 'US', state: 'ca' })
    expect(f.taxName).toBe('CA tax')
    expect(f.tax).toBe(Math.round((goods + 59) * 10) / 100)
    expect(f.total).toBeCloseTo((goods + 59 + f.tax) * 1.07, 1)
  })
  it('works out tax already inside prices without adding it', () => {
    const t = cleanTax({ enabled: true, prices_include: true, regions: [{ country: 'GB', rate: 20, name: 'VAT' }] })
    const q = base()
    const f = finalizeQuote(q, { shipping: LEGACY, tax: t }, { country: 'GB' })
    expect(f.taxIncluded).toBe(true)
    expect(f.tax).toBeCloseTo((q.subtotal - q.discount) / 6, 1)
    expect(f.total).toBe(q.total)
  })
  it('charges duties at checkout for DDP only', () => {
    const t = cleanTax({ duties: { mode: 'ddp', default_rate: 10, rates: [{ country: 'CA', rate: 5 }] } })
    const q = base()
    const goods = q.subtotal - q.discount
    expect(finalizeQuote(q, { shipping: DEFAULT_SHIPPING, tax: t }, { country: 'CA' }).duties).toBe(Math.round(goods * 5) / 100)
    expect(finalizeQuote(q, { shipping: DEFAULT_SHIPPING, tax: t }, { country: 'AU' }).duties).toBe(Math.round(goods * 10) / 100)
    expect(finalizeQuote(q, { shipping: DEFAULT_SHIPPING, tax: DEFAULT_TAX }, { country: 'AU' }).duties).toBe(0)
  })
  it('customer settings', () => {
    expect(cleanCustomers({ mode: 'required' }).mode).toBe('required')
    expect(cleanCustomers({ mode: 'x' }).mode).toBe('off')
  })
})
