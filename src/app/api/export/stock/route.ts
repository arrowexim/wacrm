import { NextResponse } from 'next/server'
import { getCurrentAccount, requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { STOCK_LENGTHS, STOCK_PRODUCTS, productLabel } from '@/lib/export/costing'
import { getInrPerUsd } from '@/lib/export/fx'
import { applyMove, hairVariantId } from '@/lib/inventory'

// Hair price-list stock (product code + length), read from the universal
// products/variants it is stored in, plus today's INR/USD rate.

export async function GET() {
  try {
    const { supabase } = await getCurrentAccount()
    const { data, error } = await supabase
      .from('product_variants')
      .select('external_key, qty, avg_cost')
      .like('external_key', 'hair:%:%')
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    const stock = (data ?? [])
      .map((v) => {
        const [, product, len] = String(v.external_key).split(':')
        return { product, length: Number(len), qty: Number(v.qty), avg_cost_inr: Number(v.avg_cost), label: productLabel(product) }
      })
      .filter((s) => STOCK_PRODUCTS.includes(s.product) && STOCK_LENGTHS.includes(s.length))
      .sort((a, b) => a.product.localeCompare(b.product) || a.length - b.length)
    const fx = await getInrPerUsd(supabaseAdmin())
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
  try {
    const db = supabaseAdmin()
    const variantId = await hairVariantId(db, ctx.accountId, product, length)
    await applyMove(db, {
      accountId: ctx.accountId,
      variantId,
      qtyChange: change,
      unitCost: unitCost >= 0 ? unitCost : 0,
      reason: 'adjust',
      userId: ctx.userId,
      note: typeof b?.note === 'string' ? b.note.slice(0, 200) : null,
    })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 })
  }
  return NextResponse.json({ ok: true })
}
