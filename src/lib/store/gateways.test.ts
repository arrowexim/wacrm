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

describe('PayGlocal', async () => {
  const { generateKeyPairSync, createPublicKey, createHash, verify } = await import('node:crypto')
  const { pglKey, pglToken, pglReturn } = await import('./gateways')
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
  const pem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString()
  const creds = { keyId: 'arrowexim1', secret: pem.replace(/\n/g, ''), extra: 'kid-123', env: 'test' as const }

  it('reads a key pasted on one line, and refuses anything else', () => {
    expect(pglKey(creds.secret)).toContain('\n')
    expect(pglKey('not a key')).toBeNull()
    expect(() => checkSecretShape('payglocal', creds)).not.toThrow()
    expect(() => checkSecretShape('payglocal', { ...creds, extra: null })).toThrow(/PayGlocal/)
    expect(isTestKey('payglocal', creds.secret, creds)).toBe(true)
    expect(() => checkSecretShape('payglocal', { keyId: 'arrowexim1', secret: 'glk_abcdefghijklmnop1234', extra: null })).not.toThrow()
  })

  it('an API key goes in x-gl-auth, unsigned', async () => {
    const f = reply(200, { gid: 'gl-2', data: { redirectUrl: 'https://pay.payglocal.in/y' } })
    vi.stubGlobal('fetch', f)
    await createGatewayPayment('payglocal', { keyId: 'arrowexim1', secret: 'glk_abcdefghijklmnop1234', extra: null, env: 'live' }, { ...order, currency: 'USD' })
    expect(String(f.mock.calls[0][0])).toBe('https://api.payglocal.in/gl/v1/payments/initiate/paycollect')
    expect(f.mock.calls[0][1].headers['x-gl-auth']).toBe('glk_abcdefghijklmnop1234')
    expect(f.mock.calls[0][1].headers['x-gl-token-external']).toBeUndefined()
  })

  it('signs the SHA-256 of the exact body, RS256, as their sample client does', () => {
    const body = '{"a":1}'
    const t = pglToken(creds, body, 1700000000000)
    const [h, p, sig] = t.split('.')
    const header = JSON.parse(Buffer.from(h, 'base64url').toString())
    expect(header).toMatchObject({ alg: 'RS256', kid: 'kid-123', 'x-gl-merchantId': 'arrowexim1', 'is-digested': 'true' })
    const payload = JSON.parse(Buffer.from(p, 'base64url').toString())
    expect(payload.digest).toBe(createHash('sha256').update(body).digest('base64'))
    expect(verify('sha256', Buffer.from(`${h}.${p}`), createPublicKey(privateKey), Buffer.from(sig, 'base64url'))).toBe(true)
  })

  it('opens PayCollect on the UAT host and reads the status', async () => {
    const f = reply(200, { gid: 'gl-1', data: { redirectUrl: 'https://pay.uat.payglocal.in/x' } })
    vi.stubGlobal('fetch', f)
    expect(await createGatewayPayment('payglocal', creds, { ...order, currency: 'USD', name: 'Ana Maria Lopez', country: 'US' })).toEqual({ id: 'gl-1', url: 'https://pay.uat.payglocal.in/x' })
    expect(String(f.mock.calls[0][0])).toBe('https://api.uat.payglocal.in/gl/v1/payments/initiate/paycollect')
    const sent = JSON.parse(f.mock.calls[0][1].body)
    expect(sent.paymentData).toMatchObject({ totalAmount: '12.50', txnCurrency: 'USD', billingData: { firstName: 'Ana', lastName: 'Maria Lopez', addressCountry: 'US' } })
    expect(sent.merchantCallbackURL).toBe('https://orchidbird.com/api/public/pay-return?to=%2Fc%2Fx%2Fcheckout%2Freturn%3Fo%3D1')
    expect(f.mock.calls[0][1].headers['x-gl-merchantid']).toBe('arrowexim1')
    vi.stubGlobal('fetch', reply(200, { data: { status: 'SENT_FOR_CAPTURE', totalAmount: '12.50', txnCurrency: 'USD' } }))
    expect(await getGatewayPayment('payglocal', creds, 'gl-1')).toEqual({ paid: true, cancelled: false, amount: 12.5, currency: 'USD' })
    vi.stubGlobal('fetch', reply(200, { data: { status: 'ISSUER_DECLINE' } }))
    expect((await getGatewayPayment('payglocal', creds, 'gl-1')).cancelled).toBe(true)
    expect(pglReturn('https://shop.example/c/t/checkout/return?o=9')).toContain('/api/public/pay-return?to=')
  })
})

