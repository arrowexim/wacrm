import { getClientIp } from '@/lib/rate-limit'
import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { isShareToken } from '@/lib/share'
import { checkoutLink } from '@/lib/site/public'
import { quoteOrder, QuoteError, type OrderInput } from '@/lib/sales/pricing'
import { resolveCatalogItems, SoldOutError } from '@/lib/sales/catalog'
import { basketToOrder, cleanBuyer, orderNumber, withVariants, CheckoutError } from '@/lib/store/checkout'
import { buildPaypalOrder, createPaypalOrder } from '@/lib/store/paypal'
import { loadPayments, loadStoreSettings, METHOD_LABEL, publicOrigin, type PayMethod } from '@/lib/store/orders'
import { alertOwner } from '@/lib/sales/owner-alert'
import { usesHairCatalog } from '@/lib/account/hair-catalog'
import { buyerCharge, chargeIn, createRazorpayLink, createStripeSession, PAYPAL_CURRENCIES } from '@/lib/store/providers'
import { createGatewayPayment, GATEWAYS, isGateway } from '@/lib/store/gateways'
import { methodsFor } from '@/lib/store/regions'
import { finalizeQuote, signInOpen, type FinalQuote } from '@/lib/store/settings'
import { applyWholesale, loadWholesale } from '@/lib/store/wholesale'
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
  if (!payments.enabled) return NextResponse.json({ error: 'Online payment is not open on this store yet. Send your order on WhatsApp instead.' }, { status: 409 })
  const methodList = (country: unknown) => methodsFor(payments.methods, typeof country === 'string' ? country : null, payments.regions).map((id) => ({
    id,
    label: id === 'manual' ? payments.manual!.title : METHOD_LABEL[id],
    note: id === 'cod' ? payments.cod!.note : id === 'manual' ? 'You will see the payment details after you place the order.' : isGateway(id) && GATEWAYS[id].requiresPhone ? 'Needs a phone number.' : '',
  }))

  const settings = await loadStoreSettings(db, link.accountId)
  const jar = await cookies()
  const customer = !signInOpen(settings.customers) ? null : await loadCustomer(db, link.accountId, readCustomer(jar.get(customerCookieName(token))?.value, link.accountId))
  let quote: CodedQuote
  let items: OrderInput['items']
  try {
    const order = await resolveCatalogItems(db, link.accountId, basketToOrder(body?.lines, body?.shipping, { hair: await usesHairCatalog(db, link.accountId) }), link.rates, { stock: true }).catch((e) => {
      if (e instanceof SoldOutError) throw new CheckoutError(e.message)
      throw new CheckoutError(e instanceof Error && /not found|not for sale|Marketplace/.test(e.message) ? 'A product in your basket is no longer for sale.' : 'Your basket could not be priced.')
    })
    items = order.items
    quote = quoteOrder(order)
    // The bulk discount is a store's own choice (off unless turned on).
    if (!settings.shipping.volume_discounts) quote = { ...quote, discountPct: 0, discount: 0 }
    // An approved trade buyer gets their wholesale price (when it beats the volume discount).
    if (customer && settings.customers.wholesale.on) {
      const trade = await loadWholesale(db, link.accountId, customer.id)
      if (trade?.status === 'approved') quote = applyWholesale(quote, Number(trade.discount_pct))
    }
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
      // Ways to pay for the buyer's country (all of them until a country is picked).
      methods: methodList(body?.country),
      account: !signInOpen(settings.customers) ? null : { mode: settings.customers.mode === 'off' ? 'optional' : settings.customers.mode, signedIn: Boolean(customer), welcome: settings.customers.welcome, customer: customer ? { email: customer.email, name: customer.name, phone: customer.phone, address: customer.address } : null },
    })
  }
  if (code && codeError) return NextResponse.json({ error: codeError }, { status: 400 })
  if (settings.customers.mode === 'required' && !customer) return NextResponse.json({ error: 'Please sign in to your account to place an order.', signIn: true }, { status: 401 })

  const method = (typeof body?.method === 'string' && (payments.methods as string[]).includes(body.method) ? body.method : payments.methods[0]) as PayMethod

  let buyer
  try {
    buyer = cleanBuyer((body?.buyer ?? null) as Record<string, unknown> | null)
  } catch (e) {
    if (e instanceof CheckoutError) return NextResponse.json({ error: e.message }, { status: 400 })
    throw e
  }
  if (!methodsFor(payments.methods, buyer.shipTo.country, payments.regions).includes(method)) {
    return NextResponse.json({ error: 'That way to pay is not available for your country. Please pick another.' }, { status: 400 })
  }
  if (isGateway(method) && GATEWAYS[method].requiresPhone && (buyer.phone ?? '').replace(/[^\d]/g, '').length < 10) {
    return NextResponse.json({ error: `Please add your phone number to pay with ${GATEWAYS[method].name}.` }, { status: 400 })
  }
  const final: FinalQuote = finalizeQuote(quote, settings, { country: buyer.shipTo.country, state: buyer.shipTo.state, rateId })
  if (final.shipError || !final.shippingRateId) return NextResponse.json({ error: final.shipError ?? 'Pick a delivery option.' }, { status: 400 })

  const number = orderNumber()
  const record: Record<string, unknown> = {
      account_id: link.accountId,
      number,
      status: 'pending',
      currency: 'USD',
      lines: withVariants(final.lines, items),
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
      provider: method,
      ...(method === 'cod' || method === 'manual' ? { status: 'awaiting_payment' } : {}),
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
  const back = `${base}/return?o=${row.id}`

  // Cash on delivery or a transfer: the order is placed; the merchant confirms payment later.
  if (method === 'cod' || method === 'manual') {
    await alertOwner({
      accountId: link.accountId,
      kind: 'order',
      priority: 'high',
      title: `New website order ${number}: $${final.total.toFixed(2)} (${METHOD_LABEL[method]})`,
      message: `${buyer.name}${buyer.shipTo.country ? ` (${buyer.shipTo.country})` : ''} ordered and will pay ${method === 'cod' ? 'cash on delivery' : 'by transfer'}. Mark it paid in Online store → Orders when the money arrives.`,
      click: '/store/orders',
    }).catch(() => undefined)
    return NextResponse.json({ url: back, number })
  }

  const fail = async (who: string, e: unknown) => {
    console.error(`[checkout] ${who} failed`, e)
    await db.from('store_orders').update({ status: 'failed', note: (e instanceof Error ? e.message : String(e)).slice(0, 1000), updated_at: new Date().toISOString() }).eq('id', row.id)
    return NextResponse.json({ error: `${who} could not start the payment. Please try again, or send your order on WhatsApp.` }, { status: 502 })
  }

  if (method === 'stripe') {
    try {
      // Stripe takes almost every currency: charge the buyer's own when the store has a rate for it.
      const charge = buyerCharge(final.total, body?.currency, link.rates, () => true, 'USD')
      const s = await createStripeSession(payments.stripe!, { total: charge.amount, currency: charge.currency, reference: number, brand: link.title, email: buyer.email, successUrl: back, cancelUrl: `${back}&cancel=1` })
      await db.from('store_orders').update({ provider_order_id: s.id, charged_currency: charge.currency, charged_amount: charge.amount, updated_at: new Date().toISOString() }).eq('id', row.id)
      return NextResponse.json({ url: s.url, number })
    } catch (e) {
      return fail('Stripe', e)
    }
  }

  if (method === 'razorpay') {
    try {
      // Razorpay works best in rupees: charge INR when the store has an INR rate in Markets.
      const charge = chargeIn(final.total, link.rates.some((r) => r.code === 'INR') ? 'INR' : 'USD', link.rates)
      const l = await createRazorpayLink(payments.razorpay!, { total: charge.amount, currency: charge.currency, reference: number, brand: link.title, name: buyer.name, email: buyer.email, phone: buyer.phone, callbackUrl: back })
      await db.from('store_orders').update({ provider_order_id: l.id, charged_currency: charge.currency, charged_amount: charge.amount, updated_at: new Date().toISOString() }).eq('id', row.id)
      return NextResponse.json({ url: l.url, number })
    } catch (e) {
      return fail('Razorpay', e)
    }
  }

  if (isGateway(method)) {
    const g = payments.gateways[method]!
    const name = GATEWAYS[method].name
    try {
      const info = GATEWAYS[method]
      const charge = buyerCharge(final.total, body?.currency, link.rates, (c) => info.buyerCurrency && info.currencies.includes(c), g.currency)
      const p = await createGatewayPayment(method, g.creds, { amount: charge.amount, currency: charge.currency, reference: number, brand: link.title, name: buyer.name, email: buyer.email, phone: buyer.phone, returnUrl: back, country: buyer.shipTo.country, ip: getClientIp(request) })
      await db.from('store_orders').update({ provider_order_id: p.id, charged_currency: charge.currency, charged_amount: charge.amount, updated_at: new Date().toISOString() }).eq('id', row.id)
      return NextResponse.json({ url: p.url, number })
    } catch (e) {
      return fail(name, e)
    }
  }

  try {
    // PayPal in the buyer's currency when it takes it; the item breakdown is in USD, so a
    // converted order sends just the total.
    const charge = buyerCharge(final.total, body?.currency, link.rates, (c) => PAYPAL_CURRENCIES.has(c), 'USD')
    const order = buildPaypalOrder(final, { reference: number, brand: link.title, shipTo: buyer.shipTo, returnUrl: back, cancelUrl: `${back}&cancel=1` })
    if (charge.currency !== 'USD') {
      const unit = order.purchase_units[0] as Record<string, unknown>
      delete unit.items
      unit.amount = { currency_code: charge.currency, value: charge.currency === 'JPY' || charge.currency === 'HUF' || charge.currency === 'TWD' ? String(Math.round(charge.amount)) : charge.amount.toFixed(2) }
    }
    const paypal = await createPaypalOrder(payments.creds!, order, `store-${row.id}`)
    await db.from('store_orders').update({ provider_order_id: paypal.id, charged_currency: charge.currency, charged_amount: charge.amount, updated_at: new Date().toISOString() }).eq('id', row.id)
    return NextResponse.json({ url: paypal.approveUrl, number })
  } catch (e) {
    return fail('PayPal', e)
  }
}
