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
