import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { closeOrder, findOrder, loadPayments, markOrderPaidByHand, settleOrder } from '@/lib/store/orders'

// Update a website order: fulfillment and tracking, check a pending online
// payment with its provider again ({ action: 'check' }), or confirm that a
// cash-on-delivery or transfer order was paid ({ action: 'mark-paid' }, admins),
// or close it ({ action: 'cancel' | 'refund' }, admins; no money is moved).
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
    const pay = await loadPayments(db, ctx.accountId)
    try {
      return NextResponse.json({ status: await settleOrder(db, order, pay, { capture: true }) })
    } catch (e) {
      return NextResponse.json({ error: e instanceof Error ? e.message : 'Payment check failed' }, { status: 502 })
    }
  }

  if (b?.action === 'mark-paid') {
    if (ctx.role !== 'admin' && ctx.role !== 'owner') return NextResponse.json({ error: 'Only an admin can mark an order paid.' }, { status: 403 })
    if (order.status !== 'awaiting_payment') return NextResponse.json({ error: 'Only cash-on-delivery and transfer orders are marked paid by hand.' }, { status: 400 })
    return NextResponse.json({ status: await markOrderPaidByHand(db, order) })
  }

  if (b?.action === 'cancel' || b?.action === 'refund') {
    if (ctx.role !== 'admin' && ctx.role !== 'owner') return NextResponse.json({ error: 'Only an admin can cancel or refund an order.' }, { status: 403 })
    try {
      const status = await closeOrder(db, order, b.action === 'refund' ? 'refunded' : 'cancelled')
      if (!status) return NextResponse.json({ error: b.action === 'refund' ? 'Only a paid order can be marked refunded.' : 'This order can no longer be cancelled.' }, { status: 409 })
      return NextResponse.json({ status })
    } catch (e) {
      console.error('[store orders] close failed', e)
      return NextResponse.json({ error: 'Could not save.' }, { status: 500 })
    }
  }

  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() }
  if (typeof b?.fulfillment === 'string') {
    if (!/^(unfulfilled|packed|shipped|delivered)$/.test(b.fulfillment)) return NextResponse.json({ error: 'Bad fulfillment' }, { status: 400 })
    const cod = order.status === 'awaiting_payment' && order.provider === 'cod'
    if (order.status !== 'paid' && !cod && b.fulfillment !== 'unfulfilled') return NextResponse.json({ error: 'Only paid (or cash-on-delivery) orders can be packed or shipped.' }, { status: 400 })
    patch.fulfillment = b.fulfillment
  }
  if (typeof b?.tracking === 'string') patch.tracking = b.tracking.trim().slice(0, 200) || null
  const { error } = await db.from('store_orders').update(patch).eq('id', order.id).eq('account_id', ctx.accountId)
  if (error) return NextResponse.json({ error: 'Could not save.' }, { status: 500 })
  return NextResponse.json({ ok: true })
}
