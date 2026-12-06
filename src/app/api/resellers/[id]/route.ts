import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { nextStandingDue } from '@/lib/resellers'

// Update a reseller (record an order, change tier or reorder gap), a
// standing order (mark done, pause) or remove a price tier.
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
  const now = new Date().toISOString()
  const today = now.slice(0, 10)

  if (b?.type === 'standing') {
    const { data: s } = await db.from('standing_orders').select('*').eq('id', id).eq('account_id', ctx.accountId).maybeSingle()
    if (!s) return NextResponse.json({ error: 'Standing order not found' }, { status: 404 })
    const patch: Record<string, unknown> = { updated_at: now }
    if (b.action === 'done') {
      patch.last_done_on = today
      patch.next_due_on = nextStandingDue(s.next_due_on as string, Number(s.every_days), today)
      await db.from('resellers').update({ last_order_on: today, updated_at: now }).eq('id', s.reseller_id).eq('account_id', ctx.accountId)
    }
    if (typeof b.active === 'boolean') patch.active = b.active
    const { error } = await db.from('standing_orders').update(patch).eq('id', id).eq('account_id', ctx.accountId)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ ok: true, next_due_on: patch.next_due_on ?? s.next_due_on })
  }

  if (b?.type === 'tier_delete') {
    const { error } = await db.from('price_tiers').delete().eq('id', id).eq('account_id', ctx.accountId)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ ok: true })
  }

  const patch: Record<string, unknown> = { updated_at: now }
  if (b?.action === 'record_order') patch.last_order_on = typeof b.on === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(b.on) ? b.on : today
  if ('tier_id' in (b ?? {})) {
    const t = typeof b?.tier_id === 'string' && b.tier_id ? b.tier_id : null
    if (t) {
      const { data } = await db.from('price_tiers').select('id').eq('id', t).eq('account_id', ctx.accountId).maybeSingle()
      if (!data) return NextResponse.json({ error: 'Tier not found.' }, { status: 404 })
    }
    patch.tier_id = t
  }
  if ('reorder_days' in (b ?? {})) {
    const v = b?.reorder_days === '' || b?.reorder_days === null ? null : Number(b?.reorder_days)
    if (v !== null && !(Number.isInteger(v) && v >= 1 && v <= 730)) return NextResponse.json({ error: 'Reorder gap is 1 to 730 days.' }, { status: 400 })
    patch.reorder_days = v
  }
  if (typeof b?.notes === 'string') patch.notes = b.notes.slice(0, 2000) || null
  const { data, error } = await db.from('resellers').update(patch).eq('id', id).eq('account_id', ctx.accountId).select('id').maybeSingle()
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  if (!data) return NextResponse.json({ error: 'Reseller not found' }, { status: 404 })
  return NextResponse.json({ ok: true })
}
