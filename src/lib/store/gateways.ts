// More hosted payment gateways for website checkout, used like Stripe and
// Razorpay: the server opens the gateway's own payment page for the exact
// order total with the merchant's own keys, the buyer pays there, and the
// server asks the gateway (never the browser) whether it was paid.

import { createHash, createPrivateKey, sign as rsaSign } from 'node:crypto'
import { ProviderError } from './providers'

import { GATEWAYS, type GatewayId } from './gateways-info'
export { GATEWAYS, GATEWAY_IDS, isGateway, type GatewayId, type GatewayInfo } from './gateways-info'

export interface GatewayCreds {
  keyId: string | null
  secret: string
  /** Adyen: the live URL prefix (empty means the test platform). PayGlocal: the private key's ID. */
  extra?: string | null
  /** Airwallex and Square: which platform the keys belong to. */
  env?: 'live' | 'test' | null
}
export interface GatewayStatus { paid: boolean; cancelled: boolean; amount: number | null; currency: string | null }
export interface GatewayOrder {
  amount: number
  currency: string
  reference: string
  brand: string
  name: string
  email: string
  phone: string | null
  returnUrl: string
  /** Buyer's country (two letters), when known. */
  country?: string | null
  /** Buyer's IP address, for gateways that require it (PingPong). */
  ip?: string | null
}

/** Keys that only move test money. */
export function isTestKey(id: GatewayId, secret: string, c?: Partial<GatewayCreds>): boolean {
  if (id === 'airwallex' || id === 'square' || id === 'payglocal' || id === 'pingpong' || id === 'sezzle') return c?.env === 'test'
  if (id === 'adyen') return !c?.extra
  if (id === 'checkoutcom') return secret.startsWith('sk_sbox_')
  if (id === 'cashfree') return /_test_/i.test(secret)
  if (id === 'mollie') return secret.startsWith('test_')
  if (id === 'flutterwave') return secret.includes('_TEST')
  return secret.startsWith('sk_test_')
}

export function checkSecretShape(id: GatewayId, c: GatewayCreds): void {
  const s = c.secret
  const ok =
    id === 'airwallex' ? /^[A-Za-z0-9_-]{10,}$/.test(s) && !!c.keyId && /^[A-Za-z0-9_-]{6,}$/.test(c.keyId)
    : id === 'checkoutcom' ? /^sk_(sbox_)?[A-Za-z0-9-]{10,}$/.test(s) && !!c.keyId && /^pc_[a-z0-9]{10,}$/i.test(c.keyId)
    : id === 'adyen' ? s.length >= 20 && !!c.keyId && /^[A-Za-z0-9_-]{3,}$/.test(c.keyId) && (!c.extra || /^[a-z0-9-]{5,}$/i.test(c.extra))
    : id === 'square' ? /^[A-Za-z0-9_-]{20,}$/.test(s) && !!c.keyId && /^[A-Za-z0-9]{6,}$/.test(c.keyId)
    : id === 'payglocal' ? !!c.keyId && /^\S{2,100}$/.test(c.keyId.trim()) && (pglKey(s) ? !!c.extra && /^\S{2,120}$/.test(c.extra.trim()) : !/-----BEGIN/.test(s) && s.replace(/\s+/g, '').length >= 8)
    : id === 'pingpong' ? s.length >= 8 && s.length <= 200 && !/\s/.test(s) && !!c.keyId && /^[0-9]{6,40}$/.test(c.keyId) && !!c.extra && /^[0-9]{6,40}$/.test(c.extra)
    : id === 'sezzle' ? /^[A-Za-z0-9_-]{10,200}$/.test(s) && !!c.keyId && /^[A-Za-z0-9_-]{10,200}$/.test(c.keyId)
    : id === 'cashfree' ? /^cfsk_ma_(prod|test)_[A-Za-z0-9_]{10,}$/.test(s) && !!c.keyId && /^[A-Za-z0-9]{6,}$/.test(c.keyId)
      : id === 'mollie' ? /^(live|test)_[A-Za-z0-9]{20,}$/.test(s)
        : id === 'flutterwave' ? /^FLWSECK(_TEST)?-[A-Za-z0-9]{10,}-X$/.test(s)
          : /^sk_(live|test)_[A-Za-z0-9]{10,}$/.test(s)
  if (!ok) {
    const g = GATEWAYS[id]
    throw new ProviderError(`That does not look like a ${g.name} ${g.keyIdLabel ? `${g.keyIdLabel} and ` : ''}${g.secretLabel.toLowerCase()} (${g.secretHint}).`)
  }
}

