import { describe, expect, it } from 'vitest'
import { applyWholesale, cleanApplication, cleanWholesaleSettings, publicStatus, quoteRequestMessage, type WholesaleRow } from './wholesale'
import { SAMPLE_KIT, type Quote } from '@/lib/sales/pricing'

const quote = (discountPct = 0): Quote => ({
  lines: [
    { description: 'Wavy, 18"', qty: 4, unitPrice: 85, lineTotal: 340 },
    { description: SAMPLE_KIT.label, qty: 1, unitPrice: 199, lineTotal: 199 },
  ],
  pieces: 7, subtotal: 539, discountPct, discount: discountPct ? 340 * discountPct / 100 : 0,
  shippingMethod: 'express', weightKg: 1, shipping: 59, feePct: 7, fee: 0, total: 0,
})

describe('applyWholesale', () => {
  it('takes the trade % off items but not the sample kit, and redoes fee and total', () => {
    const q = applyWholesale(quote(), 10)
    expect(q.discountPct).toBe(10)
    expect(q.discount).toBe(34)
    expect(q.fee).toBe(Math.round((539 - 34 + 59) * 7) / 100)
    expect(q.total).toBe(Math.round((539 - 34 + 59 + q.fee) * 100) / 100)
    expect(q.wholesale).toBe(true)
  })
  it('keeps a bigger volume discount', () => {
    const q = applyWholesale(quote(15), 10)
    expect(q.discountPct).toBe(15)
    expect(q.wholesale).toBeUndefined()
  })
})

describe('cleanApplication', () => {
  it('needs a business name and country', () => {
    expect(cleanApplication({ country: 'US' }).ok).toBe(false)
    expect(cleanApplication({ company: 'Glow Salon' }).ok).toBe(false)
  })
  it('cleans the website and type', () => {
    const r = cleanApplication({ company: ' Glow  Salon ', country: 'United States', website: 'glow.com', business_type: 'Hacker' })
    expect(r.ok && r.value).toMatchObject({ company: 'Glow Salon', website: 'https://glow.com', business_type: 'Other' })
  })
  it('rejects a bad WhatsApp number', () => {
    expect(cleanApplication({ company: 'A', country: 'UK', whatsapp: 'call me' }).ok).toBe(false)
  })
})

describe('publicStatus', () => {
  const row = { status: 'pending', discount_pct: 12, company: 'Glow' } as WholesaleRow
  it('shows the discount only once approved', () => {
    expect(publicStatus(row).discount).toBe(0)
    expect(publicStatus({ ...row, status: 'approved' }).discount).toBe(12)
    expect(publicStatus(null).status).toBe('none')
  })
})

describe('settings', () => {
  it('defaults off and caps the discount', () => {
    expect(cleanWholesaleSettings(null).on).toBe(false)
    expect(cleanWholesaleSettings({ on: true, discount: 500 }).discount).toBe(90)
  })
})

it('writes the quote request the owner reads', () => {
  const m = quoteRequestMessage({ sample: true, privateLabel: true, packaging: 'Satin bags', note: 'Ship to Lagos', lines: ['10 × Wavy - 18"'] })
  expect(m).toContain('Wants samples first')
  expect(m).toContain('private-label')
  expect(m).toContain('10 × Wavy - 18"')
})
