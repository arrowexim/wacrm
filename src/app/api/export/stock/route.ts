import { NextResponse } from 'next/server'
import { getCurrentAccount, requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { STOCK_LENGTHS, STOCK_PRODUCTS, productLabel } from '@/lib/export/costing'
import { getInrPerUsd } from '@/lib/export/fx'

// Finished stock by product + length, plus today's INR/USD rate.

export async function GET() {
  try {
    const { supabase } = await getCurrentAccount()
    const { data, error } = await supabase.from('stock_items').select('*').order('product').order('length')
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    const fx = await getInrPerUsd(supabaseAdmin())
    const stock = (data ?? []).map((s) => ({ ...s, label: productLabel(s.product) }))
    return NextResponse.json({
      stock,
      fx,
      products: STOCK_PRODUCTS.map((p) => ({ code: p, label: productLabel(p) })),
      lengths: STOCK_LENGTHS,
    })
  } catch (err) {
    return toErrorResponse(err)
  }
}

// Manual correction (+ or -), e.g. after a physical count.
export async function POST(request: Request) {
  let ctx
  try {
    ctx = await requireRole('agent')
  } catch (err) {
    return toErrorResponse(err)
  }
  const b = await request.json().catch(() => null)
  const product = String(b?.product ?? '')
  const length = Number(b?.length)
  const change = Number(b?.qty_change)
  const unitCost = Number(b?.unit_cost_inr ?? 0)
  if (!STOCK_PRODUCTS.includes(product) || !STOCK_LENGTHS.includes(length) || !Number.isInteger(change) || change === 0) {
    return NextResponse.json({ error: 'Choose product, length and a non-zero quantity.' }, { status: 400 })
  }
  const { error } = await supabaseAdmin().rpc('apply_stock_move', {
    p_account_id: ctx.accountId,
    p_product: product,
    p_length: length,
    p_qty_change: change,
    p_unit_cost_inr: unitCost >= 0 ? unitCost : 0,
    p_reason: 'adjust',
    p_note: typeof b?.note === 'string' ? b.note.slice(0, 200) : null,
  })
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true })
}
