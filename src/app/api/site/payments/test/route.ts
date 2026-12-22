import { getClientIp } from '@/lib/rate-limit'
import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { loadPayments, publicOrigin } from '@/lib/store/orders'
import { capturePaypalOrder, createPaypalOrder, getPaypalOrder } from '@/lib/store/paypal'
import { createRazorpayLink, createStripeSession, getRazorpayLink, getStripeSession } from '@/lib/store/providers'
import { createGatewayPayment, GATEWAYS, getGatewayPayment, isGateway, isTestKey } from '@/lib/store/gateways'

// A small test payment, so a merchant can see a gateway really works
// before buyers use it. With test keys no real money moves; with live keys
// it is a real payment of the smallest sensible amount (the screen says so
// first, and the merchant refunds it in the gateway's own dashboard).
//
//   POST { method }            → { url, id, amount, currency, test }
//   GET  ?method=…&id=…        → { paid, cancelled, amount, currency }

const SMALL: Record<string, number> = { USD: 1, EUR: 1, GBP: 1, CHF: 1, INR: 10, NGN: 100, GHS: 5, KES: 50, ZAR: 10, UGX: 1000, TZS: 1000, RWF: 500, XAF: 500, XOF: 500, SEK: 10, DKK: 10, NOK: 10, PLN: 5 }

export async function POST(request: Request) {
  let ctx
  try {
    ctx = await requireRole('admin')
  } catch (err) {
    return toErrorResponse(err)
  }
  const b = (await request.json().catch(() => null)) as { method?: string } | null
  const method = b?.method ?? ''
  const db = supabaseAdmin()
  const pay = await loadPayments(db, ctx.accountId)
  const { data: user } = await db.auth.admin.getUserById(ctx.userId)
  const email = user?.user?.email ?? 'test@example.com'
  const back = `${publicOrigin(request)}/store/payments?test=${encodeURIComponent(method)}`
  const reference = `TEST-${Date.now().toString(36).toUpperCase()}`
  const brand = 'OrchidBird test'
  try {
    if (method === 'stripe') {
      if (!pay.stripe) return NextResponse.json({ error: 'Save your Stripe key first.' }, { status: 400 })
      const s = await createStripeSession(pay.stripe, { total: 1, currency: 'USD', reference, brand, email, successUrl: back, cancelUrl: back })
      return NextResponse.json({ url: s.url, id: s.id, amount: 1, currency: 'USD', test: /^[sr]k_test_/.test(pay.stripe) })
    }
    if (method === 'razorpay') {
      if (!pay.razorpay) return NextResponse.json({ error: 'Save your Razorpay keys first.' }, { status: 400 })
      const l = await createRazorpayLink(pay.razorpay, { total: 10, currency: 'INR', reference, brand, name: 'Test buyer', email, phone: null, callbackUrl: back })
      return NextResponse.json({ url: l.url, id: l.id, amount: 10, currency: 'INR', test: pay.razorpay.keyId.startsWith('rzp_test_') })
    }
    if (method === 'paypal') {
      if (!pay.creds) return NextResponse.json({ error: 'Save your PayPal keys first.' }, { status: 400 })
      const o = await createPaypalOrder(
        pay.creds,
        {
          intent: 'CAPTURE',
          purchase_units: [{ reference_id: reference, description: 'OrchidBird test payment', amount: { currency_code: 'USD', value: '1.00' } }],
          payment_source: { paypal: { experience_context: { brand_name: brand, user_action: 'PAY_NOW', shipping_preference: 'NO_SHIPPING', return_url: back, cancel_url: back } } },
        },
        `test-${reference}`,
      )
      return NextResponse.json({ url: o.approveUrl, id: o.id, amount: 1, currency: 'USD', test: pay.creds.env === 'sandbox' })
    }
    if (isGateway(method)) {
      const g = pay.gateways[method]
      if (!g) return NextResponse.json({ error: `Save your ${GATEWAYS[method].name} keys first.` }, { status: 400 })
      const amount = SMALL[g.currency] ?? 1
      const p = await createGatewayPayment(method, g.creds, { amount, currency: g.currency, reference, brand, name: 'Test buyer', email, phone: GATEWAYS[method].requiresPhone ? '9999999999' : null, returnUrl: back, ip: getClientIp(request) })
      return NextResponse.json({ url: p.url, id: p.id, amount, currency: g.currency, test: isTestKey(method, g.creds.secret, g.creds) })
    }
    return NextResponse.json({ error: 'This way to pay has no test payment.' }, { status: 400 })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'The gateway did not open a payment page.' }, { status: 502 })
  }
}

export async function GET(request: Request) {
  let ctx
  try {
    ctx = await requireRole('admin')
  } catch (err) {
    return toErrorResponse(err)
  }
  const q = new URL(request.url).searchParams
  const method = q.get('method') ?? ''
  const id = (q.get('id') ?? '').slice(0, 200)
  if (!id) return NextResponse.json({ error: 'No test payment to check.' }, { status: 400 })
  const pay = await loadPayments(supabaseAdmin(), ctx.accountId)
  try {
    if (method === 'stripe' && pay.stripe) {
      const s = await getStripeSession(pay.stripe, id)
      return NextResponse.json({ paid: s.paid, cancelled: !s.open && !s.paid, amount: s.amount, currency: s.currency })
    }
    if (method === 'razorpay' && pay.razorpay) {
      const s = await getRazorpayLink(pay.razorpay, id)
      return NextResponse.json({ paid: s.paid, cancelled: s.cancelled, amount: s.amount, currency: s.currency })
    }
    if (method === 'paypal' && pay.creds) {
      let s = await getPaypalOrder(pay.creds, id)
      if (s.status === 'APPROVED') s = await capturePaypalOrder(pay.creds, id)
      return NextResponse.json({ paid: s.status === 'COMPLETED', cancelled: s.status === 'VOIDED', amount: s.amount, currency: 'USD' })
    }
    if (isGateway(method) && pay.gateways[method]) {
      const s = await getGatewayPayment(method, pay.gateways[method]!.creds, id)
      return NextResponse.json(s)
    }
    return NextResponse.json({ error: 'Save the keys first.' }, { status: 400 })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Could not check the payment.' }, { status: 502 })
  }
}
