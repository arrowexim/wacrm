// PayPal sends the buyer back here after paying for a domain. Capture the
// payment, register the domain at Name.com, point it at OrchidBird and
// connect it to the store. Safe to open twice: a done order is not redone.
import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { platformCreds } from '@/lib/billing/billing'
import { capturePaypalOrder } from '@/lib/store/paypal'
import { publicOrigin } from '@/lib/store/orders'
import { completeDomainOrder } from '@/lib/domains/complete'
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

  const done = await completeDomainOrder(db, cfg, o)
  if (!done.ok) return back(`bought=failed&domain=${encodeURIComponent(o.domain)}`)
  return back(`bought=${encodeURIComponent(o.domain)}`)
}
