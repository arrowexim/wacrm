// Website orders: payment settings, starting a PayPal payment and
// settling it (on the buyer's return, and again from the scheduler for
// buyers who closed the tab after approving).

import type { SupabaseClient } from '@supabase/supabase-js'
import { decrypt } from '@/lib/whatsapp/encryption'
import { soldOutIds } from '@/lib/inventory/managed'
import { alertOwner } from '@/lib/sales/owner-alert'
import { capturePaypalOrder, getPaypalOrder, type PaypalCreds } from './paypal'
import { getRazorpayLink, getStripeSession, type RazorpayCreds } from './providers'
import type { RegionPrefs } from './regions'
import { GATEWAYS, GATEWAY_IDS, getGatewayPayment, isGateway, type GatewayCreds, type GatewayId } from './gateways'

export type PayMethod = 'paypal' | 'stripe' | 'razorpay' | 'cod' | 'manual' | GatewayId

export const METHOD_LABEL: Record<PayMethod, string> = {
  paypal: 'PayPal',
  stripe: 'Card',
  razorpay: 'UPI, cards and net banking',
  cod: 'Cash on delivery',
  manual: 'Bank or UPI transfer',
  ...(Object.fromEntries(GATEWAY_IDS.map((id) => [id, GATEWAYS[id].checkoutLabel])) as Record<GatewayId, string>),
}

export interface GatewaySetting { creds: GatewayCreds; currency: string }

export interface PaymentSettings {
  /** Checkout is open and at least one way to pay is ready. */
  enabled: boolean
  /** Ready ways to pay, in the order buyers see them. */
  methods: PayMethod[]
  /** PayPal keys (also used to settle older PayPal orders when PayPal is off). */
  creds: PaypalCreds | null
  stripe: string | null
  razorpay: RazorpayCreds | null
  cod: { note: string } | null
  manual: { title: string; details: string } | null
  /** Cashfree, Mollie, Flutterwave, Paystack: ready ones only (keys saved). */
  gateways: Partial<Record<GatewayId, GatewaySetting & { on: boolean }>>
  /** Regional ways to pay the store shows in every country ("all"). */
  regions: RegionPrefs
}

const dec = (v: string | null | undefined) => {
  if (!v) return null
  try {
    return decrypt(v)
  } catch {
    return null
  }
}

export async function loadPayments(db: SupabaseClient, accountId: string): Promise<PaymentSettings> {
  const none: PaymentSettings = { enabled: false, methods: [], creds: null, stripe: null, razorpay: null, cod: null, manual: null, gateways: {}, regions: {} }
  const PAY_COLS = 'checkout_enabled, paypal_client_id, paypal_secret_enc, paypal_env, paypal_on, stripe_on, stripe_secret_enc, razorpay_on, razorpay_key_id, razorpay_secret_enc, cod_on, cod_note, manual_on, manual_title, manual_details'
  let { data, error } = await db
    .from('store_payments')
    .select(`${PAY_COLS}, gateways`)
    .eq('account_id', accountId)
    .maybeSingle()
  // Before migration 120: no more gateways.
  if (error) ({ data, error } = await db.from('store_payments').select(PAY_COLS).eq('account_id', accountId).maybeSingle())
  // Before migration 118: PayPal only.
  if (error) ({ data, error } = await db.from('store_payments').select('checkout_enabled, paypal_client_id, paypal_secret_enc, paypal_env').eq('account_id', accountId).maybeSingle())
  if (error || !data) return none
  const d = data as Record<string, unknown>
  const paypalSecret = d.paypal_client_id ? dec(d.paypal_secret_enc as string) : null
  const creds: PaypalCreds | null = paypalSecret ? { clientId: d.paypal_client_id as string, secret: paypalSecret, env: d.paypal_env === 'sandbox' ? 'sandbox' : 'live' } : null
  const stripe = dec(d.stripe_secret_enc as string)
  const rzSecret = d.razorpay_key_id ? dec(d.razorpay_secret_enc as string) : null
  const razorpay = rzSecret ? { keyId: d.razorpay_key_id as string, secret: rzSecret } : null
  const out: PaymentSettings = {
    ...none,
    creds,
    stripe,
    razorpay,
    cod: d.cod_on === true ? { note: (d.cod_note as string | null) ?? '' } : null,
    manual: d.manual_on === true && d.manual_details ? { title: (d.manual_title as string | null) || 'Bank or UPI transfer', details: d.manual_details as string } : null,
  }
  if (creds && d.paypal_on !== false) out.methods.push('paypal')
  if (stripe && d.stripe_on === true) out.methods.push('stripe')
  if (razorpay && d.razorpay_on === true) out.methods.push('razorpay')
  const gw = (d.gateways && typeof d.gateways === 'object' ? d.gateways : {}) as Record<string, { on?: boolean; key_id?: string | null; secret_enc?: string; currency?: string; extra?: string | null; env?: 'live' | 'test' | null }>
  const reg = (gw as Record<string, unknown>)._regions
  if (reg && typeof reg === 'object') for (const [k, v] of Object.entries(reg as Record<string, unknown>)) if (v === 'all' || v === 'region') out.regions[k] = v
  for (const id of GATEWAY_IDS) {
    const g = gw[id]
    const secret = g?.secret_enc ? dec(g.secret_enc) : null
    if (!secret) continue
    const currency = g?.currency && GATEWAYS[id].currencies.includes(g.currency) ? g.currency : GATEWAYS[id].defaultCurrency
    out.gateways[id] = { creds: { keyId: g?.key_id ?? null, secret, extra: g?.extra ?? null, env: g?.env ?? null }, currency, on: g?.on === true }
    if (g?.on === true) out.methods.push(id)
  }
  if (out.cod) out.methods.push('cod')
  if (out.manual) out.methods.push('manual')
  out.enabled = Boolean(d.checkout_enabled) && out.methods.length > 0
  return out
}

