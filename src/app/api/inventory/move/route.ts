import { NextResponse } from 'next/server'
import { getCurrentAccount, requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { applyMove, isMoveReason } from '@/lib/inventory'

// Stock in / out for one option. purchase/produce/return/count add
// (with unit cost), sale/adjust can remove.
export async function POST(request: Request) {
  let ctx
  try {
    ctx = await requireRole('agent')
  } catch (err) {
    return toErrorResponse(err)
  }
  const b = await request.json().catch(() => null)
  const variantId = typeof b?.variant_id === 'string' ? b.variant_id : ''
  const change = Number(b?.qty_change)
  const reason = b?.reason ?? (change > 0 ? 'purchase' : 'adjust')
  if (!variantId || !Number.isFinite(change) || change === 0 || Math.abs(change) > 1_000_000 || !isMoveReason(reason)) {
    return NextResponse.json({ error: 'Enter a quantity to add or remove.' }, { status: 400 })
  }
  const cost = Number(b?.unit_cost ?? 0)
  try {
    const used = await applyMove(supabaseAdmin(), {
      accountId: ctx.accountId,
      variantId,
      qtyChange: change,
      unitCost: Number.isFinite(cost) && cost >= 0 ? cost : 0,
      reason,
      userId: ctx.userId,
      note: typeof b?.note === 'string' ? b.note.slice(0, 200) : null,
    })
    return NextResponse.json({ ok: true, unit_cost: used })
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    return NextResponse.json({ error: msg }, { status: msg.includes('not found') ? 404 : 500 })
  }
}

// Recent stock history for one option.
export async function GET(request: Request) {
  try {
    const { supabase } = await getCurrentAccount()
    const variantId = new URL(request.url).searchParams.get('variant_id')
    if (!variantId) return NextResponse.json({ error: 'variant_id required' }, { status: 400 })
    const { data, error } = await supabase
      .from('inventory_moves')
      .select('id, qty_change, unit_cost, reason, note, created_at')
      .eq('variant_id', variantId)
      .order('created_at', { ascending: false })
      .limit(50)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ moves: data ?? [] })
  } catch (err) {
    return toErrorResponse(err)
  }
}
