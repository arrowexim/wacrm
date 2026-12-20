// OrchidBird plans and PayPal subscriptions. The platform's own PayPal REST
// app (PAYPAL_CLIENT_ID / PAYPAL_CLIENT_SECRET / PAYPAL_ENV in the hosting
// panel) takes the subscription payments.

import type { SupabaseClient } from '@supabase/supabase-js'
import { paypalAccessToken, paypalBase, type PaypalCreds } from '@/lib/store/paypal'

export interface Plan {
  key: string
  name: string
  blurb: string | null
  features: string[]
  price_usd: number | null
  paypal_plan_id: string | null
  paypal_plan_price: number | null
  active: boolean
  sort: number
}

export interface Billing {
  plan: string | null
  status: 'trialing' | 'active' | 'past_due' | 'cancelled' | 'comped'
  trial_ends_at: string | null
  paypal_subscription_id: string | null
  pending_plan: string | null
  current_period_end: string | null
}

export function platformCreds(): PaypalCreds | null {
  const id = process.env.PAYPAL_CLIENT_ID
  const secret = process.env.PAYPAL_CLIENT_SECRET
  if (!id || !secret) return null
  return { clientId: id, secret, env: process.env.PAYPAL_ENV === 'sandbox' ? 'sandbox' : 'live' }
}

/** The OrchidBird owner's login (ARROW EXIM). Always a platform admin, even before PLATFORM_ADMIN_EMAILS is set. */
export const PLATFORM_OWNER_EMAIL = 'sales@arrowexim.com'

/** People who run OrchidBird itself and may set plan prices, domain sales and other platform settings. */
export function isPlatformAdmin(email: string | null | undefined): boolean {
  if (!email) return false
  const list = (process.env.PLATFORM_ADMIN_EMAILS ?? '').split(',').map((e) => e.trim().toLowerCase()).filter(Boolean)
  return [...list, PLATFORM_OWNER_EMAIL].includes(email.trim().toLowerCase())
}

/** Can this account use the app fully? Trials and comped accounts can. */
export function hasAccess(b: Billing | null, now = Date.now()): boolean {
  if (!b) return true
  if (b.status === 'comped' || b.status === 'active') return true
  if (b.status === 'trialing') return !b.trial_ends_at || Date.parse(b.trial_ends_at) > now
  if (b.status === 'past_due' || b.status === 'cancelled') return !!b.current_period_end && Date.parse(b.current_period_end) > now
  return false
}

/**
 * Accounts among `accountIds` whose trial or plan has ended, for background
 * jobs (campaigns, automations, AI replies, social posts) to skip.
 * Accounts with no billing row, and any lookup error, count as allowed, so a
 * database hiccup never stops a paying customer's jobs.
 */
export async function lockedAccounts(db: SupabaseClient, accountIds: Array<string | null | undefined>, now = Date.now()): Promise<Set<string>> {
  const ids = [...new Set(accountIds.filter((v): v is string => !!v))]
  if (ids.length === 0) return new Set()
  try {
    const { data, error } = await db
      .from('account_billing')
      .select('account_id, plan, status, trial_ends_at, paypal_subscription_id, pending_plan, current_period_end')
      .in('account_id', ids)
    if (error || !Array.isArray(data)) return new Set()
    return new Set(
      (data as Array<Billing & { account_id: string }>).filter((b) => !hasAccess(b, now)).map((b) => b.account_id),
    )
  } catch {
    return new Set()
  }
}

/** True when this one account's trial or plan has ended. */
export async function isAccountLocked(db: SupabaseClient, accountId: string, now = Date.now()): Promise<boolean> {
  return (await lockedAccounts(db, [accountId], now)).has(accountId)
}

export function daysLeft(iso: string | null, now = Date.now()): number | null {
  if (!iso) return null
  return Math.max(0, Math.ceil((Date.parse(iso) - now) / 86_400_000))
}