describe('PingPong', async () => {
  const { createHash } = await import('node:crypto')
  const { ppEnvelope } = await import('./gateways')
  const creds = { keyId: '2018092714313010016', secret: 'salt123ABC', extra: '2018092714313010016291', env: 'test' as const }

  it('signs salt + sorted key=value pairs, upper-case SHA-256', () => {
    const e = ppEnvelope(creds, { a: '1' })
    const canonical = `accId=${creds.extra}&bizContent={"a":"1"}&clientId=${creds.keyId}&signType=SHA256&version=1.0`
    expect(e.sign).toBe(createHash('sha256').update('salt123ABC' + canonical).digest('hex').toUpperCase())
    expect(e.bizContent).toBe('{"a":"1"}')
  })

  it('opens the hosted checkout on the sandbox and reads the status', async () => {
    const f = reply(200, { code: '000000', bizContent: { paymentUrl: 'https://sandbox-acquirer-payment-ssr.pingpongx.com/v3/checkout?token=x' } })
    vi.stubGlobal('fetch', f)
    const p = await createGatewayPayment('pingpong', creds, { ...order, currency: 'USD', ip: '203.0.113.7' })
    expect(p.url).toContain('pingpongx.com/v3/checkout')
    expect(String(f.mock.calls[0][0])).toBe('https://sandbox-acquirer-payment.pingpongx.com/v4/payment/prePay')
    const biz = JSON.parse(JSON.parse(f.mock.calls[0][1].body).bizContent)
    expect(biz).toMatchObject({ amount: '12.50', currency: 'USD', shopperIP: '203.0.113.7', captureDelayHours: 0 })
    await expect(createGatewayPayment('pingpong', creds, { ...order, ip: null })).rejects.toThrow(/PingPong/)
    vi.stubGlobal('fetch', reply(200, { code: '001000', bizContent: JSON.stringify({ status: 'SUCCESS', amount: '12.500000', currency: 'USD' }) }))
    expect(await getGatewayPayment('pingpong', creds, p.id)).toEqual({ paid: true, cancelled: false, amount: 12.5, currency: 'USD' })
    vi.stubGlobal('fetch', reply(200, { code: '500000', description: 'Signature verification failed' }))
    await expect(getGatewayPayment('pingpong', creds, p.id)).rejects.toThrow('PingPong: Signature verification failed')
  })
})

describe('Sezzle', () => {
  const creds = { keyId: 'sz_pub_abcdefghij', secret: 'sz_pr_abcdefghijkl', env: 'test' as const }
  const seq = (...bodies: unknown[]) => {
    const f = vi.fn()
    for (const b of bodies) f.mockImplementationOnce(async () => new Response(JSON.stringify(b), { status: 200 }))
    return f
  }

  it('gets a token, opens a CAPTURE session in cents on the sandbox', async () => {
    const f = seq({ token: 't1' }, { order: { uuid: 'o-1', checkout_url: 'https://sandbox.checkout.sezzle.com/?id=o-1' } })
    vi.stubGlobal('fetch', f)
    expect(await createGatewayPayment('sezzle', creds, { ...order, currency: 'USD' })).toEqual({ id: 'o-1', url: 'https://sandbox.checkout.sezzle.com/?id=o-1' })
    expect(String(f.mock.calls[0][0])).toBe('https://sandbox.gateway.sezzle.com/v2/authentication')
    expect(f.mock.calls[1][1].headers.Authorization).toBe('Bearer t1')
    const body = JSON.parse(f.mock.calls[1][1].body)
    expect(body.order).toMatchObject({ intent: 'CAPTURE', order_amount: { amount_in_cents: 1250, currency: 'USD' } })
    expect(body.complete_url).toEqual({ href: order.returnUrl, method: 'GET' })
  })

  it('paid only when the whole amount is captured', async () => {
    vi.stubGlobal('fetch', seq({ token: 't' }, { order_amount: { amount_in_cents: 1250, currency: 'USD' }, authorization: { approved: true, captures: [{ amount: { amount_in_cents: 1250 } }] } }))
    expect(await getGatewayPayment('sezzle', creds, 'o-1')).toEqual({ paid: true, cancelled: false, amount: 12.5, currency: 'USD' })
    vi.stubGlobal('fetch', seq({ token: 't' }, { order_amount: { amount_in_cents: 1250, currency: 'USD' } }))
    expect((await getGatewayPayment('sezzle', creds, 'o-1')).paid).toBe(false)
  })
})