/** Minor units: 2 decimals for most currencies, none for a few. */
export const ZERO_DECIMAL = new Set(['UGX', 'RWF', 'XAF', 'XOF', 'JPY', 'KRW', 'VND', 'CLP', 'ISK'])
export const minor = (amount: number, currency: string) => (ZERO_DECIMAL.has(currency) ? Math.round(amount) : Math.round(amount * 100))
export const fromMinor = (v: number, currency: string) => (ZERO_DECIMAL.has(currency) ? v : v / 100)

async function call<T>(name: string, url: string, init: { method?: string; headers: Record<string, string>; body?: unknown }, okStatus: number[] = []): Promise<{ status: number; json: T }> {
  const r = await fetch(url, {
    method: init.method ?? (init.body ? 'POST' : 'GET'),
    headers: { Accept: 'application/json', ...(init.body ? { 'Content-Type': 'application/json' } : {}), ...init.headers },
    body: init.body ? JSON.stringify(init.body) : undefined,
    cache: 'no-store',
  })
  const json = (await r.json().catch(() => ({}))) as T & { message?: string; detail?: string; title?: string }
  if (!r.ok && !okStatus.includes(r.status)) {
    const why = json.detail || json.message || json.title
    throw new ProviderError(why ? `${name}: ${why}` : `${name} did not answer (${r.status}).`)
  }
  return { status: r.status, json }
}

/* -------------------------------------------------------------- Airwallex */

const awxHost = (c: GatewayCreds) => (c.env === 'test' ? 'https://api.sandbox.airwallex.com' : 'https://api.airwallex.com')
async function awxToken(c: GatewayCreds): Promise<string> {
  const { json } = await call<{ token?: string }>('Airwallex', `${awxHost(c)}/api/v1/authentication/login`, { method: 'POST', headers: { 'x-client-id': c.keyId ?? '', 'x-api-key': c.secret } })
  if (!json.token) throw new ProviderError('Airwallex did not accept these keys.')
  return json.token
}

/* ---------------------------------------------------------- Checkout.com */

const ckoHost = (c: GatewayCreds) => (c.secret.startsWith('sk_sbox_') ? 'https://api.sandbox.checkout.com' : 'https://api.checkout.com')

/* ------------------------------------------------------------------ Adyen */

const adyenHost = (c: GatewayCreds) => (c.extra ? `https://${c.extra}-checkout-live.adyenpayments.com/checkout/v71` : 'https://checkout-test.adyen.com/v71')

/* ----------------------------------------------------------------- Square */

const sqHost = (c: GatewayCreds) => (c.env === 'test' ? 'https://connect.squareupsandbox.com' : 'https://connect.squareup.com')
const sqHeaders = (c: GatewayCreds) => ({ Authorization: `Bearer ${c.secret}`, 'Square-Version': '2025-01-23' })

/* -------------------------------------------------------------- Cashfree */

const cfHost = (c: GatewayCreds) => (/_test_/i.test(c.secret) ? 'https://sandbox.cashfree.com' : 'https://api.cashfree.com')
const cfHeaders = (c: GatewayCreds) => ({ 'x-client-id': c.keyId ?? '', 'x-client-secret': c.secret, 'x-api-version': '2023-08-01' })

/* -------------------------------------------------------------- PayGlocal */
// PayGlocal signs every call: the body (or, for a GET, its path) is hashed
// with SHA-256 and the hash is signed RS256 with the merchant's private key
// (their own sample client's JWS, sent as x-gl-token-external).

const pglHost = (c: GatewayCreds) => (c.env === 'test' ? 'https://api.uat.payglocal.in' : 'https://api.payglocal.in')
const b64url = (b: Buffer | string) => Buffer.from(b).toString('base64url')

/** Rebuilds a PEM key that lost its line breaks when pasted into one line. Null if it isn't one. */
export function pglKey(raw: string): string | null {
  const m = raw.replace(/\r/g, '').match(/-----BEGIN ((?:RSA )?PRIVATE KEY)-----([\s\S]*?)-----END \1-----/)
  if (!m) return null
  const body = m[2].replace(/[^A-Za-z0-9+/=]/g, '')
  if (body.length < 200) return null
  const pem = `-----BEGIN ${m[1]}-----\n${body.match(/.{1,64}/g)!.join('\n')}\n-----END ${m[1]}-----\n`
  try {
    const k = createPrivateKey(pem)
    return k.asymmetricKeyType === 'rsa' ? pem : null
  } catch {
    return null
  }
}

