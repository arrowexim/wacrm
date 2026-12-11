import { afterEach, describe, expect, it } from 'vitest'
import { quoteOrder } from './pricing'
import { buildPaypalInvoice, buildWixPaymentLink, createPaymentLink } from './payment-link'

const cents = (s: string) => Math.round(Number(s) * 100)

describe('payment link builders', () => {
  const orders = [
    { items: [{ product: 'wavy_1b', length: 18, qty: 20 }], shipping: 'express' as const },
    { items: [{ product: 'curly_613', length: 26, qty: 7 }, { product: 'straight_1b', length: 14, qty: 30 }], shipping: 'standard' as const },
    { items: [{ product: 'sample_kit', qty: 1 }, { product: 'grey_wavy', length: 20, qty: 12 }], shipping: 'express' as const },
  ]

  it.each(orders)('Wix link adds up to the quote total', (order) => {
    const q = quoteOrder(order)
    const items = buildWixPaymentLink(q, 't').paymentLink.ecomPaymentLink.lineItems
    const total = items.reduce((s, li) => s + cents(li.customItem.price) * li.customItem.quantity, 0)
    expect(total).toBe(Math.round(q.total * 100))
  })

  it.each(orders)('PayPal invoice adds up to the quote total', (order) => {
    const q = quoteOrder(order)
    const inv = buildPaypalInvoice(q, 'n')
    const items = inv.items.reduce((s, i) => s + cents(i.unit_amount.value) * Number(i.quantity), 0)
    const discount = 'discount' in inv.amount.breakdown ? cents(inv.amount.breakdown.discount!.invoice_discount.amount.value) : 0
    const shipping = cents(inv.amount.breakdown.shipping.amount.value)
    expect(items - discount + shipping).toBe(Math.round(q.total * 100))
  })

  it('addresses the PayPal invoice to the buyer when we have their email', () => {
    const q = quoteOrder(orders[0])
    expect(buildPaypalInvoice(q, 'n', 'buyer@example.com')).toMatchObject({ primary_recipients: [{ billing_info: { email_address: 'buyer@example.com' } }] })
    expect(buildPaypalInvoice(q, 'n')).not.toHaveProperty('primary_recipients')
  })
})

describe('createPaymentLink', () => {
  const saved = { ...process.env }
  afterEach(() => {
    process.env = { ...saved }
  })

  it('returns null with reasons when nothing is configured', async () => {
    delete process.env.PAYPAL_CLIENT_ID
    delete process.env.PAYPAL_CLIENT_SECRET
    delete process.env.WIX_API_KEY
    delete process.env.WIX_SITE_ID
    const q = quoteOrder({ items: [{ product: 'wavy_1b', length: 18, qty: 2 }], shipping: 'express' })
    const r = await createPaymentLink(q, { title: 't', note: 'n' })
    expect(r.result).toBeNull()
    expect(r.errors).toEqual(['PayPal not configured', 'Wix not configured'])
  })
})
