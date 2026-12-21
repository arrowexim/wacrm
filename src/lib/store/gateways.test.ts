import { afterEach, describe, expect, it, vi } from 'vitest'
import { checkSecretShape, createGatewayPayment, getGatewayPayment, isTestKey, GATEWAY_IDS, GATEWAYS } from './gateways'

const order = { amount: 12.5, currency: 'EUR', reference: 'OB-1001', brand: 'Shop', name: 'Ana', email: 'ana@example.com', phone: '+91 98765 43210', returnUrl: 'https://orchidbird.com/c/x/checkout/return?o=1' }
const reply = (status: number, body: unknown) => vi.fn().mockImplementation(async () => new Response(JSON.stringify(body), { status }))

afterEach(() => vi.unstubAllGlobals())

describe('gateways', () => {
  it('know test keys and reject wrong key shapes', () => {
    expect(isTestKey('mollie', 'test_abc')).toBe(true)
    expect(isTestKey('paystack', 'sk_live_abc')).toBe(false)
    expect(isTestKey('flutterwave', 'FLWSECK_TEST-abc-X')).toBe(true)
    expect(isTestKey('cashfree', 'cfsk_ma_test_abc')).toBe(true)
    expect(() => checkSecretShape('mollie', { keyId: null, secret: 'sk_live_nope' })).toThrow(/Mollie/)
    expect(() => checkSecretShape('cashfree', { keyId: null, secret: 'cfsk_ma_prod_abcdefghijk' })).toThrow(/App ID/)
    expect(() => checkSecretShape('paystack', { keyId: null, secret: 'sk_test_abcdefghijkl' })).not.toThrow()
    for (const id of GATEWAY_IDS) expect(GATEWAYS[id].currencies).toContain(GATEWAYS[id].defaultCurrency)
  })

  it('Mollie: opens a payment for the exact amount and reads it back', async () => {
    const f = reply(201, { id: 'tr_1', _links: { checkout: { href: 'https://mollie.com/pay/tr_1' } } })
    vi.stubGlobal('fetch', f)
    const p = await createGatewayPayment('mollie', { keyId: null, secret: 'test_x' }, order)
    expect(p).toEqual({ id: 'tr_1', url: 'https://mollie.com/pay/tr_1' })
    expect(JSON.parse(f.mock.calls[0][1].body).amount).toEqual({ currency: 'EUR', value: '12.50' })
    vi.stubGlobal('fetch', reply(200, { status: 'paid', amount: { value: '12.50', currency: 'EUR' } }))
    expect(await getGatewayPayment('mollie', { keyId: null, secret: 'test_x' }, 'tr_1')).toEqual({ paid: true, cancelled: false, amount: 12.5, currency: 'EUR' })
  })

  it('Paystack: charges in minor units and converts back', async () => {
    const f = reply(200, { data: { authorization_url: 'https://checkout.paystack.com/a', reference: 'OB-1001-x' } })
    vi.stubGlobal('fetch', f)
    await createGatewayPayment('paystack', { keyId: null, secret: 'sk_test_x' }, { ...order, currency: 'NGN', amount: 15000 })
    expect(JSON.parse(f.mock.calls[0][1].body).amount).toBe(1500000)
    vi.stubGlobal('fetch', reply(200, { data: { status: 'success', amount: 1500000, currency: 'NGN' } }))
    expect((await getGatewayPayment('paystack', { keyId: null, secret: 'sk_test_x' }, 'OB-1001-x')).amount).toBe(15000)
  })

  it('Flutterwave: nothing found yet means not paid', async () => {
    vi.stubGlobal('fetch', reply(400, { status: 'error', message: 'No transaction was found for this id' }))
    expect(await getGatewayPayment('flutterwave', { keyId: null, secret: 'FLWSECK_TEST-x-X' }, 'r')).toEqual({ paid: false, cancelled: false, amount: null, currency: null })
  })

  it('Cashfree: uses the sandbox for test keys and needs a phone', async () => {
    const f = reply(200, { link_url: 'https://payments-test.cashfree.com/links/1', link_id: 'L1' })
    vi.stubGlobal('fetch', f)
    await createGatewayPayment('cashfree', { keyId: 'app1', secret: 'cfsk_ma_test_x' }, { ...order, currency: 'INR' })
    expect(String(f.mock.calls[0][0])).toContain('sandbox.cashfree.com/pg/links')
    expect(JSON.parse(f.mock.calls[0][1].body).customer_details.customer_phone).toBe('9876543210')
    await expect(createGatewayPayment('cashfree', { keyId: 'app1', secret: 'cfsk_ma_test_x' }, { ...order, phone: null })).rejects.toThrow(/phone/)
    vi.stubGlobal('fetch', reply(200, { link_status: 'EXPIRED' }))
    expect((await getGatewayPayment('cashfree', { keyId: 'app1', secret: 'cfsk_ma_test_x' }, 'L1')).cancelled).toBe(true)
  })

  it('a gateway error is shown in plain words', async () => {
    vi.stubGlobal('fetch', reply(401, { detail: 'Invalid API key' }))
    await expect(createGatewayPayment('mollie', { keyId: null, secret: 'test_x' }, order)).rejects.toThrow('Mollie: Invalid API key')
  })

  it('Square: an order with a tender and nothing due is paid', async () => {
    vi.stubGlobal('fetch', reply(200, { order: { state: 'OPEN', tenders: [{ id: 't' }], total_money: { amount: 1250, currency: 'GBP' }, net_amount_due_money: { amount: 0 } } }))
    expect(await getGatewayPayment('square', { keyId: 'L1', secret: 'x', env: 'test' }, 'o1')).toEqual({ paid: true, cancelled: false, amount: 12.5, currency: 'GBP' })
  })

  it('Adyen: test platform without a prefix, live with one', async () => {
    const f = reply(201, { id: 'PL1', url: 'https://test.adyen.link/PL1' })
    vi.stubGlobal('fetch', f)
    await createGatewayPayment('adyen', { keyId: 'Shop', secret: 'x'.repeat(30) }, order)
    expect(String(f.mock.calls[0][0])).toBe('https://checkout-test.adyen.com/v71/paymentLinks')
    await createGatewayPayment('adyen', { keyId: 'Shop', secret: 'x'.repeat(30), extra: 'abc123-shop' }, order)
    expect(String(f.mock.calls[1][0])).toContain('abc123-shop-checkout-live.adyenpayments.com')
    expect(isTestKey('adyen', 'k', { extra: null })).toBe(true)
  })

  it('Checkout.com: charges minor units with the processing channel', async () => {
    const f = reply(201, { id: 'hpp_1', _links: { redirect: { href: 'https://pay.checkout.com/page/hpp_1' } } })
    vi.stubGlobal('fetch', f)
    await createGatewayPayment('checkoutcom', { keyId: 'pc_abcdefghijk', secret: 'sk_sbox_abcdefghijk' }, { ...order, country: 'de' })
    const b = JSON.parse(f.mock.calls[0][1].body)
    expect([b.amount, b.processing_channel_id, b.billing.address.country]).toEqual([1250, 'pc_abcdefghijk', 'DE'])
    expect(String(f.mock.calls[0][0])).toContain('api.sandbox.checkout.com')
  })
})