export function pglToken(c: GatewayCreds, signed: string, now = Date.now()): string {
  const pem = pglKey(c.secret)
  if (!pem) throw new ProviderError('PayGlocal: the private key could not be read. Paste the whole key file again.')
  const header = { alg: 'RS256', kid: c.extra ?? '', 'x-gl-merchantId': c.keyId ?? '', 'issued-by': c.keyId ?? '', 'is-digested': 'true', 'x-gl-enc': 'false' }
  const payload = { digest: createHash('sha256').update(signed).digest('base64'), digestAlgorithm: 'SHA-256', exp: 300000, iat: String(now) }
  const input = `${b64url(JSON.stringify(header))}.${b64url(JSON.stringify(payload))}`
  return `${input}.${b64url(rsaSign('sha256', Buffer.from(input), pem))}`
}
/** PayCollect accepts either a plain API key (x-gl-auth) or a request signed with the merchant's private key. */
const pglHeaders = (c: GatewayCreds, signed: string): Record<string, string> =>
  pglKey(c.secret)
    ? { 'x-gl-token-external': pglToken(c, signed), 'x-gl-merchantid': c.keyId ?? '', 'x-gl-kid': c.extra ?? '' }
    : { 'x-gl-auth': c.secret.replace(/\s+/g, ''), ...(c.keyId ? { 'x-gl-merchantid': c.keyId.trim() } : {}) }

async function pglCall<T>(c: GatewayCreds, path: string, body?: unknown, okStatus: number[] = []): Promise<{ status: number; json: T }> {
  const raw = body === undefined ? undefined : JSON.stringify(body)
  const r = await fetch(`${pglHost(c)}${path}`, {
    method: raw ? 'POST' : 'GET',
    headers: { Accept: 'application/json', ...(raw ? { 'Content-Type': 'application/json' } : {}), ...pglHeaders(c, raw ?? path) },
    body: raw,
    cache: 'no-store',
  })
  const json = (await r.json().catch(() => ({}))) as T & { message?: string; errors?: { displayMessage?: string; detailedMessage?: string } }
  if (!r.ok && !okStatus.includes(r.status)) {
    const why = json.errors?.displayMessage || json.errors?.detailedMessage || json.message
    throw new ProviderError(why ? `PayGlocal: ${why}` : `PayGlocal did not answer (${r.status}).`)
  }
  return { status: r.status, json }
}
/** PayGlocal sends the buyer back with a form POST, so it goes through a route that turns it into a redirect. */
export function pglReturn(returnUrl: string): string {
  const u = new URL(returnUrl)
  return `${u.origin}/api/public/pay-return?to=${encodeURIComponent(u.pathname + u.search)}`
}
const PGL_PAID = new Set(['SENT_FOR_CAPTURE', 'CAPTURED', 'SETTLED'])
const PGL_FAILED = new Set(['ISSUER_DECLINE', 'ABANDONED', 'REQUEST_ERROR', 'FAILED', 'DECLINED', 'CANCELLED', 'EXPIRED', 'AUTH_REVERSED'])

/* --------------------------------------------------------------- PingPong */
// PingPong Checkout v4: every call is an envelope of accId, clientId,
// signType, version and bizContent (compact JSON text). The sign is the
// upper-case hex SHA-256 of the salt followed by the other fields, sorted by
// name, as key=value joined with &.

const ppHost = (c: GatewayCreds) => (c.env === 'test' ? 'https://sandbox-acquirer-payment.pingpongx.com' : 'https://acquirer-payment.pingpongx.com')

export function ppEnvelope(c: GatewayCreds, biz: unknown): Record<string, string> {
  const env: Record<string, string> = { accId: c.extra ?? '', clientId: c.keyId ?? '', signType: 'SHA256', version: '1.0', bizContent: JSON.stringify(biz) }
  const canonical = Object.keys(env).filter((k) => env[k].trim() !== '').sort().map((k) => `${k}=${env[k]}`).join('&')
  return { ...env, sign: createHash('sha256').update(c.secret + canonical, 'utf8').digest('hex').toUpperCase() }
}

