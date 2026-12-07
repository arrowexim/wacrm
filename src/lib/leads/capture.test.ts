import { describe, expect, it } from 'vitest'
import { cleanEmail, cleanPhone, parseSubmission, priceRequest, requestSummary, type PriceVariant } from './capture'
import { leadReport } from './report'
import { buildOfferInvoice, offerTotal } from '@/lib/sales/payment-link'

const V1 = '11111111-1111-1111-1111-111111111111'
const V2 = '22222222-2222-2222-2222-222222222222'

describe('contact details', () => {
  it('cleans phones to +digits and rejects partial numbers', () => {
    expect(cleanPhone('+1 (555) 123-4567')).toBe('+15551234567')
    expect(cleanPhone('0044 7700 900123')).toBe('+447700900123')
    expect(cleanPhone('919884111108')).toBe('+919884111108')
    expect(cleanPhone('12')).toBeNull()
    expect(cleanEmail(' Ama@Shop.com ')).toBe('ama@shop.com')
    expect(cleanEmail('ama@')).toBeNull()
  })
})

describe('parseSubmission', () => {
  it('needs a name and a way to reply', () => {
    expect(parseSubmission({ phone: '+15551234567' })).toMatchObject({ ok: false, error: expect.stringMatching(/name/) })
    expect(parseSubmission({ name: 'Ama' })).toMatchObject({ ok: false, error: expect.stringMatching(/WhatsApp number or an email/) })
    expect(parseSubmission({ name: 'Ama', phone: '555' })).toMatchObject({ ok: false, error: expect.stringMatching(/country code/) })
  })
  it('treats a filled honeypot as a bot', () => {
    expect(parseSubmission({ name: 'x', email: 'a@b.co', website: 'spam.com' })).toMatchObject({ ok: false, bot: true })
  })
  it('keeps only valid items', () => {
    const r = parseSubmission({ name: 'Ama', email: 'a@b.co', items: [{ variantId: V1, qty: 3 }, { variantId: 'x', qty: 1 }, { variantId: V2, qty: 0 }] })
    expect(r.ok && r.value.items).toEqual([{ variantId: V1, qty: 3 }])
  })
})

describe('priceRequest', () => {
  const variants: PriceVariant[] = [
    { id: V1, name: '16"', price: 65, product: { name: 'Wavy bundle', price: null, price_currency: 'USD', active: true } },
    { id: V2, name: 'Default', price: null, product: { name: 'Sample kit', price: 199, price_currency: 'USD', active: true } },
  ]
  it('prices lines from the catalogue and falls back to the product price', () => {
    const r = priceRequest([{ variantId: V1, qty: 3 }, { variantId: V2, qty: 1 }], variants)
    expect(r.total).toBe(394)
    expect(r.lines.map((l) => l.label)).toEqual(['Wavy bundle - 16"', 'Sample kit'])
    expect(requestSummary(r.lines)).toBe('3 × Wavy bundle - 16", 1 × Sample kit')
  })
  it('drops unknown or inactive options', () => {
    const r = priceRequest([{ variantId: V1, qty: 1 }], [{ ...variants[0], product: { ...variants[0].product, active: false } }])
    expect(r.lines).toHaveLength(0)
  })
})

describe('offers', () => {
  it('totals goods - discount + shipping', () => {
    expect(offerTotal({ lines: [{ name: 'a', qty: 2, price: 10.5 }], shipping: 5, discount: 1 })).toBe(25)
  })
  it('builds a PayPal invoice in the chosen currency', () => {
    const inv = buildOfferInvoice({ lines: [{ name: 'Item', qty: 2, price: 10 }], shipping: 0, discount: 0, currency: 'EUR', business: 'Shop', note: 'n' })
    expect(inv.detail.currency_code).toBe('EUR')
    expect(inv.items[0]).toMatchObject({ quantity: '2', unit_amount: { currency_code: 'EUR', value: '10.00' } })
    expect(inv.amount.breakdown).toEqual({})
  })
})

describe('leadReport', () => {
  it('groups by source detail and country with win rates', () => {
    const r = leadReport([
      { source: 'website', source_detail: 'Get-a-quote page', country: 'US', status: 'won', value: 300, currency: 'USD' },
      { source: 'website', source_detail: 'Get-a-quote page', country: 'US', status: 'new', value: null, currency: null },
      { source: 'whatsapp', source_detail: null, country: null, status: 'lost', value: null, currency: null },
    ])
    expect(r.totals).toMatchObject({ leads: 3, won: 1, lost: 1, open: 1, wonValue: 300, conversion: 33.3 })
    expect(r.bySource[0]).toMatchObject({ key: 'Get-a-quote page', leads: 2, won: 1, conversion: 50 })
    expect(r.bySource[1].key).toBe('WhatsApp')
    expect(r.byCountry.map((x) => x.key)).toEqual(['US', 'Unknown'])
  })
})
