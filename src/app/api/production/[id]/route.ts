import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { applyMove } from '@/lib/inventory'
import { isProductionStatus, orderProgress, type ProductionLog } from '@/lib/production'

// Move an order on: start, finish (good pieces go into stock once),
// cancel, or set the current stage.
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  let ctx
  try {
    ctx = await requireRole('agent')
  } catch (err) {
    return toErrorResponse(err)
  }
  const b = (await request.json().catch(() => null)) as Record<string, unknown> | null
  const db = supabaseAdmin()
  const { data: order } = await db.from('production_orders').select('*').eq('id', id).eq('account_id', ctx.accountId).maybeSingle()
  if (!order) return NextResponse.json({ error: 'Production order not found' }, { status: 404 })
  const now = new Date().toISOString()
  const patch: Record<string, unknown> = { updated_at: now }
  const stages = (order.stages ?? []) as string[]

  if (b?.stage_index !== undefined) {
    const i = Number(b.stage_index)
    if (!Number.isInteger(i) || i < 0 || i >= stages.length) return NextResponse.json({ error: 'Unknown stage.' }, { status: 400 })
    patch.stage_index = i
    if (order.status === 'planned') {
      patch.status = 'in_progress'
      patch.started_at = now
    }
  }

  let stockNote: string | null = null
  if (b?.status !== undefined) {
    if (!isProductionStatus(b.status)) return NextResponse.json({ error: 'Unknown status.' }, { status: 400 })
    if (order.status === 'done' && b.status !== 'done') return NextResponse.json({ error: 'A finished order stays finished; its pieces are already in stock.' }, { status: 400 })
    patch.status = b.status
    if (b.status === 'in_progress' && !order.started_at) patch.started_at = now
    if (b.status === 'done' && order.status !== 'done') {
      const { data: logs } = await db.from('production_logs').select('stage, worker, qty_good, qty_rejected, qc, created_at').eq('order_id', id)
      const prog = orderProgress(stages, (logs ?? []) as ProductionLog[])
      // Finished pieces: what passed the last stage, or the plan when no
      // work was logged (a quick "it's done" from the owner).
      const done = prog.done > 0 ? prog.done : Number(order.qty_planned)
      patch.qty_done = done
      patch.qty_rejected = prog.rejected
      patch.finished_at = now
      patch.stage_index = Math.max(0, stages.length - 1)
      if (order.variant_id && !order.stock_applied_at && done > 0) {
        // Claim the stock step first, so two taps can't add it twice.
        const { data: claimed } = await db
          .from('production_orders')
          .update({ stock_applied_at: now })
          .eq('id', id)
          .is('stock_applied_at', null)
          .select('id')
          .maybeSingle()
        if (claimed) {
          try {
            await applyMove(db, {
              accountId: ctx.accountId,
              variantId: order.variant_id as string,
              qtyChange: done,
              unitCost: Number(order.unit_cost) || 0,
              reason: 'produce',
              note: `Production order ${order.number}`,
              userId: ctx.userId,
            })
            stockNote = `${done} added to stock`
          } catch (err) {
            await db.from('production_orders').update({ stock_applied_at: null }).eq('id', id)
            return NextResponse.json({ error: `Could not add to stock: ${err instanceof Error ? err.message : 'error'}` }, { status: 500 })
          }
        }
      }
    }
  }
  if (typeof b?.notes === 'string') patch.notes = b.notes.slice(0, 2000) || null
  if (typeof b?.assigned_to === 'string') patch.assigned_to = b.assigned_to.trim().slice(0, 80) || null

  const { error } = await db.from('production_orders').update(patch).eq('id', id).eq('account_id', ctx.accountId)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true, stock: stockNote })
}
