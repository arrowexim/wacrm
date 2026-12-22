import { describe, expect, it } from 'vitest'
import { buyerInfo, payBrands, shippingPageBody } from './buyer-info'
import { cleanShipping } from '@/lib/store/settings'

describe('buyer info', () => {
  it('names the brands a store really takes', () => {
    expect(payBrands(['paypal'])).toEqual(['Visa', 'Mastercard', 'Amex', 'PayPal'])
    expect(payBrands(['paypal', 'sezzle'])).toContain('Sezzle')
    expect(payBrands([])).toEqual([])
  })
  it('builds shipping lines and a shipping page from settings', () => {
    const sh = cleanShipping({ processing: '48-72 working hours', fee_pct: 6, fee_label: 'Payment fee', volume_discounts: true, zones: [{ name: 'Worldwide', countries: ['*'], rates: [{ name: 'Express (DHL / FedEx)', kind: 'weight', price: 59, per_kg: 10, days: '3-5 days' }] }] })
    const b = buyerInfo(sh, ['paypal'])
    expect(b.rates[0]).toMatchObject({ name: 'Express (DHL / FedEx)', from: 59, perKg: 10, days: '3-5 days' })
    expect(b.bulk[0]).toEqual({ min: 10, pct: 3 })
    const page = shippingPageBody(b)
    expect(page).toContain('48-72 working hours')
    expect(page).toContain('$59 for the first kg, then $10 for each extra kg, 3-5 days')
    expect(page).toContain('payment fee of 6%')
  })
})

describe('product addresses', async () => {
  const { productSlug, findProduct } = await import('./data')
  const p = { id: 'c8f81de3-d5e4-4de8-81ce-4532dea7fc68', name: '100% Natural Curly Bulk Human Hair for Braiding (10 Inch)' }
  it('reads like the product and still finds it', () => {
    expect(productSlug(p)).toBe('100-natural-curly-bulk-human-hair-for-braiding-10-inch-c8f81de3')
    expect(findProduct([p], productSlug(p))).toBe(p)
    expect(findProduct([p], p.id)).toBe(p)
    expect(findProduct([p], 'something-else-00000000')).toBeUndefined()
  })
})