/** Shipping, taxes and customer-account settings (defaults before migration 114 or when unset). */
export async function loadStoreSettings(db: SupabaseClient, accountId: string) {
  const { cleanCustomers, cleanShipping, cleanTax } = await import('./settings')
  const { data, error } = await db.from('store_payments').select('shipping_settings, tax_settings, customer_settings').eq('account_id', accountId).maybeSingle()
  const row = error ? null : (data as { shipping_settings?: unknown; tax_settings?: unknown; customer_settings?: unknown } | null)
  return { shipping: cleanShipping(row?.shipping_settings), tax: cleanTax(row?.tax_settings), customers: cleanCustomers(row?.customer_settings), ready: !error }
}

/** The address buyers see, so PayPal sends them back to the same site (and later, a custom domain). */
export function publicOrigin(request: Request): string {
  const h = request.headers
  const host = (h.get('x-forwarded-host') ?? h.get('host') ?? '').split(',')[0].trim()
  const proto = (h.get('x-forwarded-proto') ?? '').split(',')[0].trim() || 'https'
  if (host && /^[a-z0-9.-]+(:\d+)?$/i.test(host)) return `${proto === 'http' && host.startsWith('localhost') ? 'http' : 'https'}://${host}`
  return (process.env.NEXT_PUBLIC_SITE_URL || 'https://orchidbird.com').replace(/\/$/, '')
}

export interface StoreOrderRow {
  id: string
  account_id: string
  number: string
  status: string
  total: number
  buyer_name: string | null
  buyer_email: string | null
  country: string | null
  provider_order_id: string | null
  provider?: string | null
  charged_amount?: number | null
  charged_currency?: string | null
  discount_code?: string | null
  lines?: unknown
}

const BASE = 'id, account_id, number, status, total, buyer_name, buyer_email, country, provider_order_id, lines'
const SELECT = `${BASE}, discount_code, provider, charged_amount, charged_currency`

/** Counted options of this order that are now below zero: more was sold than there is. */
async function oversold(db: SupabaseClient, order: StoreOrderRow): Promise<string> {
  try {
    const ids = (Array.isArray(order.lines) ? (order.lines as { variantId?: unknown }[]) : []).map((l) => l?.variantId).filter((x): x is string => typeof x === 'string' && /^[0-9a-f-]{36}$/i.test(x))
    if (!ids.length) return ''
    const counted = [...(await soldOutIds(db, order.account_id, ids))]
    if (!counted.length) return ''
    const { data } = await db.from('product_variants').select('name, qty, products(name)').eq('account_id', order.account_id).in('id', counted).lt('qty', 0)
    const names = ((data ?? []) as unknown as { name: string; qty: number; products: { name: string } | null }[]).map((v) => `${v.products?.name ?? 'Product'}${v.name === 'Default' ? '' : ` (${v.name})`}: ${Math.abs(Number(v.qty))} short`)
    return names.length ? ` Sold more than you have in stock: ${names.join(', ')}.` : ''
  } catch {
    return ''
  }
}