async function ppCall<T>(c: GatewayCreds, path: string, biz: unknown): Promise<T> {
  const r = await fetch(`${ppHost(c)}${path}`, { method: 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/json' }, body: JSON.stringify(ppEnvelope(c, biz)), cache: 'no-store' })
  const json = (await r.json().catch(() => ({}))) as { code?: string; description?: string; bizContent?: unknown }
  // 000000 accepted, 001000 query answered, 002000 accepted and still in progress.
  if (!r.ok || !['000000', '001000', '002000'].includes(String(json.code))) {
    throw new ProviderError(json.description ? `PingPong: ${json.description}` : `PingPong did not answer (${r.status}).`)
  }
  const biz2 = typeof json.bizContent === 'string' ? JSON.parse(json.bizContent || '{}') : json.bizContent ?? {}
  return biz2 as T
}

/* ----------------------------------------------------------------- Sezzle */
// Sezzle API v2 (US/CA): keys are swapped for a 2-hour token; a session with
// intent CAPTURE opens the checkout and Sezzle captures the full amount when
// the buyer completes it; the order shows the captures.

const szHost = (c: GatewayCreds) => (c.env === 'test' ? 'https://sandbox.gateway.sezzle.com/v2' : 'https://gateway.sezzle.com/v2')
async function szToken(c: GatewayCreds): Promise<string> {
  const { json } = await call<{ token?: string }>('Sezzle', `${szHost(c)}/authentication`, { method: 'POST', headers: {}, body: { public_key: c.keyId ?? '', private_key: c.secret } })
  if (!json.token) throw new ProviderError('Sezzle did not accept these keys.')
  return json.token
}
const szCents = (amount: number) => Math.round(amount * 100)

/* ----------------------------------------------------------------- Mollie */

const MOLLIE = 'https://api.mollie.com/v2'
const bearer = (c: GatewayCreds) => ({ Authorization: `Bearer ${c.secret}` })

/* ------------------------------------------------------------ Flutterwave */

const FLW = 'https://api.flutterwave.com/v3'

/* --------------------------------------------------------------- Paystack */

const PAYSTACK = 'https://api.paystack.co'

/** Checks the keys with the gateway without charging anything. */
export async function checkGateway(id: GatewayId, c: GatewayCreds): Promise<void> {
  checkSecretShape(id, c)
  if (id === 'airwallex') {
    await awxToken(c)
  } else if (id === 'checkoutcom') {
    // A session that does not exist: 404 means the key was accepted.
    await call('Checkout.com', `${ckoHost(c)}/hosted-payments/hpp_orchidbirdkeycheck`, { headers: bearer(c) }, [404, 422])
  } else if (id === 'adyen') {
    // A link that does not exist: 404/422 means the key and account were accepted.
    await call('Adyen', `${adyenHost(c)}/paymentLinks/PLORCHIDBIRDKEYCHECK`, { headers: { 'X-API-Key': c.secret } }, [404, 422])
  } else if (id === 'square') {
    const { json } = await call<{ location?: { currency?: string; status?: string } }>('Square', `${sqHost(c)}/v2/locations/${encodeURIComponent(c.keyId ?? '')}`, { headers: sqHeaders(c) })
    if (!json.location) throw new ProviderError('Square did not find that location.')
  } else if (id === 'payglocal') {
    // A payment that does not exist: a "not found" answer means the signature was accepted.
    const { status } = await pglCall(c, '/gl/v1/payments/gl-orchidbirdkeycheck/status', undefined, [400, 404, 422])
    if (status === 401 || status === 403) throw new ProviderError('PayGlocal did not accept these keys.')
  } else if (id === 'pingpong') {
    // Asking about an order that does not exist: a wrong salt or shop number is refused as a bad signature.
    try {
      await ppCall(c, '/v4/payment/query', { merchantTransactionId: 'orchidbird-key-check' })
    } catch (e) {
      const m = e instanceof Error ? e.message : ''
      if (/sign|auth|merchant|account|acc|client|permission/i.test(m) && !/not ?(exist|found)|no (such|record|transaction)/i.test(m)) throw e
    }
  } else if (id === 'sezzle') {
    await szToken(c)
  } else if (id === 'cashfree') {
    // A link that does not exist: 404 means the keys were accepted.
    await call('Cashfree', `${cfHost(c)}/pg/links/orchidbird-key-check`, { headers: cfHeaders(c) }, [404])
  } else if (id === 'mollie') {
    await call('Mollie', `${MOLLIE}/methods`, { headers: bearer(c) })
  } else if (id === 'flutterwave') {
    await call('Flutterwave', `${FLW}/balances`, { headers: bearer(c) })
  } else {
    await call('Paystack', `${PAYSTACK}/balance`, { headers: bearer(c) })
  }
}

/** Opens the gateway's payment page. Returns its id (to check later) and the page address. */
export async function createGatewayPayment(id: GatewayId, c: GatewayCreds, o: GatewayOrder): Promise<{ id: string; url: string }> {
  const amount = Math.round(o.amount * 100) / 100
  const purpose = `${o.brand}: order ${o.reference}`.slice(0, 200)
  if (id === 'airwallex') {
    const token = await awxToken(c)
    const { json } = await call<{ id?: string; url?: string }>('Airwallex', `${awxHost(c)}/api/v1/pa/payment_links/create`, {
      headers: { Authorization: `Bearer ${token}` },
      body: { reusable: false, title: purpose, amount, currency: o.currency, reference: o.reference, description: purpose, metadata: { order: o.reference } },
    })
    if (!json.id || !json.url) throw new ProviderError('Airwallex did not open a payment page.')
    return { id: json.id, url: json.url }
  }
  if (id === 'checkoutcom') {
    const country = (o.country ?? '').toUpperCase()
    const { json } = await call<{ id?: string; _links?: { redirect?: { href?: string } } }>('Checkout.com', `${ckoHost(c)}/hosted-payments`, {
      headers: bearer(c),
      body: {
        amount: minor(amount, o.currency),
        currency: o.currency,
        reference: o.reference,
        description: purpose,
        processing_channel_id: c.keyId,
        customer: { email: o.email, name: o.name.slice(0, 100) },
        billing: { address: { country: /^[A-Z]{2}$/.test(country) ? country : 'US' } },
        success_url: o.returnUrl,
        failure_url: o.returnUrl,
        cancel_url: o.returnUrl,
      },
    })
    const url = json._links?.redirect?.href
    if (!json.id || !url) throw new ProviderError('Checkout.com did not open a payment page.')
    return { id: json.id, url }
  }
  if (id === 'adyen') {
    const { json } = await call<{ id?: string; url?: string }>('Adyen', `${adyenHost(c)}/paymentLinks`, {
      headers: { 'X-API-Key': c.secret },
      body: { reference: o.reference, amount: { value: minor(amount, o.currency), currency: o.currency }, merchantAccount: c.keyId, description: purpose, returnUrl: o.returnUrl, shopperEmail: o.email, reusable: false },
    })
    if (!json.id || !json.url) throw new ProviderError('Adyen did not open a payment page.')
    return { id: json.id, url: json.url }
  }
  if (id === 'square') {
    const { json } = await call<{ payment_link?: { url?: string; order_id?: string } }>('Square', `${sqHost(c)}/v2/online-checkout/payment-links`, {
      headers: sqHeaders(c),
      body: {
        idempotency_key: `${o.reference}-${Date.now().toString(36)}`.slice(0, 45),
        quick_pay: { name: purpose, price_money: { amount: minor(amount, o.currency), currency: o.currency }, location_id: c.keyId },
        checkout_options: { redirect_url: o.returnUrl },
        pre_populated_data: { buyer_email: o.email },
      },
    })
    const link = json.payment_link
    if (!link?.url || !link.order_id) throw new ProviderError('Square did not open a payment page.')
    return { id: link.order_id, url: link.url }
  }
  if (id === 'payglocal') {
    const ref = `${o.reference}-${Date.now().toString(36)}`.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40)
    const [first, ...rest] = o.name.trim().split(/\s+/)
    const country = (o.country ?? '').toUpperCase()
    const { json } = await pglCall<{ gid?: string; data?: { redirectUrl?: string; statusUrl?: string } }>(c, '/gl/v1/payments/initiate/paycollect', {
      merchantTxnId: ref,
      merchantUniqueId: ref,
      paymentData: {
        totalAmount: ZERO_DECIMAL.has(o.currency) ? String(Math.round(amount)) : amount.toFixed(2),
        txnCurrency: o.currency,
        billingData: {
          firstName: (first || 'Buyer').slice(0, 50),
          lastName: (rest.join(' ') || first || 'Buyer').slice(0, 50),
          emailId: o.email,
          ...(/^[A-Z]{2}$/.test(country) ? { addressCountry: country } : {}),
          ...(o.phone ? { phoneNumber: o.phone.replace(/[^\d]/g, '').slice(-15) } : {}),
        },
      },
      merchantCallbackURL: pglReturn(o.returnUrl),
    })
    const url = json.data?.redirectUrl
    if (!json.gid || !url) throw new ProviderError('PayGlocal did not open a payment page.')
    return { id: json.gid, url }
  }
  if (id === 'pingpong') {
    const ref = `${o.reference}-${Date.now().toString(36)}`.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64)
    const ip = (o.ip ?? '').trim()
    if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(ip)) throw new ProviderError('PingPong could not start the payment from this connection. Please try another way to pay.')
    const value = ZERO_DECIMAL.has(o.currency) ? String(Math.round(amount)) : amount.toFixed(2)
    const origin = new URL(o.returnUrl).origin
    const biz = await ppCall<{ paymentUrl?: string }>(c, '/v4/payment/prePay', {
      amount: value,
      currency: o.currency,
      merchantTransactionId: ref,
      captureDelayHours: 0,
      shopperIP: ip,
      payResultUrl: o.returnUrl.slice(0, 255),
      payCancelUrl: o.returnUrl.slice(0, 255),
      customer: { email: o.email, firstName: o.name.split(/\s+/)[0]?.slice(0, 50) || 'Buyer', lastName: o.name.split(/\s+/).slice(1).join(' ').slice(0, 50) || 'Buyer' },
      goods: [{ name: purpose.slice(0, 120), unitPrice: value, number: '1', imgUrl: `${origin}/brand/orchidbird-mark.svg` }],
    })
    if (!biz.paymentUrl) throw new ProviderError('PingPong did not open a payment page.')
    return { id: ref, url: biz.paymentUrl }
  }
  if (id === 'sezzle') {
    const cents = szCents(amount)
    if (cents < 100) throw new ProviderError('Sezzle needs an order of at least 1.00.')
    const ref = `${o.reference}-${Date.now().toString(36)}`.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64)
    const [first, ...rest] = o.name.trim().split(/\s+/)
    const token = await szToken(c)
    const { json } = await call<{ order?: { uuid?: string; checkout_url?: string } }>('Sezzle', `${szHost(c)}/session`, {
      headers: { Authorization: `Bearer ${token}` },
      body: {
        cancel_url: { href: o.returnUrl, method: 'GET' },
        complete_url: { href: o.returnUrl, method: 'GET' },
        customer: { email: o.email, first_name: (first || 'Buyer').slice(0, 50), last_name: (rest.join(' ') || first || 'Buyer').slice(0, 50), ...(o.phone ? { phone: o.phone.replace(/[^\d]/g, '').slice(-15) } : {}) },
        order: { intent: 'CAPTURE', reference_id: ref, description: purpose, order_amount: { amount_in_cents: cents, currency: o.currency } },
      },
    })
    if (!json.order?.uuid || !json.order.checkout_url) throw new ProviderError('Sezzle did not open a payment page.')
    return { id: json.order.uuid, url: json.order.checkout_url }
  }
  if (id === 'cashfree') {
    const phone = (o.phone ?? '').replace(/[^\d]/g, '').slice(-10)
    if (phone.length < 10) throw new ProviderError('Cashfree needs a phone number. Please add one to pay this way.')
    const linkId = `${o.reference}-${Date.now().toString(36)}`.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 50)
    const { json } = await call<{ link_url?: string; link_id?: string }>('Cashfree', `${cfHost(c)}/pg/links`, {
      headers: cfHeaders(c),
      body: {
        link_id: linkId,
        link_amount: amount,
        link_currency: o.currency,
        link_purpose: purpose,
        customer_details: { customer_phone: phone, customer_email: o.email, customer_name: o.name.slice(0, 100) },
        link_meta: { return_url: o.returnUrl.slice(0, 250) },
        link_notify: { send_sms: false, send_email: false },
      },
    })
    if (!json.link_url) throw new ProviderError('Cashfree did not open a payment page.')
    return { id: json.link_id ?? linkId, url: json.link_url }
  }
  if (id === 'mollie') {
    const { json } = await call<{ id?: string; _links?: { checkout?: { href?: string } } }>('Mollie', `${MOLLIE}/payments`, {
      headers: bearer(c),
      body: { amount: { currency: o.currency, value: amount.toFixed(2) }, description: purpose, redirectUrl: o.returnUrl, metadata: { order: o.reference } },
    })
    const url = json._links?.checkout?.href
    if (!json.id || !url) throw new ProviderError('Mollie did not open a payment page.')
    return { id: json.id, url }
  }
  if (id === 'flutterwave') {
    const ref = `${o.reference}-${Date.now().toString(36)}`
    const { json } = await call<{ status?: string; data?: { link?: string } }>('Flutterwave', `${FLW}/payments`, {
      headers: bearer(c),
      body: {
        tx_ref: ref,
        amount,
        currency: o.currency,
        redirect_url: o.returnUrl,
        customer: { email: o.email, name: o.name.slice(0, 100), ...(o.phone ? { phonenumber: o.phone.replace(/[^\d+]/g, '') } : {}) },
        customizations: { title: o.brand.slice(0, 60), description: purpose },
        meta: { order: o.reference },
      },
    })
    if (!json.data?.link) throw new ProviderError('Flutterwave did not open a payment page.')
    return { id: ref, url: json.data.link }
  }
  const ref = `${o.reference}-${Date.now().toString(36)}`.replace(/[^A-Za-z0-9.=-]/g, '')
  const { json } = await call<{ data?: { authorization_url?: string; reference?: string } }>('Paystack', `${PAYSTACK}/transaction/initialize`, {
    headers: bearer(c),
    body: { email: o.email, amount: minor(amount, o.currency), currency: o.currency, reference: ref, callback_url: o.returnUrl, metadata: { order: o.reference } },
  })
  if (!json.data?.authorization_url) throw new ProviderError('Paystack did not open a payment page.')
  return { id: json.data.reference ?? ref, url: json.data.authorization_url }
}

