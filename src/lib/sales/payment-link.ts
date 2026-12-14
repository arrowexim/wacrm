// ============================================================
// Payment link for a WhatsApp order: PayPal invoice first, Wix pay link
// as the fallback. Amounts always come from `quoteOrder`.
//
// Env (set in the hosting panel, never in code):
//   PAYPAL_CLIENT_ID, PAYPAL_CLIENT_SECRET   PayPal REST app (Live)
//   PAYPAL_ENV=sandbox                       optional, for testing
//   WIX_API_KEY, WIX_SITE_ID                 Wix API key with Pay Links access
// ============================================================

import { SAMPLE_KIT, unitDiscount, type Quote } from './pricing'

export interface PaymentLinkResult {
  provider: 'paypal' | 'wix'
  url: string
  reference: string
}

const money = (n: number) => n.toFixed(2)
const TIMEOUT_MS = 20_000

async function fetchJson(url: string, init: RequestInit): Promise<{ status: number; data: unknown }> {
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

// ---------------- PayPal Invoicing v2 ----------------

function paypalBase(): string {
  return process.env.PAYPAL_ENV === 'sandbox'
    ? 'https://api-m.sandbox.paypal.com'
    : 'https://api-m.paypal.com'
}

export function paypalConfigured(): boolean {
  return Boolean(process.env.PAYPAL_CLIENT_ID && process.env.PAYPAL_CLIENT_SECRET)
}

async function paypalToken(): Promise<string> {
  const basic = Buffer.from(`${process.env.PAYPAL_CLIENT_ID}:${process.env.PAYPAL_CLIENT_SECRET}`).toString('base64')
  const { status, data } = await fetchJson(`${paypalBase()}/v1/oauth2/token`, {
    method: 'POST',
    headers: { Authorization: `Basic ${basic}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=client_credentials',
  })
  const token = (data as { access_token?: string } | null)?.access_token
  if (status !== 200 || !token) throw new Error(`PayPal auth failed (${status})`)
  return token
}

export function buildPaypalInvoice(q: Quote, note: string, email?: string | null) {
  const items = q.lines.map((l) => ({
    name: l.description.slice(0, 200),
    quantity: String(l.qty),
    unit_amount: { currency_code: 'USD', value: money(l.unitPrice) },
    unit_of_measure: 'QUANTITY',
  }))
  items.push({
    name: `Payment processing fee (${q.feePct}%)`,
    quantity: '1',
    unit_amount: { currency_code: 'USD', value: money(q.fee) },
    unit_of_measure: 'QUANTITY',
  })
  return {
    detail: {
      currency_code: 'USD',
      note: note.slice(0, 4000),
      terms_and_conditions: 'Made in 3-4 working days after payment, then 5-7 days delivery by DHL / FedEx. Customs delays are not included.',
    },
    invoicer: { business_name: 'ARROW EXIM', email_address: 'sales@arrowexim.com', website: 'https://arrowexim.com' },
    ...(email ? { primary_recipients: [{ billing_info: { email_address: email } }] } : {}),
    items,
    amount: {
      breakdown: {
        ...(q.discount > 0
          ? { discount: { invoice_discount: { amount: { currency_code: 'USD', value: money(q.discount) } } } }
          : {}),
        shipping: { amount: { currency_code: 'USD', value: money(q.shipping) } },
      },
    },
  }
}

async function createPaypalLink(q: Quote, note: string, email?: string | null): Promise<PaymentLinkResult> {
  const token = await paypalToken()
  const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Prefer: 'return=representation' }
  const created = await fetchJson(`${paypalBase()}/v2/invoicing/invoices`, {
    method: 'POST',
    headers,
    body: JSON.stringify(buildPaypalInvoice(q, note, email)),
  })
  const inv = created.data as { id?: string; href?: string } | null
  const id = inv?.id ?? inv?.href?.split('/').pop()
  if (created.status >= 300 || !id) throw new Error(`PayPal create invoice failed (${created.status})`)

  const sent = await fetchJson(`${paypalBase()}/v2/invoicing/invoices/${id}/send`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ send_to_invoicer: true, send_to_recipient: Boolean(email) }),
  })
  const link = (sent.data as { href?: string; rel?: string; links?: { href: string; rel: string }[] } | null)
  const url =
    (link?.rel === 'payer-view' ? link.href : undefined) ??
    link?.links?.find((l) => l.rel === 'payer-view')?.href
  if (sent.status >= 300 || !url) throw new Error(`PayPal send invoice failed (${sent.status})`)
  return { provider: 'paypal', url, reference: id }
}

// ---------------- Wix Pay Links (fallback) ----------------

export function wixConfigured(): boolean {
  return Boolean(process.env.WIX_API_KEY && process.env.WIX_SITE_ID)
}

export function buildWixPaymentLink(q: Quote, title: string) {
  // Custom line items at the discounted unit price, plus shipping and fee
  // lines, so the link total equals the quote total to the cent.
  const lineItems: { type: 'CUSTOM'; customItem: { name: string; quantity: number; price: string } }[] = q.lines.map((l) => {
    const isKit = l.description.startsWith(SAMPLE_KIT.label)
    const off = isKit ? 0 : unitDiscount(l.unitPrice, q.discountPct)
    return {
      type: 'CUSTOM',
      customItem: {
        name: (off > 0 ? `${l.description} (${q.discountPct}% volume discount)` : l.description).slice(0, 200),
        quantity: l.qty,
        price: money(l.unitPrice - off),
      },
    }
  })
  lineItems.push({ type: 'CUSTOM', customItem: { name: `Shipping (${q.shippingMethod}, ${q.weightKg} kg)`, quantity: 1, price: money(q.shipping) } })
  lineItems.push({ type: 'CUSTOM', customItem: { name: `Payment processing fee (${q.feePct}%)`, quantity: 1, price: money(q.fee) } })
  return {
    paymentLink: {
      title: title.slice(0, 100),
      currency: 'USD',
      type: 'ECOM',
      paymentsLimit: 1,
      ecomPaymentLink: { lineItems },
    },
  }
}

async function createWixLink(q: Quote, title: string): Promise<PaymentLinkResult> {
  const { status, data } = await fetchJson('https://www.wixapis.com/payment-links/v1/payment-links', {
    method: 'POST',
    headers: {
      Authorization: process.env.WIX_API_KEY as string,
      'wix-site-id': process.env.WIX_SITE_ID as string,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(buildWixPaymentLink(q, title)),
  })
  const pl = (data as { paymentLink?: { id?: string; links?: { url?: { url?: string } } } } | null)?.paymentLink
  const url = pl?.links?.url?.url
  if (status >= 300 || !url || !pl?.id) throw new Error(`Wix pay link failed (${status})`)
  return { provider: 'wix', url, reference: pl.id }
}

/**
 * Create a payment link: PayPal invoice, else Wix pay link. Returns null
 * (never throws) when neither is configured or both fail; `errors` says why.
 */
export async function createPaymentLink(
  q: Quote,
  opts: { title: string; note: string; email?: string | null },
): Promise<{ result: PaymentLinkResult | null; errors: string[] }> {
  const errors: string[] = []
  if (paypalConfigured()) {
    try {
      return { result: await createPaypalLink(q, opts.note, opts.email), errors }
    } catch (e) {
      errors.push(e instanceof Error ? e.message : String(e))
    }
  } else {
    errors.push('PayPal not configured')
  }
  if (wixConfigured()) {
    try {
      return { result: await createWixLink(q, opts.title), errors }
    } catch (e) {
      errors.push(e instanceof Error ? e.message : String(e))
    }
  } else {
    errors.push('Wix not configured')
  }
  return { result: null, errors }
}

// ---------------- Payment status ----------------

/** Has this payment link been paid? null when it can't be checked. */
export async function isPaymentLinkPaid(
  provider: 'paypal' | 'wix',
  reference: string,
): Promise<boolean | null> {
  try {
    if (provider === 'paypal') {
      if (!paypalConfigured()) return null
      const token = await paypalToken()
      const { status, data } = await fetchJson(`${paypalBase()}/v2/invoicing/invoices/${encodeURIComponent(reference)}`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${token}` },
      })
      if (status !== 200) return null
      const s = (data as { status?: string } | null)?.status
      return s === 'PAID' || s === 'MARKED_AS_PAID'
    }
    if (!wixConfigured()) return null
    const { status, data } = await fetchJson(`https://www.wixapis.com/payment-links/v1/payment-links/${encodeURIComponent(reference)}`, {
      method: 'GET',
      headers: { Authorization: process.env.WIX_API_KEY as string, 'wix-site-id': process.env.WIX_SITE_ID as string },
    })
    if (status !== 200) return null
    const pl = (data as { paymentLink?: { status?: string; totalReceived?: { paymentCount?: number } } } | null)?.paymentLink
    return pl?.status === 'PAID' || (pl?.totalReceived?.paymentCount ?? 0) > 0
  } catch (err) {
    console.warn('[payment status] check failed:', err)
    return null
  }
}