// The stock follows the status by itself: a database trigger (migration 125)
// lowers it when an order becomes paid and puts it back on cancel or refund.
async function markPaid(db: SupabaseClient, order: StoreOrderRow, captureId: string, how: string): Promise<'paid'> {
  const now = new Date().toISOString()
  const { data: won } = await db
    .from('store_orders')
    .update({ status: 'paid', provider_capture_id: captureId.slice(0, 200), paid_at: now, updated_at: now })
    .eq('id', order.id)
    .in('status', ['pending', 'awaiting_payment'])
    .select('id')
  if (won?.length) {
    if (order.discount_code) await db.rpc('use_store_discount', { p_account: order.account_id, p_code: order.discount_code }).then(() => undefined, () => undefined)
    await alertOwner({
      accountId: order.account_id,
      kind: 'payment',
      priority: 'high',
      title: `Website order ${order.number} paid: $${Number(order.total).toFixed(2)}`,
      message: `${order.buyer_name ?? 'A buyer'}${order.country ? ` (${order.country})` : ''} paid ${how}. Pack and ship it from Online store → Orders.${await oversold(db, order)}`,
      click: '/store/orders?view=unfulfilled',
    }).catch(() => undefined)
  }
  return 'paid'
}

async function mismatch(db: SupabaseClient, order: StoreOrderRow, captureId: string | null, what: string): Promise<'failed'> {
  await db.from('store_orders').update({ status: 'failed', ...(captureId ? { provider_capture_id: captureId } : {}), note: what.slice(0, 1000), updated_at: new Date().toISOString() }).eq('id', order.id).eq('status', 'pending')
  return 'failed'
}

/** What the provider should have charged for this order (its own currency when it differs). */
const expected = (o: StoreOrderRow) => ({ amount: Number(o.charged_amount ?? o.total), currency: (o.charged_currency ?? 'USD').toUpperCase() })

/**
 * Settle one pending online order: ask the provider whether it was paid,
 * capture it (PayPal) if the buyer approved, and mark it paid only when
 * the full amount came in. Returns the order's status.
 */
export async function settleOrder(db: SupabaseClient, order: StoreOrderRow, pay: PaymentSettings, opts: { capture: boolean }): Promise<string> {
  if (order.status !== 'pending' || !order.provider_order_id) return order.status
  const provider = order.provider ?? 'paypal'
  const want = expected(order)
  if (provider === 'stripe') {
    if (!pay.stripe) return 'pending'
    const st = await getStripeSession(pay.stripe, order.provider_order_id)
    if (!st.paid) return 'pending'
    if (st.amount === null || Math.abs(st.amount - want.amount) > 0.009 || st.currency !== want.currency) {
      return mismatch(db, order, order.provider_order_id, `Stripe took ${st.currency ?? ''} ${st.amount ?? '?'} but the order is ${want.currency} ${want.amount}. Check Stripe before shipping.`)
    }
    return markPaid(db, order, order.provider_order_id, 'by card (Stripe)')
  }
  if (provider === 'razorpay') {
    if (!pay.razorpay) return 'pending'
    const st = await getRazorpayLink(pay.razorpay, order.provider_order_id)
    if (st.cancelled) {
      await db.from('store_orders').update({ status: 'cancelled', updated_at: new Date().toISOString() }).eq('id', order.id).eq('status', 'pending')
      return 'cancelled'
    }
    if (!st.paid) return 'pending'
    if (st.amount === null || Math.abs(st.amount - want.amount) > 0.009 || (st.currency ?? '').toUpperCase() !== want.currency) {
      return mismatch(db, order, order.provider_order_id, `Razorpay took ${st.currency ?? ''} ${st.amount ?? '?'} but the order is ${want.currency} ${want.amount}. Check Razorpay before shipping.`)
    }
    return markPaid(db, order, order.provider_order_id, 'with Razorpay')
  }
  if (isGateway(provider)) {
    const g = pay.gateways[provider]
    if (!g) return 'pending'
    const st = await getGatewayPayment(provider, g.creds, order.provider_order_id)
    if (st.cancelled) {
      await db.from('store_orders').update({ status: 'cancelled', updated_at: new Date().toISOString() }).eq('id', order.id).eq('status', 'pending')
      return 'cancelled'
    }
    if (!st.paid) return 'pending'
    const name = GATEWAYS[provider].name
    if (st.amount === null || st.amount + 0.009 < want.amount || (st.currency ?? '').toUpperCase() !== want.currency) {
      return mismatch(db, order, order.provider_order_id, `${name} took ${st.currency ?? ''} ${st.amount ?? '?'} but the order is ${want.currency} ${want.amount}. Check ${name} before shipping.`)
    }
    return markPaid(db, order, order.provider_order_id, `with ${name}`)
  }
  // PayPal
  const creds = pay.creds
  if (!creds) return 'pending'
  const look = await getPaypalOrder(creds, order.provider_order_id)
  let res = look
  if (look.status === 'APPROVED' && opts.capture) res = await capturePaypalOrder(creds, order.provider_order_id)
  if (res.status === 'COMPLETED' && res.captureId) {
    if (res.amount === null || Math.abs(res.amount - want.amount) > 0.009) {
      return mismatch(db, order, res.captureId, `PayPal captured ${res.amount ?? '?'} but the order is ${want.currency} ${want.amount}. Check PayPal before shipping.`)
    }
    return markPaid(db, order, res.captureId, 'with PayPal')
  }
  if (res.status === 'VOIDED') {
    await db.from('store_orders').update({ status: 'cancelled', updated_at: new Date().toISOString() }).eq('id', order.id).eq('status', 'pending')
    return 'cancelled'
  }
  return 'pending'
}