/** Asks the gateway whether this payment went through, and for how much. */
export async function getGatewayPayment(id: GatewayId, c: GatewayCreds, paymentId: string): Promise<GatewayStatus> {
  const p = encodeURIComponent(paymentId)
  if (id === 'airwallex') {
    const token = await awxToken(c)
    const { json } = await call<{ status?: string; amount?: number; currency?: string }>('Airwallex', `${awxHost(c)}/api/v1/pa/payment_links/${p}`, { headers: { Authorization: `Bearer ${token}` } })
    return { paid: json.status === 'PAID', cancelled: json.status === 'EXPIRED' || json.status === 'INACTIVE', amount: typeof json.amount === 'number' ? json.amount : null, currency: json.currency ?? null }
  }
  if (id === 'checkoutcom') {
    const { json } = await call<{ status?: string; amount?: number; currency?: string }>('Checkout.com', `${ckoHost(c)}/hosted-payments/${p}`, { headers: bearer(c) })
    const cur = json.currency ?? null
    return { paid: json.status === 'Payment Received', cancelled: json.status === 'Expired', amount: typeof json.amount === 'number' && cur ? fromMinor(json.amount, cur) : null, currency: cur }
  }
  if (id === 'adyen') {
    const { json } = await call<{ status?: string; amount?: { value?: number; currency?: string } }>('Adyen', `${adyenHost(c)}/paymentLinks/${p}`, { headers: { 'X-API-Key': c.secret } })
    const cur = json.amount?.currency ?? null
    return { paid: json.status === 'completed', cancelled: json.status === 'expired', amount: typeof json.amount?.value === 'number' && cur ? fromMinor(json.amount.value, cur) : null, currency: cur }
  }
  if (id === 'square') {
    const { json } = await call<{ order?: { state?: string; tenders?: unknown[]; total_money?: { amount?: number; currency?: string }; net_amount_due_money?: { amount?: number } } }>('Square', `${sqHost(c)}/v2/orders/${p}`, { headers: sqHeaders(c) })
    const o = json.order
    const cur = o?.total_money?.currency ?? null
    const paid = !!o && (o.state === 'COMPLETED' || ((o.tenders?.length ?? 0) > 0 && (o.net_amount_due_money?.amount ?? 1) === 0))
    return { paid, cancelled: o?.state === 'CANCELED', amount: typeof o?.total_money?.amount === 'number' && cur ? fromMinor(o.total_money.amount, cur) : null, currency: cur }
  }
  if (id === 'payglocal') {
    const { status, json } = await pglCall<{ status?: string; data?: { status?: string; totalAmount?: string | number; amount?: string | number; txnCurrency?: string; currency?: string } }>(c, `/gl/v1/payments/${p}/status`, undefined, [404])
    if (status === 404) return { paid: false, cancelled: false, amount: null, currency: null }
    const d = json.data ?? {}
    const s = String(d.status ?? json.status ?? '').toUpperCase()
    const amt = Number(d.totalAmount ?? d.amount)
    return { paid: PGL_PAID.has(s), cancelled: PGL_FAILED.has(s), amount: Number.isFinite(amt) && (d.totalAmount ?? d.amount) !== undefined ? amt : null, currency: d.txnCurrency ?? d.currency ?? null }
  }
  if (id === 'pingpong') {
    let biz: { status?: string; amount?: string | number; currency?: string }
    try {
      biz = await ppCall(c, '/v4/payment/query', { merchantTransactionId: paymentId })
    } catch (e) {
      // Not paid yet: PingPong has no transaction until the buyer submits the checkout.
      if (e instanceof Error && /not ?(exist|found)|no (such|record|transaction)/i.test(e.message)) return { paid: false, cancelled: false, amount: null, currency: null }
      throw e
    }
    const s = String(biz.status ?? '').toUpperCase()
    const amt = Number(biz.amount)
    return { paid: s === 'SUCCESS', cancelled: s === 'FAILED' || s === 'CLOSED' || s === 'CANCEL', amount: biz.amount !== undefined && Number.isFinite(amt) ? amt : null, currency: biz.currency ?? null }
  }
  if (id === 'sezzle') {
    const token = await szToken(c)
    type Money = { amount_in_cents?: number; currency?: string }
    const { json } = await call<{ order_amount?: Money; authorization?: { approved?: boolean; captures?: { amount?: Money }[]; releases?: { amount?: Money }[] } }>('Sezzle', `${szHost(c)}/order/${p}`, { headers: { Authorization: `Bearer ${token}` } })
    const total = json.order_amount?.amount_in_cents ?? 0
    const captured = (json.authorization?.captures ?? []).reduce((n, x) => n + (x.amount?.amount_in_cents ?? 0), 0)
    const released = (json.authorization?.releases ?? []).reduce((n, x) => n + (x.amount?.amount_in_cents ?? 0), 0)
    const paid = json.authorization?.approved === true && total > 0 && captured >= total
    return { paid, cancelled: json.authorization?.approved === false || (total > 0 && released >= total), amount: paid ? captured / 100 : null, currency: json.order_amount?.currency ?? null }
  }
  if (id === 'cashfree') {
    const { json } = await call<{ link_status?: string; link_amount_paid?: number; link_currency?: string }>('Cashfree', `${cfHost(c)}/pg/links/${p}`, { headers: cfHeaders(c) })
    const s = (json.link_status ?? '').toUpperCase()
    return { paid: s === 'PAID', cancelled: s === 'EXPIRED' || s === 'CANCELLED' || s === 'TERMINATED', amount: typeof json.link_amount_paid === 'number' ? json.link_amount_paid : null, currency: json.link_currency ?? null }
  }
  if (id === 'mollie') {
    const { json } = await call<{ status?: string; amount?: { value?: string; currency?: string }; amountRefunded?: { value?: string } }>('Mollie', `${MOLLIE}/payments/${p}`, { headers: bearer(c) })
    return { paid: json.status === 'paid', cancelled: json.status === 'canceled' || json.status === 'expired' || json.status === 'failed', amount: json.amount?.value ? Number(json.amount.value) : null, currency: json.amount?.currency ?? null }
  }
  if (id === 'flutterwave') {
    // Nothing found yet means the buyer has not paid (400 with "No transaction was found").
    const { status, json } = await call<{ data?: { status?: string; amount?: number; charged_amount?: number; currency?: string } }>('Flutterwave', `${FLW}/transactions/verify_by_reference?tx_ref=${p}`, { headers: bearer(c) }, [400, 404])
    if (status >= 400 || !json.data) return { paid: false, cancelled: false, amount: null, currency: null }
    return { paid: json.data.status === 'successful', cancelled: false, amount: typeof json.data.amount === 'number' ? json.data.amount : null, currency: json.data.currency ?? null }
  }
  const { status, json } = await call<{ data?: { status?: string; amount?: number; currency?: string } }>('Paystack', `${PAYSTACK}/transaction/verify/${p}`, { headers: bearer(c) }, [400, 404])
  if (status >= 400 || !json.data) return { paid: false, cancelled: false, amount: null, currency: null }
  const cur = json.data.currency ?? 'NGN'
  return { paid: json.data.status === 'success', cancelled: false, amount: typeof json.data.amount === 'number' ? fromMinor(json.data.amount, cur) : null, currency: cur }
}