// ---------------- Any business: a quote of plain line items ----------------

export interface OfferLine {
  name: string
  qty: number
  price: number
}

export interface OfferInput {
  lines: OfferLine[]
  shipping: number
  discount: number
  currency: string
  business: string
  note: string
}

export function offerTotal(o: Pick<OfferInput, 'lines' | 'shipping' | 'discount'>): number {
  const goods = o.lines.reduce((a, l) => a + l.qty * l.price, 0)
  return Math.max(0, Math.round((goods - o.discount + o.shipping) * 100) / 100)
}

export function buildOfferInvoice(o: OfferInput) {
  const cur = o.currency
  return {
    detail: { currency_code: cur, note: o.note.slice(0, 4000) },
    invoicer: { business_name: o.business.slice(0, 100) },
    items: o.lines.map((l) => ({
      name: l.name.slice(0, 200),
      quantity: String(l.qty),
      unit_amount: { currency_code: cur, value: money(l.price) },
      unit_of_measure: 'QUANTITY',
    })),
    amount: {
      breakdown: {
        ...(o.discount > 0 ? { discount: { invoice_discount: { amount: { currency_code: cur, value: money(o.discount) } } } } : {}),
        ...(o.shipping > 0 ? { shipping: { amount: { currency_code: cur, value: money(o.shipping) } } } : {}),
      },
    },
  }
}

