// Stripe and Razorpay for website checkout, called with the merchant's own
// keys. Both are used the same way as PayPal: the server creates a hosted
// payment page for the exact order total, the buyer pays there, and the
// server asks the provider (never the browser) whether it was paid.

const round2 = (n: number) => Math.round(n * 100) / 100
const ZERO_DEC = new Set(['JPY', 'KRW', 'VND', 'CLP', 'ISK', 'UGX', 'RWF', 'XAF', 'XOF'])
/** Smallest currency unit (cents; yen have none). */
export const toMinor = (n: number, currency: string) => (ZERO_DEC.has(currency.toUpperCase()) ? Math.round(n) : Math.round(round2(n) * 100))
const fromMinorUnits = (n: number, currency: string) => (ZERO_DEC.has(currency.toUpperCase()) ? n : n / 100)

export class ProviderError extends Error {}

/* ---------------------------------------------------------------- Stripe */

export interface StripeSession { id: string; url: string }
export interface StripeStatus { paid: boolean; open: boolean; amount: number | null; currency: string | null; reference: string | null }

function form(o: Record<string, string | number>): string {
  return Object.entries(o).map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`).join('&')
}

async function stripe<T>(secret: string, path: string, body?: Record<string, string | number>): Promise<T> {
  const r = await fetch(`https://api.stripe.com/v1/${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${secret}`, ...(body ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}) },
    body: body ? form(body) : undefined,
    cache: 'no-store',
  })
  const j = (await r.json().catch(() => ({}))) as { error?: { message?: string } } & T
  if (!r.ok) throw new ProviderError(j.error?.message ? `Stripe: ${j.error.message}` : `Stripe did not answer (${r.status}).`)
  return j
}

/** Checks a secret key by reading the account's balance (no charge). */
export async function checkStripeKey(secret: string): Promise<void> {
  if (!/^sk_(live|test)_[A-Za-z0-9]{10,}$/.test(secret) && !/^rk_(live|test)_[A-Za-z0-9]{10,}$/.test(secret)) {
    throw new ProviderError('That does not look like a Stripe secret key (sk_live_… or sk_test_…).')
  }
  await stripe(secret, 'balance')
}

export async function createStripeSession(
  secret: string,
  o: { total: number; currency: string; reference: string; brand: string; email: string; successUrl: string; cancelUrl: string },
): Promise<StripeSession> {
  const j = await stripe<{ id: string; url: string }>(secret, 'checkout/sessions', {
    mode: 'payment',
    success_url: o.successUrl,
    cancel_url: o.cancelUrl,
    customer_email: o.email,
    client_reference_id: o.reference,
    'metadata[order]': o.reference,
    'payment_intent_data[description]': `${o.brand} order ${o.reference}`.slice(0, 200),
    'line_items[0][quantity]': 1,
    'line_items[0][price_data][currency]': o.currency.toLowerCase(),
    'line_items[0][price_data][unit_amount]': toMinor(o.total, o.currency),
    'line_items[0][price_data][product_data][name]': `${o.brand}: order ${o.reference}`.slice(0, 200),
  })
  if (!j.id || !j.url) throw new ProviderError('Stripe did not open a payment page.')
  return { id: j.id, url: j.url }
}

export async function getStripeSession(secret: string, id: string): Promise<StripeStatus> {
  const j = await stripe<{ payment_status?: string; status?: string; amount_total?: number; currency?: string; client_reference_id?: string }>(secret, `checkout/sessions/${encodeURIComponent(id)}`)
  return {
    paid: j.payment_status === 'paid',
    open: j.status === 'open',
    amount: typeof j.amount_total === 'number' ? fromMinorUnits(j.amount_total, j.currency ?? 'usd') : null,
    currency: j.currency ? j.currency.toUpperCase() : null,
    reference: j.client_reference_id ?? null,
  }
}

/* -------------------------------------------------------------- Razorpay */

export interface RazorpayCreds { keyId: string; secret: string }
export interface RazorpayStatus { paid: boolean; cancelled: boolean; amount: number | null; currency: string | null; reference: string | null }

