import { NextResponse } from 'next/server'
import { getCurrentAccount, requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { nextOrderNumber, parseStages } from '@/lib/production'

// Production orders for any business: list (with recent work entries
// for worker output and quality) and create.

export async function GET() {
  try {
    const { supabase } = await getCurrentAccount()
    const since = new Date(Date.now() - 30 * 86_400_000).toISOString()
    const [{ data: orders, error }, { data: logs }] = await Promise.all([
      supabase.from('production_orders').select('*').order('created_at', { ascending: false }).limit(300),
      supabase
        .from('production_logs')
        .select('id, order_id, stage, worker, qty_good, qty_rejected, qc, note, created_at')
        .gte('created_at', since)
        .order('created_at', { ascending: false })
        .limit(3000),
    ])
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ orders: orders ?? [], logs: logs ?? [] })
  } catch (err) {
    return toErrorResponse(err)
  }
}

export async function POST(request: Request) {
  let ctx
  try {
    ctx = await requireRole('agent')
  } catch (err) {
    return toErrorResponse(err)
  }
  const b = (await request.json().catch(() => null)) as Record<string, unknown> | null
  const str = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null)
  const qty = Number(b?.qty_planned)
  if (!Number.isFinite(qty) || qty <= 0 || qty > 1_000_000) return NextResponse.json({ error: 'Enter how many to make.' }, { status: 400 })
  const unitCost = b?.unit_cost === undefined || b?.unit_cost === '' ? 0 : Number(b?.unit_cost)
  if (!Number.isFinite(unitCost) || unitCost < 0) return NextResponse.json({ error: 'Check the cost per piece.' }, { status: 400 })
  const db = supabaseAdmin()

  // A product option from Products & stock, or a free name.
  let variantId: string | null = null
  let productName = str(b?.product_name, 300)
  if (typeof b?.variant_id === 'string' && b.variant_id) {
    const { data: v } = await db
      .from('product_variants')
      .select('id, name, product:products(name)')
      .eq('id', b.variant_id)
      .eq('account_id', ctx.accountId)
      .maybeSingle()
    if (!v) return NextResponse.json({ error: 'Product option not found.' }, { status: 404 })
    variantId = v.id as string
    const p = (Array.isArray(v.product) ? v.product[0] : v.product) as { name?: string } | null
    productName = [p?.name, v.name !== 'Default' ? v.name : null].filter(Boolean).join(', ').slice(0, 300) || productName
  }
  if (!productName) return NextResponse.json({ error: 'Choose a product or type what you are making.' }, { status: 400 })
  const dueOn = typeof b?.due_on === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(b.due_on) ? b.due_on : null

  for (let attempt = 0; attempt < 3; attempt++) {
    const { data: nums } = await db.from('production_orders').select('number').eq('account_id', ctx.accountId).like('number', 'MO-%').limit(10000)
    const number = nextOrderNumber((nums ?? []).map((n) => n.number as string))
    const { data, error } = await db
      .from('production_orders')
      .insert({
        account_id: ctx.accountId,
        number,
        variant_id: variantId,
        product_name: productName,
        qty_planned: qty,
        unit_cost: Math.round(unitCost * 100) / 100,
        stages: parseStages(b?.stages),
        due_on: dueOn,
        assigned_to: str(b?.assigned_to, 80),
        notes: str(b?.notes, 2000),
        lot_id: typeof b?.lot_id === 'string' && b.lot_id ? b.lot_id : null,
        created_by: ctx.userId,
      })
      .select('id, number')
      .single()
    if (!error && data) return NextResponse.json(data, { status: 201 })
    if (error && error.code !== '23505') return NextResponse.json({ error: error.message }, { status: 500 })
  }
  return NextResponse.json({ error: 'Could not number the order. Try again.' }, { status: 409 })
}
