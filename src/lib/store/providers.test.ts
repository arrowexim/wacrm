import { describe, expect, it, vi, afterEach } from 'vitest'
import { chargeIn, checkRazorpayKeys, checkStripeKey, createStripeSession, getRazorpayLink, ProviderError } from './providers'

afterEach(() => vi.unstubAllGlobals())

describe('chargeIn', () => {
  it('charges US dollars as they are', () => {
    expect(chargeIn(12.345, 'USD', [])).toEqual({ currency: 'USD', amount: 12.35 })
  })
  it('converts with the store rate for another currency', () => {
    expect(chargeIn(10, 'INR', [{ code: 'INR', rate: 92.67 }])).toEqual({ currency: 'INR', amount: 926.7 })
  })
  it('refuses a currency the store has no rate for', () => {
    expect(() => chargeIn(10, 'INR', [])).toThrow(ProviderError)
  })
})

describe('key checks', () => {
  it('reject keys of the wrong shape before calling out', async () => {
    const f = vi.fn()
    vi.stubGlobal('fetch', f)
    await expect(checkStripeKey('pk_live_abc')).rejects.toThrow(/secret key/)
    await expect(checkRazorpayKeys({ keyId: 'abc', secret: 'x' })).rejects.toThrow(/Key ID/)
    expect(f).not.toHaveBeenCalled()
  })
})

describe('Stripe session', () => {
  it('asks for exactly the order total in cents', async () => {
    const f = vi.fn(async () => new Response(JSON.stringify({ id: 'cs_1', url: 'https://checkout.stripe.com/x' }), { status: 200 }))
    vi.stubGlobal('fetch', f)
    const s = await createStripeSession('sk_test_1234567890ab', { total: 104.5, currency: 'USD', reference: 'W2612-AB', brand: 'Shop', email: 'a@b.co', successUrl: 'https://s/r', cancelUrl: 'https://s/c' })
    expect(s.url).toContain('stripe.com')
    const body = String((f.mock.calls[0] as unknown[])[1] && ((f.mock.calls[0] as unknown[])[1] as RequestInit).body)
    expect(body).toContain(encodeURIComponent('line_items[0][price_data][unit_amount]') + '=10450')
    expect(body).toContain(encodeURIComponent('line_items[0][price_data][currency]') + '=usd')
  })
})

describe('Razorpay link status', () => {
  it('reads paid amount in the main unit', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ status: 'paid', amount_paid: 92670, currency: 'INR', reference_id: 'W1' }), { status: 200 })))
    expect(await getRazorpayLink({ keyId: 'rzp_test_abcdefgh', secret: 's' }, 'plink_1')).toEqual({ paid: true, cancelled: false, amount: 926.7, currency: 'INR', reference: 'W1' })
  })
})
