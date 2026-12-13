import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { findOrder, loadPayments, settleOrder } from '@/lib/store/orders'

// Update a website order: fulfillment and tracking, or check a pending
// payment with PayPal again ({ action: 'check' }).
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  let ctx
  try {
    ctx = await requireRole('agent')
  } catch (err) {
    return toErrorResponse(err)
  }
  const { id } = await params
  const db = supabaseAdmin()
  const order = await findOrder(db, ctx.accountId, id)
  if (!order) return NextResponse.json({ error: 'Order not found' }, { status: 404 })
  const b = (await request.json().catch(() => null)) as Record<string, unknown> | null

  if (b?.action === 'check') {
    const { creds } = await loadPayments(db, ctx.accountId)
    if (!creds) return NextResponse.json({ error: 'PayPal is not connected.' }, { status: 409 })
    try {
      return NextResponse.json({ status: await settleOrder(db, order, creds, { capture: true }) })
    } catch (e) {
      return NextResponse.json({ error: e instanceof Error ? e.message : 'PayPal check failed' }, { status: 502 })
    }
  }

  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() }
  if (typeof b?.fulfillment === 'string') {
    if (!/^(unfulfilled|packed|shipped|delivered)$/.test(b.fulfillment)) return NextResponse.json({ error: 'Bad fulfillment' }, { status: 400 })
    if (order.status !== 'paid' && b.fulfillment !== 'unfulfilled') return NextResponse.json({ error: 'Only paid orders can be packed or shipped.' }, { status: 400 })
    patch.fulfillment = b.fulfillment
  }
  if (typeof b?.tracking === 'string') patch.tracking = b.tracking.trim().slice(0, 200) || null
  const { error } = await db.from('store_orders').update(patch).eq('id', order.id).eq('account_id', ctx.accountId)
  if (error) return NextResponse.json({ error: 'Could not save.' }, { status: 500 })
  return NextResponse.json({ ok: true })
}
