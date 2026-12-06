import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { cleanLog } from '@/lib/production'

// One work entry: stage, worker, good / rejected pieces, quality check.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  let ctx
  try {
    ctx = await requireRole('agent')
  } catch (err) {
    return toErrorResponse(err)
  }
  const db = supabaseAdmin()
  const { data: order } = await db
    .from('production_orders')
    .select('id, status, stages, started_at')
    .eq('id', id)
    .eq('account_id', ctx.accountId)
    .maybeSingle()
  if (!order) return NextResponse.json({ error: 'Production order not found' }, { status: 404 })
  if (order.status === 'done' || order.status === 'cancelled') return NextResponse.json({ error: 'This order is closed.' }, { status: 400 })
  const entry = cleanLog(await request.json().catch(() => null), (order.stages ?? []) as string[])
  if (typeof entry === 'string') return NextResponse.json({ error: entry }, { status: 400 })
  const { error } = await db.from('production_logs').insert({ ...entry, account_id: ctx.accountId, order_id: id, created_by: ctx.userId })
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  if (order.status === 'planned') {
    const now = new Date().toISOString()
    await db.from('production_orders').update({ status: 'in_progress', started_at: order.started_at ?? now, updated_at: now }).eq('id', id)
  }
  return NextResponse.json({ ok: true }, { status: 201 })
}
