import { NextResponse } from 'next/server'
import { getCurrentAccount, requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { publicOrigin } from '@/lib/store/orders'
import { cancelSubscription, createSubscription, ensurePaypalPlan, hasAccess, isPlatformAdmin, platformCreds, syncBilling, type Billing, type Plan } from '@/lib/billing/billing'
import { paypalAccessToken, paypalBase } from '@/lib/store/paypal'

// Plan & billing.
//   GET  [?sync=1]                                  plans, this account's plan, access
//   POST { action:'subscribe', plan }               PayPal approve link (new or changed plan)
//   POST { action:'cancel' }                        stop renewing; access lasts to the period end
//   POST { action:'set_plan', key, price_usd, name?, blurb?, features?, active? }   platform admins only

const COLS = 'plan, status, trial_ends_at, paypal_subscription_id, pending_plan, current_period_end'

async function loadAll(accountId: string) {
  const db = supabaseAdmin()
  const [{ data: plans, error }, { data: billing }] = await Promise.all([
    db.from('platform_plans').select('key, name, blurb, features, price_usd, paypal_plan_id, paypal_plan_price, active, sort').order('sort'),
    db.from('account_billing').select(COLS).eq('account_id', accountId).maybeSingle(),
  ])
  return { db, plans: (plans ?? []) as Plan[], billing: (billing as Billing | null) ?? null, missing: !!error }
}

export async function GET(request: Request) {
  try {
    const ctx = await getCurrentAccount()
    const { data: u } = await ctx.supabase.auth.getUser()
    const admin = isPlatformAdmin(u.user?.email)
    const { db, plans, billing: b0, missing } = await loadAll(ctx.accountId)
    if (missing) return NextResponse.json({ missing: true })
    let billing = b0
    const c = platformCreds()
    if (billing && c && new URL(request.url).searchParams.get('sync') === '1') {
      billing = await syncBilling(db, c, ctx.accountId, billing).catch(() => billing)
    }
    return NextResponse.json({
      plans: plans.filter((p) => p.active || admin).map((p) => ({ key: p.key, name: p.name, blurb: p.blurb, features: p.features, price_usd: p.price_usd, active: p.active })),
      billing,
      access: hasAccess(billing),
      canPay: !!c,
      platformAdmin: admin,
      role: ctx.role,
    })
  } catch (err) {
    return toErrorResponse(err)
  }
}

export async function POST(request: Request) {
  let ctx
  try {
    ctx = await requireRole('admin')
  } catch (err) {
    return toErrorResponse(err)
  }
  const b = (await request.json().catch(() => null)) as Record<string, unknown> | null
  const { db, plans, billing, missing } = await loadAll(ctx.accountId)
  if (missing) return NextResponse.json({ error: 'Run migration 107 first.' }, { status: 409 })

  if (b?.action === 'set_plan') {
    const { data: u } = await ctx.supabase.auth.getUser()
    if (!isPlatformAdmin(u.user?.email)) return NextResponse.json({ error: 'Only OrchidBird admins can change plans.' }, { status: 403 })
    const plan = plans.find((p) => p.key === b.key)
    if (!plan) return NextResponse.json({ error: 'Plan not found' }, { status: 404 })
    const price = b.price_usd === null || b.price_usd === '' ? null : Math.round(Number(b.price_usd) * 100) / 100
    if (price !== null && !(price > 0 && price < 100000)) return NextResponse.json({ error: 'Price must be more than 0' }, { status: 400 })
    const patch: Record<string, unknown> = { price_usd: price, updated_at: new Date().toISOString() }
    if (typeof b.name === 'string' && b.name.trim()) patch.name = b.name.trim().slice(0, 60)
    if (typeof b.blurb === 'string') patch.blurb = b.blurb.trim().slice(0, 300) || null
    if (Array.isArray(b.features)) patch.features = b.features.filter((f): f is string => typeof f === 'string' && !!f.trim()).map((f) => f.trim().slice(0, 120)).slice(0, 12)
    if (typeof b.active === 'boolean') patch.active = b.active
    const { error } = await db.from('platform_plans').update(patch).eq('key', plan.key)
    if (error) return NextResponse.json({ error: 'Could not save.' }, { status: 500 })
    return NextResponse.json({ ok: true })
  }

  const c = platformCreds()
  if (!c) return NextResponse.json({ error: 'Payments for OrchidBird plans are not set up yet.' }, { status: 409 })

  if (b?.action === 'cancel') {
    if (!billing?.paypal_subscription_id) return NextResponse.json({ error: 'No subscription to cancel.' }, { status: 400 })
    try {
      await cancelSubscription(c, billing.paypal_subscription_id)
    } catch (e) {
      return NextResponse.json({ error: e instanceof Error ? e.message : 'PayPal cancel failed' }, { status: 502 })
    }
    await db.from('account_billing').update({ status: 'cancelled', updated_at: new Date().toISOString() }).eq('account_id', ctx.accountId)
    return NextResponse.json({ ok: true })
  }

  if (b?.action === 'subscribe') {
    if (billing?.status === 'comped') return NextResponse.json({ error: 'Your account is free; there is nothing to pay.' }, { status: 400 })
    const plan = plans.find((p) => p.key === b.plan && p.active)
    if (!plan) return NextResponse.json({ error: 'Plan not found' }, { status: 404 })
    if (!plan.price_usd) return NextResponse.json({ error: 'This plan has no price yet.' }, { status: 400 })
    const origin = publicOrigin(request)
    const back = `${origin}/settings?tab=billing`
    try {
      const planId = await ensurePaypalPlan(db, c, plan)
      // Changing plan on a live subscription: PayPal "revise".
      if (billing?.paypal_subscription_id && billing.status === 'active') {
        const token = await paypalAccessToken(c)
        const r = await fetch(`${paypalBase(c.env)}/v1/billing/subscriptions/${encodeURIComponent(billing.paypal_subscription_id)}/revise`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ plan_id: planId, application_context: { brand_name: 'OrchidBird', return_url: `${back}&sub=ok`, cancel_url: back } }),
        })
        const d = (await r.json().catch(() => ({}))) as { links?: { rel: string; href: string }[] }
        const url = d.links?.find((l) => l.rel === 'approve')?.href
        if (!r.ok || !url) throw new Error(`PayPal plan change failed (${r.status})`)
        await db.from('account_billing').update({ pending_plan: plan.key, updated_at: new Date().toISOString() }).eq('account_id', ctx.accountId)
        return NextResponse.json({ url })
      }
      const sub = await createSubscription(c, planId, ctx.accountId, `${back}&sub=ok`, back)
      await db.from('account_billing').upsert({ account_id: ctx.accountId, status: billing?.status ?? 'trialing', trial_ends_at: billing?.trial_ends_at ?? null, paypal_subscription_id: sub.id, pending_plan: plan.key, updated_at: new Date().toISOString() })
      return NextResponse.json({ url: sub.approveUrl })
    } catch (e) {
      return NextResponse.json({ error: e instanceof Error ? e.message : 'PayPal failed' }, { status: 502 })
    }
  }
  return NextResponse.json({ error: 'Unknown action' }, { status: 400 })
}