/** PayPal invoice link for a plain quote. Null (never throws) when PayPal isn't set up or fails. */
export async function createOfferPaymentLink(o: OfferInput): Promise<{ result: PaymentLinkResult | null; error?: string }> {
  if (!paypalConfigured()) return { result: null, error: 'PayPal is not connected' }
  try {
    const token = await paypalToken()
    const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Prefer: 'return=representation' }
    const created = await fetchJson(`${paypalBase()}/v2/invoicing/invoices`, { method: 'POST', headers, body: JSON.stringify(buildOfferInvoice(o)) })
    const inv = created.data as { id?: string; href?: string } | null
    const id = inv?.id ?? inv?.href?.split('/').pop()
    if (created.status >= 300 || !id) throw new Error(`PayPal create invoice failed (${created.status})`)
    const sent = await fetchJson(`${paypalBase()}/v2/invoicing/invoices/${id}/send`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ send_to_invoicer: true, send_to_recipient: false }),
    })
    const link = sent.data as { href?: string; rel?: string; links?: { href: string; rel: string }[] } | null
    const url = (link?.rel === 'payer-view' ? link.href : undefined) ?? link?.links?.find((l) => l.rel === 'payer-view')?.href
    if (sent.status >= 300 || !url) throw new Error(`PayPal send invoice failed (${sent.status})`)
    return { result: { provider: 'paypal', url, reference: id } }
  } catch (e) {
    return { result: null, error: e instanceof Error ? e.message : String(e) }
  }
}
