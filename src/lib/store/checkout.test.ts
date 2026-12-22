import { describe, expect, it } from 'vitest'
import { basketToOrder, cleanBuyer, orderNumber, withVariants, CheckoutError } from './checkout'
import { buildPaypalOrder } from './paypal'
import { quoteOrder } from '@/lib/sales/pricing'

describe('basketToOrder', () => {
  it('turns basket keys into priced order items and merges repeats', () => {
    const o = basketToOrder([{ key: 'straight_1b:16', qty: 2 }, { key: 'straight_1b:16', qty: 1 }, { key: 'sample_kit', qty: 1 }], 'express')
    expect(o.items).toEqual([{ product: 'straight_1b', length: 16, qty: 3 }, { product: 'sample_kit', qty: 1 }])
  })
  it('keeps catalog variants for the server to price', () => {
    const id = '0b6f3c1e-1111-4222-8333-944455556666'
    expect(basketToOrder([{ key: `cat:${id}`, qty: 1 }], 'standard').items[0]).toEqual({ product: 'catalog', variant_id: id, qty: 1 })
  })
  it('refuses unknown products, bad quantities and empty baskets', () => {
    expect(() => basketToOrder([], 'express')).toThrow(CheckoutError)
    expect(() => basketToOrder([{ key: 'straight_1b:17', qty: 1 }], 'express')).toThrow(CheckoutError)
    expect(() => basketToOrder([{ key: 'straight_1b:16', qty: 0 }], 'express')).toThrow(CheckoutError)
    expect(() => basketToOrder([{ key: 'cat:nope', qty: 1 }], 'express')).toThrow(CheckoutError)
    expect(() => basketToOrder([{ key: 'straight_1b:16', qty: 1 }], 'air')).toThrow(CheckoutError)
  })
})

describe('withVariants', () => {
  it('puts the option on catalog lines only, next to the right line', () => {
    const id = '0B6F3C1E-1111-4222-8333-944455556666'
    const order = basketToOrder([{ key: 'straight_1b:16', qty: 1 }, { key: `cat:${id}`, qty: 3 }], 'express')
    order.items[1].catalog = { label: 'Mug', unitPrice: 26, units: 1 }
    const lines = withVariants(quoteOrder(order).lines, order.items)
    expect(lines[0]).not.toHaveProperty('variantId')
    expect(lines[1]).toMatchObject({ description: 'Mug', qty: 3, variantId: id.toLowerCase() })
    expect(() => withVariants(lines, [])).toThrow()
  })
})

describe('cleanBuyer', () => {
  const ok = { name: 'Ada Obi', email: 'Ada@Example.com', country: 'ng', line1: '12 Marina Rd', city: 'Lagos' }
  it('accepts a complete address', () => {
    const b = cleanBuyer(ok)
    expect(b.email).toBe('ada@example.com')
    expect(b.shipTo.country).toBe('NG')
  })
  it('asks for missing details', () => {
    expect(() => cleanBuyer({ ...ok, email: 'x' })).toThrow(/email/)
    expect(() => cleanBuyer({ ...ok, country: 'ZZ' })).toThrow(/country/)
    expect(() => cleanBuyer({ ...ok, line1: '' })).toThrow(/street/)
  })
})

describe('buildPaypalOrder', () => {
  it('adds up to the quote total to the cent, with discount, shipping and fee', () => {
    const q = quoteOrder({ items: [{ product: 'wavy_1b', length: 18, qty: 7 }, { product: 'curly_1b', length: 22, qty: 5 }], shipping: 'express' })
    expect(q.discount).toBeGreaterThan(0)
    const body = buildPaypalOrder(q, { reference: 'W2612-ABCD', brand: 'ARROW EXIM', returnUrl: 'https://x/r', cancelUrl: 'https://x/c' })
    const u = body.purchase_units[0]
    expect(u.amount.value).toBe(q.total.toFixed(2))
    const b = u.amount.breakdown
    const sum = Number(b.item_total.value) - Number(b.discount?.value ?? 0) + Number(b.shipping.value) + Number(b.handling.value)
    expect(sum.toFixed(2)).toBe(q.total.toFixed(2))
  })
})

describe('orderNumber', () => {
  it('is short and readable', () => {
    expect(orderNumber(new Date('2026-12-13T00:00:00Z'))).toMatch(/^W2612-[2-9A-Z]{4}$/)
  })
})
