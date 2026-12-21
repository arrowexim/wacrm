// More hosted payment gateways for website checkout, used like Stripe and
// Razorpay: the server opens the gateway's own payment page for the exact
// order total with the merchant's own keys, the buyer pays there, and the
// server asks the gateway (never the browser) whether it was paid.

import { ProviderError } from './providers'

export type GatewayId = 'cashfree' | 'mollie' | 'flutterwave' | 'paystack'
export const GATEWAY_IDS: GatewayId[] = ['cashfree', 'mollie', 'flutterwave', 'paystack']
export const isGateway = (v: unknown): v is GatewayId => typeof v === 'string' && (GATEWAY_IDS as string[]).includes(v)

export interface GatewayCreds { keyId: string | null; secret: string }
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
}

export interface GatewayInfo {
  id: GatewayId
  name: string
  /** What the buyer sees at checkout. */
  checkoutLabel: string
  tagline: string
  fees: string
  region: string
  color: string
  currencies: string[]
  defaultCurrency: string
  keyIdLabel: string | null
  secretLabel: string
  secretHint: string
  keysUrl: string
  requiresPhone: boolean
}

export const GATEWAYS: Record<GatewayId, GatewayInfo> = {
  cashfree: {
    id: 'cashfree', name: 'Cashfree', checkoutLabel: 'UPI, cards and net banking (Cashfree)', tagline: 'UPI, cards, net banking and wallets. Popular in India.',
    fees: "Cashfree's own fees apply.", region: 'India', color: '#6933D3', currencies: ['INR', 'USD'], defaultCurrency: 'INR',
    keyIdLabel: 'App ID', secretLabel: 'Secret key', secretHint: 'cfsk_ma_prod_… (or cfsk_ma_test_… to test)', keysUrl: 'https://merchant.cashfree.com/merchants/pg/developers/api-keys', requiresPhone: true,
  },
  mollie: {
    id: 'mollie', name: 'Mollie', checkoutLabel: 'Card, iDEAL, Bancontact and more (Mollie)', tagline: 'Cards, iDEAL, Bancontact, Klarna and more. Best for Europe.',
    fees: "Mollie's own fees apply.", region: 'Europe', color: '#0A0A0A', currencies: ['EUR', 'GBP', 'USD', 'CHF', 'SEK', 'DKK', 'NOK', 'PLN'], defaultCurrency: 'EUR',
    keyIdLabel: null, secretLabel: 'API key', secretHint: 'live_… (or test_… to test)', keysUrl: 'https://my.mollie.com/dashboard/developers/api-keys', requiresPhone: false,
  },
  flutterwave: {
    id: 'flutterwave', name: 'Flutterwave', checkoutLabel: 'Card, mobile money and bank (Flutterwave)', tagline: 'Cards, mobile money and bank transfer across Africa.',
    fees: "Flutterwave's own fees apply.", region: 'Africa', color: '#F5A623', currencies: ['USD', 'NGN', 'GHS', 'KES', 'ZAR', 'UGX', 'TZS', 'RWF', 'XAF', 'XOF', 'EUR', 'GBP'], defaultCurrency: 'USD',
    keyIdLabel: null, secretLabel: 'Secret key', secretHint: 'FLWSECK-… (or FLWSECK_TEST-… to test)', keysUrl: 'https://app.flutterwave.com/dashboard/settings/apis/live', requiresPhone: false,
  },
  paystack: {
    id: 'paystack', name: 'Paystack', checkoutLabel: 'Card, bank and mobile money (Paystack)', tagline: 'Cards, bank and mobile money in Nigeria, Ghana, Kenya and South Africa.',
    fees: "Paystack's own fees apply.", region: 'Africa', color: '#0BA4DB', currencies: ['NGN', 'GHS', 'KES', 'ZAR', 'USD'], defaultCurrency: 'NGN',
    keyIdLabel: null, secretLabel: 'Secret key', secretHint: 'sk_live_… (or sk_test_… to test)', keysUrl: 'https://dashboard.paystack.com/#/settings/developers', requiresPhone: false,
  },
}

/** Keys that only move test money. */
export function isTestKey(id: GatewayId, secret: string): boolean {
  if (id === 'cashfree') return /_test_/i.test(secret)
  if (id === 'mollie') return secret.startsWith('test_')
  if (id === 'flutterwave') return secret.includes('_TEST')
  return secret.startsWith('sk_test_')
}

export function checkSecretShape(id: GatewayId, c: GatewayCreds): void {
  const s = c.secret
  const ok =
    id === 'cashfree' ? /^cfsk_ma_(prod|test)_[A-Za-z0-9_]{10,}$/.test(s) && !!c.keyId && /^[A-Za-z0-9]{6,}$/.test(c.keyId)
      : id === 'mollie' ? /^(live|test)_[A-Za-z0-9]{20,}$/.test(s)
        : id === 'flutterwave' ? /^FLWSECK(_TEST)?-[A-Za-z0-9]{10,}-X$/.test(s)
          : /^sk_(live|test)_[A-Za-z0-9]{10,}$/.test(s)
  if (!ok) {
    const g = GATEWAYS[id]
    throw new ProviderError(`That does not look like a ${g.name} ${g.keyIdLabel ? `${g.keyIdLabel} and ` : ''}${g.secretLabel.toLowerCase()} (${g.secretHint}).`)
  }
}

/** Minor units: 2 decimals for most currencies, none for a few. */
const ZERO_DECIMAL = new Set(['UGX', 'RWF', 'XAF', 'XOF', 'JPY', 'KRW'])
const minor = (amount: number, currency: string) => (ZERO_DECIMAL.has(currency) ? Math.round(amount) : Math.round(amount * 100))
const fromMinor = (v: number, currency: string) => (ZERO_DECIMAL.has(currency) ? v : v / 100)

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

/* -------------------------------------------------------------- Cashfree */

const cfHost = (c: GatewayCreds) => (/_test_/i.test(c.secret) ? 'https://sandbox.cashfree.com' : 'https://api.cashfree.com')
const cfHeaders = (c: GatewayCreds) => ({ 'x-client-id': c.keyId ?? '', 'x-client-secret': c.secret, 'x-api-version': '2023-08-01' })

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
  if (id === 'cashfree') {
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
