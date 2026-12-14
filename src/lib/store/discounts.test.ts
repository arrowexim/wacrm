import { describe, expect, it } from 'vitest'
import { applyCode, cleanCode, codeProblem, type Discount } from './discounts'
import { quoteOrder } from '@/lib/sales/pricing'
import { buildPaypalOrder } from './paypal'

const d: Discount = { id: '1', code: 'SAVE10', kind: 'percent', value: 10, min_subtotal: 0, usage_limit: null, used_count: 0, starts_at: null, ends_at: null, active: true }

describe('discount codes', () => {
  it('takes the code off the goods and works the fee out again', () => {
    const q = quoteOrder({ items: [{ product: 'straight_1b', length: 16, qty: 2 }], shipping: 'express' })
    const c = applyCode(q, d)
    expect(c.codeDiscount).toBe(13)
    expect(c.discount).toBe(13)
    expect(c.total).toBeLessThan(q.total)
    expect(c.total).toBe(Math.round((c.subtotal - c.discount + c.shipping + c.fee) * 100) / 100)
    const body = buildPaypalOrder(c, { reference: 'W1', brand: 'B', returnUrl: 'https://x', cancelUrl: 'https://y' })
    expect(body.purchase_units[0].amount.value).toBe(c.total.toFixed(2))
  })
  it('never takes off more than the goods', () => {
    const q = quoteOrder({ items: [{ product: 'straight_1b', length: 10, qty: 1 }], shipping: 'standard' })
    expect(applyCode(q, { ...d, kind: 'amount', value: 500 }).codeDiscount).toBe(37)
  })
  it('says why a code cannot be used', () => {
    expect(codeProblem(null, 100)).toMatch(/valid/)
    expect(codeProblem({ ...d, ends_at: '2000-01-01T00:00:00Z' }, 100)).toMatch(/expired/)
    expect(codeProblem({ ...d, usage_limit: 1, used_count: 1 }, 100)).toMatch(/used up/)
    expect(codeProblem({ ...d, min_subtotal: 250 }, 100)).toMatch(/at least/)
    expect(codeProblem(d, 100)).toBeNull()
    expect(cleanCode(' save 10 ')).toBe('SAVE10')
  })
})
