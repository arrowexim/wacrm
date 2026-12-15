import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { isShareToken } from '@/lib/share'
import { checkoutLink } from '@/lib/site/public'
import { quoteOrder, QuoteError } from '@/lib/sales/pricing'
import { resolveCatalogItems } from '@/lib/sales/catalog'
import { basketToOrder, cleanBuyer, orderNumber, CheckoutError } from '@/lib/store/checkout'
import { buildPaypalOrder, createPaypalOrder } from '@/lib/store/paypal'
import { loadPayments, loadStoreSettings, publicOrigin } from '@/lib/store/orders'
import { finalizeQuote, type FinalQuote } from '@/lib/store/settings'
import { customerCookieName, loadCustomer, readCustomer } from '@/lib/store/customer-session'
import { cookies } from 'next/headers'
import { applyCode, cleanCode, codeProblem, findCode, type CodedQuote } from '@/lib/store/discounts'

// Public: the storefront basket's checkout.
//   { action: 'quote', lines, shipping }            → server-priced breakdown
//   { action: 'pay', lines, shipping, buyer }       → saves the order, returns PayPal's approve link
// Prices always come from the server. Light per-address rate limit.
const hits = new Map<string, number[]>()
function limited(key: string, max: number): boolean {
  const now = Date.now()
  const recent = (hits.get(key) ?? []).filter((t) => now - t < 10 * 60_000)
  recent.push(now)
  hits.set(key, recent)
  if (hits.size > 5000) hits.clear()
  return recent.length > max
}

const closed = () => NextResponse.json({ error: 'This store is closed.' }, { status: 404 })

export async function POST(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  if (!isShareToken(token)) return closed()
  const link = await checkoutLink(token)
  if (!link) return closed()
  if (link.locked) return NextResponse.json({ error: 'Enter the store password first.' }, { status: 403 })
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
  const action = body?.action === 'pay' ? 'pay' : 'quote'
  const ip = (request.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'unknown'
  if (limited(`${action}:${token}:${ip}`, action === 'pay' ? 8 : 60)) return NextResponse.json({ error: 'Too many tries. Please wait a few minutes.' }, { status: 429 })

  const db = supabaseAdmin()
  const payments = await loadPayments(db, link.accountId)
  if (!payments.enabled || !payments.creds) return NextResponse.json({ error: 'Online payment is not open on this store yet. Send your order on WhatsApp instead.' }, { status: 409 })

  const settings = await loadStoreSettings(db, link.accountId)
  const jar = await cookies()
  const customer = settings.customers.mode === 'off' ? null : await loadCustomer(db, link.accountId, readCustomer(jar.get(customerCookieName(token))?.value, link.accountId))
  let quote: CodedQuote
  try {
    const order = await resolveCatalogItems(db, link.accountId, basketToOrder(body?.lines, body?.shipping)).catch((e) => {
      throw new CheckoutError(e instanceof Error && /not found|not for sale|Marketplace/.test(e.message) ? 'A product in your basket is no longer for sale.' : 'Your basket could not be priced.')
    })
    quote = quoteOrder(order)
  } catch (e) {
    if (e instanceof CheckoutError || e instanceof QuoteError) return NextResponse.json({ error: e.message }, { status: 400 })
    throw e
  }
  // Discount code (optional): checked on every quote and again on pay.
  const code = cleanCode(body?.code)
  let codeError: string | null = null
  if (code) {
    const d = await findCode(db, link.accountId, code).catch(() => null)
    codeError = codeProblem(d, quote.subtotal - quote.discount)
    if (!codeError && d) quote = applyCode(quote, d)
  }
  const rateId = typeof body?.rate === 'string' ? body.rate.slice(0, 40) : null
  const where = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : null)
  if (action === 'quote') {
    const final = finalizeQuote(quote, settings, { country: where(body?.country, 2), state: where(body?.state, 60), rateId })
    return NextResponse.json({
      quote: final,
      codeError,
      account: settings.customers.mode === 'off' ? null : { mode: settings.customers.mode, signedIn: Boolean(customer), welcome: settings.customers.welcome, customer: customer ? { email: customer.email, name: customer.name, phone: customer.phone, address: customer.address } : null },
    })
  }
  if (code && codeError) return NextResponse.json({ error: codeError }, { status: 400 })
  if (settings.customers.mode === 'required' && !customer) return NextResponse.json({ error: 'Please sign in to your account to place an order.', signIn: true }, { status: 401 })

  let buyer
  try {
    buyer = cleanBuyer((body?.buyer ?? null) as Record<string, unknown> | null)
  } catch (e) {
    if (e instanceof CheckoutError) return NextResponse.json({ error: e.message }, { status: 400 })
    throw e
  }
  const final: FinalQuote = finalizeQuote(quote, settings, { country: buyer.shipTo.country, state: buyer.shipTo.state, rateId })
  if (final.shipError || !final.shippingRateId) return NextResponse.json({ error: final.shipError ?? 'Pick a delivery option.' }, { status: 400 })

  const number = orderNumber()
  const record: Record<string, unknown> = {
      account_id: link.accountId,
      number,
      status: 'pending',
      currency: 'USD',
      lines: final.lines,
      pieces: final.pieces,
      subtotal: final.subtotal,
      discount: final.discount,
      shipping: final.shipping,
      shipping_method: final.shippingName.slice(0, 80) || final.shippingMethod,
      fee: final.fee,
      total: final.total,
      buyer_name: buyer.name,
      buyer_email: buyer.email,
      buyer_phone: buyer.phone,
      country: buyer.shipTo.country,
      ship_to: buyer.shipTo,
      note: buyer.note,
      store_token: token,
      ...(final.code ? { discount_code: final.code } : {}),
  }
  const extra = { tax: final.tax, tax_included: final.taxIncluded, duties: final.duties, ...(customer ? { customer_id: customer.id } : {}) }
  let { data: row, error } = await db.from('store_orders').insert({ ...record, ...extra }).select('id').single()
  if (error && /column/i.test(error.message) && !final.duties && (final.taxIncluded || !final.tax)) {
    // Before migration 114: save without the new columns (nothing extra was charged).
    ;({ data: row, error } = await db.from('store_orders').insert(record).select('id').single())
  }
  if (error || !row) {
    console.error('[checkout] save failed', error)
    return NextResponse.json({ error: 'Something went wrong. Please try again.' }, { status: 500 })
  }

  if (customer) {
    // Keep the signed-in buyer's details for next time.
    await db.from('store_customers').update({ name: buyer.name, phone: buyer.phone, address: buyer.shipTo }).eq('id', customer.id)
  }
  const base = `${publicOrigin(request)}/c/${token}/checkout`
  try {
    const paypal = await createPaypalOrder(
      payments.creds,
      buildPaypalOrder(final, {
        reference: number,
        brand: link.title,
        shipTo: buyer.shipTo,
        returnUrl: `${base}/return?o=${row.id}`,
        cancelUrl: `${base}/return?o=${row.id}&cancel=1`,
      }),
      `store-${row.id}`,
    )
    await db.from('store_orders').update({ provider_order_id: paypal.id, updated_at: new Date().toISOString() }).eq('id', row.id)
    return NextResponse.json({ url: paypal.approveUrl, number })
  } catch (e) {
    console.error('[checkout] paypal failed', e)
    await db.from('store_orders').update({ status: 'failed', note: (e instanceof Error ? e.message : String(e)).slice(0, 1000), updated_at: new Date().toISOString() }).eq('id', row.id)
    return NextResponse.json({ error: 'PayPal could not start the payment. Please try again, or send your order on WhatsApp.' }, { status: 502 })
  }
}