/** Cash on delivery or a transfer: the merchant confirms the money came in. */
export async function markOrderPaidByHand(db: SupabaseClient, order: StoreOrderRow): Promise<string> {
  if (order.status !== 'awaiting_payment') return order.status
  return markPaid(db, order, `manual-${Date.now()}`, order.provider === 'cod' ? 'cash on delivery' : order.provider === 'whatsapp' ? 'for a WhatsApp order' : 'by transfer')
}

/**
 * The merchant cancels an order, or records that they refunded it. No money
 * moves here. Returns the new status, or null when the order can't be closed
 * this way (for example someone else just did it).
 */
export async function closeOrder(db: SupabaseClient, order: StoreOrderRow, to: 'cancelled' | 'refunded'): Promise<string | null> {
  const { data, error } = await db
    .from('store_orders')
    .update({ status: to, updated_at: new Date().toISOString() })
    .eq('id', order.id)
    .eq('account_id', order.account_id)
    .in('status', to === 'refunded' ? ['paid'] : ['paid', 'awaiting_payment'])
    .select('id')
  if (error) throw new Error(error.message)
  return data?.length ? to : null
}

/** Scheduler: settle orders the buyer approved but never came back from. Pending orders older than 3 days are closed. */
export async function settlePendingOrders(db: SupabaseClient): Promise<{ paid: number; closed: number }> {
  const out = { paid: 0, closed: 0 }
  const since = new Date(Date.now() - 3 * 86_400_000).toISOString()
  const pending = (cols: string) => db.from('store_orders').select(cols).eq('status', 'pending').gte('created_at', since).not('provider_order_id', 'is', null).limit(200)
  let { data, error } = await pending(SELECT)
  // Before migration 108 there is no discount_code column.
  if (error) ({ data, error } = await pending(BASE))
  if (error) return out
  const creds = new Map<string, PaymentSettings>()
  for (const o of (data ?? []) as unknown as StoreOrderRow[]) {
    if (!creds.has(o.account_id)) creds.set(o.account_id, await loadPayments(db, o.account_id))
    try {
      if ((await settleOrder(db, o, creds.get(o.account_id)!, { capture: true })) === 'paid') out.paid++
    } catch (e) {
      console.warn('[store orders] settle failed', o.number, e)
    }
  }
  const { data: old } = await db
    .from('store_orders')
    .update({ status: 'cancelled', updated_at: new Date().toISOString() })
    .eq('status', 'pending')
    .lt('created_at', since)
    .select('id')
  out.closed = old?.length ?? 0
  return out
}

export async function findOrder(db: SupabaseClient, accountId: string, id: string): Promise<StoreOrderRow | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null
  const one = (cols: string) => db.from('store_orders').select(cols).eq('id', id).eq('account_id', accountId).maybeSingle()
  const first = await one(SELECT)
  const data = first.error ? (await one(BASE)).data : first.data
  return (data as unknown as StoreOrderRow | null) ?? null
}
