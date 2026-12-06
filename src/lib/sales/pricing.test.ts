import { describe, expect, it } from 'vitest'
import { QuoteError, quoteOrder, shippingCost, volumeDiscountPct, formatQuote } from './pricing'

describe('volumeDiscountPct', () => {
  it('follows the ladder', () => {
    expect([1, 9, 10, 24, 25, 49, 50, 99, 100].map(volumeDiscountPct)).toEqual([0, 0, 3, 3, 6, 6, 10, 10, 15])
  })
})

describe('shippingCost', () => {
  it('charges per started kg', () => {
    expect(shippingCost('standard', 1)).toEqual({ kg: 1, cost: 29 })
    expect(shippingCost('standard', 20)).toEqual({ kg: 2, cost: 34 })
    expect(shippingCost('express', 20)).toEqual({ kg: 2, cost: 69 })
    expect(shippingCost('express', 21)).toEqual({ kg: 3, cost: 79 })
  })
})

describe('quoteOrder', () => {
  it('prices 20 x 18" wavy, express (matches the playground test)', () => {
    const q = quoteOrder({ items: [{ product: 'wavy_1b', length: 18, qty: 20 }], shipping: 'express' })
    expect(q.subtotal).toBe(1700)
    expect(q.discountPct).toBe(3)
    expect(q.discount).toBe(51)
    expect(q.shipping).toBe(69)
    expect(q.fee).toBe(120.26) // 7% of (1649 + 69)
    expect(q.total).toBe(1838.26)
  })

  it('prices a small retail order with no discount', () => {
    const q = quoteOrder({ items: [{ product: 'straight_1b', length: 18, qty: 3 }], shipping: 'standard' })
    expect(q.subtotal).toBe(240)
    expect(q.discount).toBe(0)
    expect(q.shipping).toBe(29)
    expect(q.total).toBe(287.83)
  })

  it('prices the sample kit without volume discount', () => {
    const q = quoteOrder({ items: [{ product: 'sample_kit', qty: 1 }], shipping: 'express' })
    expect(q.subtotal).toBe(199)
    expect(q.discount).toBe(0)
    expect(q.total).toBe(276.06) // (199 + 59) * 1.07
  })

  it('rejects unknown products, lengths and quantities', () => {
    expect(() => quoteOrder({ items: [{ product: 'wig', length: 18, qty: 1 }], shipping: 'express' })).toThrow(QuoteError)
    expect(() => quoteOrder({ items: [{ product: 'wavy_1b', length: 32, qty: 1 }], shipping: 'express' })).toThrow(QuoteError)
    expect(() => quoteOrder({ items: [{ product: 'wavy_1b', length: 18, qty: 0 }], shipping: 'express' })).toThrow(QuoteError)
    expect(() => quoteOrder({ items: [], shipping: 'express' })).toThrow(QuoteError)
  })

  it('formats a readable breakdown', () => {
    const text = formatQuote(quoteOrder({ items: [{ product: 'wavy_1b', length: 18, qty: 20 }], shipping: 'express' }))
    expect(text).toContain('Total: $1838.26 USD')
    expect(text).toContain('Volume discount 3%')
  })
})
