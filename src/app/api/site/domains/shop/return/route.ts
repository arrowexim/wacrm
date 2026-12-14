// PayPal sends the buyer back here after paying for a domain. Capture the
// payment, register the domain at Name.com, point it at Orchidra and
// connect it to the store. Safe to open twice: a done order is not redone.
import { randomBytes } from 'node:crypto'
import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { platformCreds } from '@/lib/billing/billing'
import { capturePaypalOrder } from '@/lib/store/paypal'
import { publicOrigin } from '@/lib/store/orders'
import { appHosts } from '@/lib/store/domains'
import { createRecord, registerDomain, type Contact } from '@/lib/domains/namecom'
import { loadRegistrar } from '@/lib/domains/registrar'

export async function GET(request: Request) {
  const origin = publicOrigin(request)
  const back = (q: string) => NextResponse.redirect(`${origin}/store/domains?${q}`)
  const token = new URL(request.url).searchParams.get('token') ?? ''
  if (!/^[A-Z0-9]{8,40}$/.test(token)) return back('bought=error')
  const db = supabaseAdmin()
  const { data: o } = await db.from('domain_orders').select('*').eq('paypal_order_id', token).maybeSingle()
  if (!o) return back('bought=error')
  if (o.status === 'registered') return back(`bought=${encodeURIComponent(o.domain)}`)
  if (o.status === 'failed' || o.status === 'cancelled') return back(`bought=failed&domain=${encodeURIComponent(o.domain)}`)

  const pp = platformCreds()
  const cfg = await loadRegistrar(db, { evenIfOff: true })
  if (!pp || !cfg) return back('bought=error')

  if (o.status === 'pending_payment') {
    let cap
    try {
      cap = await capturePaypalOrder(pp, token)
    } catch {
      return back(`bought=unpaid&domain=${encodeURIComponent(o.domain)}`)
    }
    if (cap.status !== 'COMPLETED' || (cap.amount !== null && cap.amount + 0.001 < Number(o.price_usd))) {
      return back(`bought=unpaid&domain=${encodeURIComponent(o.domain)}`)
    }
    // Claim the order so a second visit cannot register twice.
    const { data: claimed } = await db
      .from('domain_orders')
      .update({ status: 'paid', paypal_capture_id: cap.captureId, updated_at: new Date().toISOString() })
      .eq('id', o.id)
      .eq('status', 'pending_payment')
      .select('id')
      .maybeSingle()
    if (!claimed) return back(`bought=${encodeURIComponent(o.domain)}`)
  }

  try {
    const perYear = Number(o.cost_usd) / Number(o.years)
    const reg = await registerDomain(cfg, {
      domain: o.domain,
      years: o.years,
      contact: o.contact as Contact,
      premiumPrice: o.premium ? perYear : undefined,
      idempotencyKey: `orchidra-${o.id}`,
    })
    await db.from('domain_orders').update({
      status: 'registered',
      provider_order_id: reg.order ? String(reg.order) : null,
      expires_at: reg.expireDate,
      error: null,
      updated_at: new Date().toISOString(),
    }).eq('id', o.id)
  } catch (e) {
    await db.from('domain_orders').update({ status: 'failed', error: (e instanceof Error ? e.message : 'Registration failed').slice(0, 500), updated_at: new Date().toISOString() }).eq('id', o.id)
    return back(`bought=failed&domain=${encodeURIComponent(o.domain)}`)
  }

  // Point the new domain at Orchidra and connect it to the store.
  const target = appHosts()[0]
  const notes: string[] = []
  for (const r of [
    { type: 'ANAME' as const, host: '@', answer: target },
    { type: 'CNAME' as const, host: 'www', answer: target },
  ]) {
    await createRecord(cfg, o.domain, r).catch((e) => notes.push(e instanceof Error ? e.message : 'DNS record failed'))
  }
  const now = new Date().toISOString()
  const { data: hasMain } = await db.from('store_domains').select('id').eq('account_id', o.account_id).eq('is_primary', true).limit(1)
  for (const [i, d] of [o.domain, `www.${o.domain}`].entries()) {
    await db.from('store_domains').upsert(
      { account_id: o.account_id, domain: d, verify_token: `orchidra-${randomBytes(12).toString('hex')}`, verified_at: now, is_primary: i === 0 && !(hasMain ?? []).length, last_check_at: now },
      { onConflict: 'domain', ignoreDuplicates: true },
    )
  }
  if (notes.length) await db.from('domain_orders').update({ error: `Registered. DNS: ${notes.join('; ')}`.slice(0, 500) }).eq('id', o.id)
  return back(`bought=${encodeURIComponent(o.domain)}`)
}