async function pp(c: PaypalCreds, path: string, init: RequestInit & { body?: string }, requestId?: string): Promise<{ status: number; data: Record<string, unknown> | null }> {
  const token = await paypalAccessToken(c)
  const res = await fetch(`${paypalBase(c.env)}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Prefer: 'return=representation', ...(requestId ? { 'PayPal-Request-Id': requestId } : {}) },
  })
  const text = await res.text()
  let data: Record<string, unknown> | null = null
  try {
    data = text ? JSON.parse(text) : null
  } catch {
    data = null
  }
  return { status: res.status, data }
}

/** The PayPal billing plan for a plan at its current price; made on first use and when the price changes. */
export async function ensurePaypalPlan(db: SupabaseClient, c: PaypalCreds, plan: Plan): Promise<string> {
  if (!plan.price_usd) throw new Error('This plan has no price yet')
  if (plan.paypal_plan_id && Number(plan.paypal_plan_price) === Number(plan.price_usd)) return plan.paypal_plan_id
  const product = await pp(c, '/v1/catalogs/products', { method: 'POST', body: JSON.stringify({ name: `OrchidBird ${plan.name}`, type: 'SERVICE', category: 'SOFTWARE' }) }, `orchidra-product-${plan.key}`)
  const productId = product.data?.id as string | undefined
  if (product.status >= 300 || !productId) throw new Error(`PayPal product failed (${product.status})`)
  const price = Number(plan.price_usd).toFixed(2)
  const made = await pp(
    c,
    '/v1/billing/plans',
    {
      method: 'POST',
      body: JSON.stringify({
        product_id: productId,
        name: `OrchidBird ${plan.name} monthly`,
        status: 'ACTIVE',
        billing_cycles: [{ frequency: { interval_unit: 'MONTH', interval_count: 1 }, tenure_type: 'REGULAR', sequence: 1, total_cycles: 0, pricing_scheme: { fixed_price: { value: price, currency_code: 'USD' } } }],
        payment_preferences: { auto_bill_outstanding: true, payment_failure_threshold: 2 },
      }),
    },
    `orchidra-plan-${plan.key}-${price}`,
  )
  const planId = made.data?.id as string | undefined
  if (made.status >= 300 || !planId) throw new Error(`PayPal plan failed (${made.status})`)
  await db.from('platform_plans').update({ paypal_plan_id: planId, paypal_plan_price: plan.price_usd, updated_at: new Date().toISOString() }).eq('key', plan.key)
  return planId
}

export async function createSubscription(c: PaypalCreds, planId: string, accountId: string, returnUrl: string, cancelUrl: string): Promise<{ id: string; approveUrl: string }> {
  const r = await pp(c, '/v1/billing/subscriptions', {
    method: 'POST',
    body: JSON.stringify({
      plan_id: planId,
      custom_id: accountId,
      application_context: { brand_name: 'OrchidBird', user_action: 'SUBSCRIBE_NOW', shipping_preference: 'NO_SHIPPING', return_url: returnUrl, cancel_url: cancelUrl },
    }),
  })
  const id = r.data?.id as string | undefined
  const approveUrl = (r.data?.links as { rel: string; href: string }[] | undefined)?.find((l) => l.rel === 'approve')?.href
  if (r.status >= 300 || !id || !approveUrl) throw new Error(`PayPal subscription failed (${r.status})`)
  return { id, approveUrl }
}

export interface SubState {
  status: string
  planId: string | null
  nextBilling: string | null
  accountId: string | null
}

export async function getSubscription(c: PaypalCreds, id: string): Promise<SubState> {
  const r = await pp(c, `/v1/billing/subscriptions/${encodeURIComponent(id)}`, { method: 'GET' })
  if (r.status !== 200 || !r.data) throw new Error(`PayPal subscription lookup failed (${r.status})`)
  const info = r.data.billing_info as { next_billing_time?: string } | undefined
  return { status: String(r.data.status ?? ''), planId: (r.data.plan_id as string) ?? null, nextBilling: info?.next_billing_time ?? null, accountId: (r.data.custom_id as string) ?? null }
}

export async function cancelSubscription(c: PaypalCreds, id: string): Promise<void> {
  const r = await pp(c, `/v1/billing/subscriptions/${encodeURIComponent(id)}/cancel`, { method: 'POST', body: JSON.stringify({ reason: 'Cancelled in OrchidBird settings' }) })
  if (r.status >= 300 && r.status !== 422) throw new Error(`PayPal cancel failed (${r.status})`)
}

/** Bring an account's billing row in line with its PayPal subscription. */
export async function syncBilling(db: SupabaseClient, c: PaypalCreds, accountId: string, b: Billing): Promise<Billing> {
  if (!b.paypal_subscription_id || b.status === 'comped') return b
  const s = await getSubscription(c, b.paypal_subscription_id)
  if (s.accountId && s.accountId !== accountId) throw new Error('Subscription belongs to another account')
  const next: Partial<Billing> & { synced_at: string; updated_at: string } = { synced_at: new Date().toISOString(), updated_at: new Date().toISOString() }
  if (s.status === 'ACTIVE') {
    next.status = 'active'
    if (b.pending_plan) {
      next.plan = b.pending_plan
      next.pending_plan = null
    }
    next.current_period_end = s.nextBilling
  } else if (s.status === 'SUSPENDED') next.status = 'past_due'
  else if (s.status === 'CANCELLED' || s.status === 'EXPIRED') next.status = 'cancelled'
  else if (s.status === 'APPROVAL_PENDING' || s.status === 'APPROVED') return b
  await db.from('account_billing').update(next).eq('account_id', accountId)
  return { ...b, ...next } as Billing
}

/** Scheduler: refresh subscriptions not checked in the last 6 hours. */
export async function syncAllBilling(db: SupabaseClient): Promise<number> {
  const c = platformCreds()
  if (!c) return 0
  const stale = new Date(Date.now() - 6 * 3_600_000).toISOString()
  const { data } = await db
    .from('account_billing')
    .select('account_id, plan, status, trial_ends_at, paypal_subscription_id, pending_plan, current_period_end')
    .not('paypal_subscription_id', 'is', null)
    .neq('status', 'comped')
    .or(`synced_at.is.null,synced_at.lt.${stale}`)
    .limit(50)
  let n = 0
  for (const row of (data ?? []) as (Billing & { account_id: string })[]) {
    try {
      await syncBilling(db, c, row.account_id, row)
      n++
    } catch (e) {
      console.warn('[billing] sync failed', row.account_id, e)
    }
  }
  return n
}
