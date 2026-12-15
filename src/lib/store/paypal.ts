// PayPal Orders v2 for website checkout, using the merchant's own
// PayPal REST app (saved per account in store_payments).

import type { Quote } from '@/lib/sales/pricing'

export interface PaypalCreds {
  clientId: string
  secret: string
  env: 'live' | 'sandbox'
}

const TIMEOUT_MS = 20_000
const money = (n: number) => n.toFixed(2)
const cents = (n: number) => Math.round(n * 100)

export const paypalBase = (env: 'live' | 'sandbox') =>
  env === 'sandbox' ? 'https://api-m.sandbox.paypal.com' : 'https://api-m.paypal.com'

async function call(url: string, init: RequestInit): Promise<{ status: number; data: unknown }> {
  const ctrl = new AbortController()
  const t = setTimeout(() => ctrl.abort(), TIMEOUT_MS)
  try {
    const res = await fetch(url, { ...init, signal: ctrl.signal })
    const text = await res.text()
    let data: unknown = null
    try {
      data = text ? JSON.parse(text) : null
    } catch {
      data = text
    }
    return { status: res.status, data }
  } finally {
    clearTimeout(t)
  }
}

export async function paypalAccessToken(c: PaypalCreds): Promise<string> {
  const basic = Buffer.from(`${c.clientId}:${c.secret}`).toString('base64')
  const { status, data } = await call(`${paypalBase(c.env)}/v1/oauth2/token`, {
    method: 'POST',
    headers: { Authorization: `Basic ${basic}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=client_credentials',
  })
  const token = (data as { access_token?: string } | null)?.access_token
  if (status !== 200 || !token) throw new Error(status === 401 ? 'PayPal did not accept the client ID and secret' : `PayPal sign-in failed (${status})`)
  return token
}

export interface ShipTo {
  name: string
  line1: string
  line2?: string
  city: string
  state?: string
  postcode?: string
  /** ISO 3166-1 alpha-2 */
  country: string
}

/**
 * The PayPal order body. Item amounts are the list prices; the volume
 * discount, shipping and payment fee go in the breakdown, so PayPal's
 * total equals the quote to the cent (checked here).
 */
export function buildPaypalOrder(q: Quote & { tax?: number; taxIncluded?: boolean; duties?: number }, o: { reference: string; brand: string; returnUrl: string; cancelUrl: string; shipTo?: ShipTo | null }) {
  const items = q.lines.map((l) => ({
    name: l.description.slice(0, 127),
    quantity: String(l.qty),
    unit_amount: { currency_code: 'USD', value: money(l.unitPrice) },
    category: 'PHYSICAL_GOODS',
  }))
  const itemTotal = q.lines.reduce((s, l) => s + cents(l.unitPrice) * l.qty, 0)
  // Tax added at checkout plus duties collected now (DDP) go in PayPal's tax line.
  const taxTotal = (q.taxIncluded ? 0 : cents(q.tax ?? 0)) + cents(q.duties ?? 0)
  const total = itemTotal - cents(q.discount) + cents(q.shipping) + cents(q.fee) + taxTotal
  if (total !== cents(q.total)) throw new Error('Order total does not add up')
  return {
    intent: 'CAPTURE',
    purchase_units: [
      {
        reference_id: o.reference,
        custom_id: o.reference,
        description: `${o.brand} order ${o.reference}`.slice(0, 127),
        items,
        amount: {
          currency_code: 'USD',
          value: money(total / 100),
          breakdown: {
            item_total: { currency_code: 'USD', value: money(itemTotal / 100) },
            shipping: { currency_code: 'USD', value: money(q.shipping) },
            handling: { currency_code: 'USD', value: money(q.fee) },
            ...(q.discount > 0 ? { discount: { currency_code: 'USD', value: money(q.discount) } } : {}),
            ...(taxTotal > 0 ? { tax_total: { currency_code: 'USD', value: money(taxTotal / 100) } } : {}),
          },
        },
        ...(o.shipTo
          ? {
              shipping: {
                name: { full_name: o.shipTo.name.slice(0, 300) },
                address: {
                  address_line_1: o.shipTo.line1.slice(0, 300),
                  ...(o.shipTo.line2 ? { address_line_2: o.shipTo.line2.slice(0, 300) } : {}),
                  admin_area_2: o.shipTo.city.slice(0, 120),
                  ...(o.shipTo.state ? { admin_area_1: o.shipTo.state.slice(0, 300) } : {}),
                  ...(o.shipTo.postcode ? { postal_code: o.shipTo.postcode.slice(0, 60) } : {}),
                  country_code: o.shipTo.country,
                },
              },
            }
          : {}),
      },
    ],
    payment_source: {
      paypal: {
        experience_context: {
          brand_name: o.brand.slice(0, 127),
          user_action: 'PAY_NOW',
          shipping_preference: o.shipTo ? 'SET_PROVIDED_ADDRESS' : 'GET_FROM_FILE',
          return_url: o.returnUrl,
          cancel_url: o.cancelUrl,
        },
      },
    },
  }
}

type Link = { href: string; rel: string }

export async function createPaypalOrder(c: PaypalCreds, body: unknown, requestId: string): Promise<{ id: string; approveUrl: string }> {
  const token = await paypalAccessToken(c)
  const { status, data } = await call(`${paypalBase(c.env)}/v2/checkout/orders`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'PayPal-Request-Id': requestId, Prefer: 'return=representation' },
    body: JSON.stringify(body),
  })
  const d = data as { id?: string; links?: Link[]; details?: { issue?: string; description?: string }[] } | null
  const approveUrl = d?.links?.find((l) => l.rel === 'payer-action' || l.rel === 'approve')?.href
  if (status >= 300 || !d?.id || !approveUrl) {
    const why = d?.details?.[0]?.description || d?.details?.[0]?.issue
    throw new Error(`PayPal could not start the payment (${status})${why ? `: ${why}` : ''}`)
  }
  return { id: d.id, approveUrl }
}

export interface CaptureResult {
  /** COMPLETED, APPROVED, CREATED, PAYER_ACTION_REQUIRED, VOIDED… */
  status: string
  captureId: string | null
  /** Amount captured, USD. */
  amount: number | null
  payerEmail: string | null
}

function readOrder(data: unknown): CaptureResult {
  const d = data as {
    status?: string
    payer?: { email_address?: string }
    purchase_units?: { payments?: { captures?: { id?: string; status?: string; amount?: { value?: string } }[] } }[]
  } | null
  const cap = d?.purchase_units?.[0]?.payments?.captures?.find((x) => x.status === 'COMPLETED') ?? d?.purchase_units?.[0]?.payments?.captures?.[0]
  return {
    status: d?.status ?? 'UNKNOWN',
    captureId: cap?.id ?? null,
    amount: cap?.amount?.value ? Number(cap.amount.value) : null,
    payerEmail: d?.payer?.email_address ?? null,
  }
}

export async function getPaypalOrder(c: PaypalCreds, id: string): Promise<CaptureResult> {
  const token = await paypalAccessToken(c)
  const { status, data } = await call(`${paypalBase(c.env)}/v2/checkout/orders/${encodeURIComponent(id)}`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` },
  })
  if (status !== 200) throw new Error(`PayPal order lookup failed (${status})`)
  return readOrder(data)
}

/** Capture an approved order. Safe to repeat: an already captured order is read back. */
export async function capturePaypalOrder(c: PaypalCreds, id: string): Promise<CaptureResult> {
  const token = await paypalAccessToken(c)
  const { status, data } = await call(`${paypalBase(c.env)}/v2/checkout/orders/${encodeURIComponent(id)}/capture`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'PayPal-Request-Id': `cap-${id}`, Prefer: 'return=representation' },
    body: '{}',
  })
  const issue = (data as { details?: { issue?: string }[] } | null)?.details?.[0]?.issue
  if (status === 422 && issue === 'ORDER_ALREADY_CAPTURED') return getPaypalOrder(c, id)
  if (status >= 300) {
    if (status === 422) return getPaypalOrder(c, id)
    throw new Error(`PayPal capture failed (${status})`)
  }
  return readOrder(data)
}