async function razorpay<T>(c: RazorpayCreds, path: string, body?: unknown): Promise<T> {
  const r = await fetch(`https://api.razorpay.com/v1/${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: `Basic ${Buffer.from(`${c.keyId}:${c.secret}`).toString('base64')}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    cache: 'no-store',
  })
  const j = (await r.json().catch(() => ({}))) as { error?: { description?: string } } & T
  if (!r.ok) throw new ProviderError(j.error?.description ? `Razorpay: ${j.error.description}` : `Razorpay did not answer (${r.status}).`)
  return j
}

/** Checks the key pair by listing one payment link (no charge). */
export async function checkRazorpayKeys(c: RazorpayCreds): Promise<void> {
  if (!/^rzp_(live|test)_[A-Za-z0-9]{8,}$/.test(c.keyId)) throw new ProviderError('That does not look like a Razorpay Key ID (rzp_live_… or rzp_test_…).')
  await razorpay(c, 'payment_links?count=1')
}

export async function createRazorpayLink(
  c: RazorpayCreds,
  o: { total: number; currency: string; reference: string; brand: string; name: string; email: string; phone: string | null; callbackUrl: string },
): Promise<{ id: string; url: string }> {
  const j = await razorpay<{ id?: string; short_url?: string }>(c, 'payment_links', {
    amount: Math.round(round2(o.total) * 100),
    currency: o.currency,
    accept_partial: false,
    reference_id: o.reference,
    description: `${o.brand}: order ${o.reference}`.slice(0, 255),
    customer: { name: o.name.slice(0, 100), email: o.email, ...(o.phone ? { contact: o.phone.replace(/[^\d+]/g, '').slice(0, 15) } : {}) },
    notify: { sms: false, email: false },
    reminder_enable: false,
    callback_url: o.callbackUrl,
    callback_method: 'get',
  })
  if (!j.id || !j.short_url) throw new ProviderError('Razorpay did not open a payment page.')
  return { id: j.id, url: j.short_url }
}

export async function getRazorpayLink(c: RazorpayCreds, id: string): Promise<RazorpayStatus> {
  const j = await razorpay<{ status?: string; amount_paid?: number; currency?: string; reference_id?: string }>(c, `payment_links/${encodeURIComponent(id)}`)
  return {
    paid: j.status === 'paid',
    cancelled: j.status === 'cancelled' || j.status === 'expired',
    amount: typeof j.amount_paid === 'number' ? j.amount_paid / 100 : null,
    currency: j.currency ?? null,
    reference: j.reference_id ?? null,
  }
}

/** The amount a provider should charge: USD, or the store's own rate for another currency. */
export function chargeIn(totalUsd: number, currency: string, rates: { code: string; rate: number }[]): { currency: string; amount: number } {
  if (currency === 'USD') return { currency, amount: round2(totalUsd) }
  const r = rates.find((x) => x.code === currency)?.rate
  if (!r || !(r > 0)) throw new ProviderError(`Set a ${currency} rate in Markets before taking payments in ${currency}.`)
  const amount = totalUsd * r
  return { currency, amount: ZERO_DEC.has(currency) ? Math.round(amount) : round2(amount) }
}

/** Currencies PayPal can charge in (besides USD). */
export const PAYPAL_CURRENCIES = new Set(['USD', 'AUD', 'BRL', 'CAD', 'CNY', 'CZK', 'DKK', 'EUR', 'HKD', 'HUF', 'ILS', 'JPY', 'MYR', 'MXN', 'TWD', 'NZD', 'NOK', 'PHP', 'PLN', 'GBP', 'SGD', 'SEK', 'CHF', 'THB'])

/**
 * The currency to charge a buyer in: their chosen one when the store has a
 * rate for it and the gateway takes it, otherwise the fallback.
 */
export function buyerCharge(totalUsd: number, chosen: unknown, rates: { code: string; rate: number }[], takes: (c: string) => boolean, fallback: string): { currency: string; amount: number } {
  const c = typeof chosen === 'string' ? chosen.toUpperCase() : ''
  if (c && c !== 'USD' && takes(c) && rates.some((r) => r.code === c && r.rate > 0)) return chargeIn(totalUsd, c, rates)
  return chargeIn(totalUsd, fallback, rates)
}
