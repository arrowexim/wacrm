import { describe, expect, it } from 'vitest'
import { cartPhone, cartSummary, cartTemplateParams } from './carts'
import { mapWixCart } from '@/lib/channels/wix'

const wix = {
  id: 'c1',
  createdDate: '2026-12-07T11:03:41.302Z',
  status: 'ABANDONED',
  buyerInfo: { email: 'Jaz@Gmail.com' },
  contactDetails: { firstName: 'Jazmine', lastName: 'Smith', phone: '832-820-2950' },
  currency: 'USD',
  totalPrice: { amount: '370.1' },
  checkoutUrl: 'http://www.wixapis.com/ecom/v1/abandoned-checkout/c1/redirect-to-checkout?metasiteId=x',
  lineItems: [{ quantity: 1, productName: { original: 'Raw Wavy 5 Bundle Deal' }, price: { amount: '320.15' }, descriptionLines: [{ plainText: { original: '12/14/16/18/20 Inch | Wavy' } }] }],
}

describe('Wix carts', () => {
  it('maps a Wix abandoned checkout', () => {
    const c = mapWixCart(wix)!
    expect(c).toMatchObject({ id: 'c1', recovered: false, firstName: 'Jazmine', email: 'jaz@gmail.com', total: 370.1, currency: 'USD' })
    expect(c.checkoutUrl?.startsWith('https://')).toBe(true)
    expect(cartSummary(c)).toBe('1 × Raw Wavy 5 Bundle Deal (12/14/16/18/20 Inch | Wavy)')
    expect(mapWixCart({ ...wix, status: 'RECOVERED' })?.recovered).toBe(true)
  })
})

describe('cartPhone', () => {
  it('adds the default country code to 10-digit numbers', () => {
    expect(cartPhone('832-820-2950', '1')).toBe('+18328202950')
    expect(cartPhone('+44 7700 900123', '1')).toBe('+447700900123')
    expect(cartPhone('447700900123', '1')).toBe('+447700900123')
    expect(cartPhone('12345', '1')).toBeNull()
    expect(cartPhone(null, '1')).toBeNull()
  })
})

describe('cartTemplateParams', () => {
  const c = mapWixCart(wix)!
  it('fills only as many params as the template has', () => {
    expect(cartTemplateParams('Hi {{1}}, finish here: {{2}}', c)).toEqual(['Jazmine', c.checkoutUrl])
    expect(cartTemplateParams('Hi {{1}}!', c)).toEqual(['Jazmine'])
    expect(cartTemplateParams('Hello', c)).toEqual([])
  })
})

import { cleanSteps, effectiveSteps, fillText, firstStep, dueAt, storeOrderCart, cartStats } from './carts'

describe('recovery flow', () => {
  it('cleans and sorts steps, max 4', () => {
    const s = cleanSteps([
      { delay_hours: 24, channel: 'email', subject: 'Hi', body: 'x', code: 'save 10%' },
      { delay_hours: 1, channel: 'whatsapp', template: 'cart_reminder' },
      { delay_hours: 48 }, { delay_hours: 72 }, { delay_hours: 96 },
    ])
    expect(s).toHaveLength(4)
    expect(s[0]).toMatchObject({ delay_hours: 1, channel: 'whatsapp', template: 'cart_reminder' })
    expect(s[1]).toMatchObject({ channel: 'email', code: 'SAVE10' })
    expect(cleanSteps('nope')).toEqual([])
  })
  it('falls back to the old single reminder', () => {
    expect(effectiveSteps({ cart_steps: [], cart_template: 't', cart_language: 'en', cart_delay_hours: 2 })).toEqual([
      { delay_hours: 2, channel: 'whatsapp', template: 't', language: 'en', subject: '', body: '', code: '' },
    ])
    expect(effectiveSteps({ cart_steps: [], cart_template: null, cart_language: null, cart_delay_hours: 1 })).toEqual([])
  })
  it('skips steps more than a day overdue', () => {
    const steps = cleanSteps([{ delay_hours: 1 }, { delay_hours: 24 }, { delay_hours: 72 }])
    const now = Date.parse('2026-12-10T12:00:00Z')
    expect(firstStep('2026-12-10T11:30:00Z', steps, now)).toBe(0)
    expect(firstStep('2026-12-08T12:00:00Z', steps, now)).toBe(1)
    expect(firstStep('2026-12-01T12:00:00Z', steps, now)).toBe(3)
    expect(dueAt('2026-12-10T00:00:00Z', steps[1])).toBe('2026-12-11T00:00:00.000Z')
    expect(dueAt('2026-12-10T00:00:00Z', undefined)).toBeNull()
  })
  it('fills email text', () => {
    const v = { name: 'Ana', items: '1 × Wig', total: 'USD 200.00', link: 'https://x', code: 'BACK10', store: 'Shop' }
    expect(fillText('Hi {name}, {items} ({total}) at {store}: {link}\n{code_line}Bye', v)).toBe('Hi Ana, 1 × Wig (USD 200.00) at Shop: https://x\nUse code BACK10 at checkout for a little extra off.\nBye')
    expect(fillText('A\n{code_line}B', { ...v, code: '' })).toBe('A\nB')
  })
  it('maps a website checkout and counts stats', () => {
    const c = storeOrderCart({ id: 'o1', status: 'pending', created_at: '2026-12-10T00:00:00Z', buyer_name: 'Ana Lee', buyer_email: 'A@x.com', buyer_phone: null, currency: 'USD', total: '150', lines: [{ description: 'Wig', qty: 1, unitPrice: 150 }] }, 'https://l')
    expect(c).toMatchObject({ firstName: 'Ana', lastName: 'Lee', email: 'a@x.com', total: 150, recovered: false, checkoutUrl: 'https://l' })
    expect(cartSummary(c)).toBe('1 × Wig')
    expect(cartStats([{ status: 'recovered', total: 100, recovered_total: 120 }, { status: 'reminded', total: 50, recovered_total: null }, { status: 'lost', total: 30, recovered_total: null }])).toEqual({ carts: 3, atRisk: 50, recovered: 1, recoveredValue: 120, reminded: 1, rate: 33.3 })
  })
})
