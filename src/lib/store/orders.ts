// Website orders: payment settings, starting a PayPal payment and
// settling it (on the buyer's return, and again from the scheduler for
// buyers who closed the tab after approving).

import type { SupabaseClient } from '@supabase/supabase-js'
import { decrypt } from '@/lib/whatsapp/encryption'
import { alertOwner } from '@/lib/sales/owner-alert'
import { capturePaypalOrder, getPaypalOrder, type PaypalCreds } from './paypal'

export interface PaymentSettings {
  enabled: boolean
  creds: PaypalCreds | null
}

export async function loadPayments(db: SupabaseClient, accountId: string): Promise<PaymentSettings> {
  const { data, error } = await db
    .from('store_payments')
    .select('checkout_enabled, paypal_client_id, paypal_secret_enc, paypal_env')
    .eq('account_id', accountId)
    .maybeSingle()
  if (error || !data) return { enabled: false, creds: null }
  let creds: PaypalCreds | null = null
  if (data.paypal_client_id && data.paypal_secret_enc) {
    try {
      creds = { clientId: data.paypal_client_id, secret: decrypt(data.paypal_secret_enc), env: data.paypal_env === 'sandbox' ? 'sandbox' : 'live' }
    } catch {
      creds = null
    }
  }
  return { enabled: Boolean(data.checkout_enabled && creds), creds }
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
  return (process.env.NEXT_PUBLIC_SITE_URL || 'https://crm.arrowexim.com').replace(/\/$/, '')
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
  discount_code?: string | null
}

const BASE = 'id, account_id, number, status, total, buyer_name, buyer_email, country, provider_order_id'
const SELECT = `${BASE}, discount_code`

/**
 * Settle one pending order: capture it if the buyer approved, mark it paid
 * only when PayPal captured the full total. Returns the order's status.
 */
export async function settleOrder(db: SupabaseClient, order: StoreOrderRow, creds: PaypalCreds, opts: { capture: boolean }): Promise<string> {
  if (order.status !== 'pending' || !order.provider_order_id) return order.status
  const look = await getPaypalOrder(creds, order.provider_order_id)
  let res = look
  if (look.status === 'APPROVED' && opts.capture) res = await capturePaypalOrder(creds, order.provider_order_id)
  const now = new Date().toISOString()
  if (res.status === 'COMPLETED' && res.captureId) {
    if (res.amount === null || Math.abs(res.amount - Number(order.total)) > 0.009) {
      await db.from('store_orders').update({ status: 'failed', provider_capture_id: res.captureId, note: `PayPal captured ${res.amount ?? '?'} but the order total is ${order.total}. Check PayPal before shipping.`, updated_at: now }).eq('id', order.id).eq('status', 'pending')
      return 'failed'
    }
    const { data: won } = await db
      .from('store_orders')
      .update({ status: 'paid', provider_capture_id: res.captureId, paid_at: now, updated_at: now })
      .eq('id', order.id)
      .eq('status', 'pending')
      .select('id')
    if (won?.length) {
      if (order.discount_code) await db.rpc('use_store_discount', { p_account: order.account_id, p_code: order.discount_code }).then(() => undefined, () => undefined)
      await alertOwner({
        accountId: order.account_id,
        kind: 'payment',
        priority: 'high',
        title: `Website order ${order.number} paid: $${Number(order.total).toFixed(2)}`,
        message: `${order.buyer_name ?? 'A buyer'}${order.country ? ` (${order.country})` : ''} paid with PayPal. Pack and ship it from Online store → Orders.`,
        click: '/store/orders?view=unfulfilled',
      }).catch(() => undefined)
    }
    return 'paid'
  }
  if (res.status === 'VOIDED') {
    await db.from('store_orders').update({ status: 'cancelled', updated_at: now }).eq('id', order.id).eq('status', 'pending')
    return 'cancelled'
  }
  return 'pending'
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
    const c = creds.get(o.account_id)!.creds
    if (!c) continue
    try {
      if ((await settleOrder(db, o, c, { capture: true })) === 'paid') out.paid++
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
