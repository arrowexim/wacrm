import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { applyMove, hairVariantId } from '@/lib/inventory'
import { LOT_GRADES, STOCK_LENGTHS, STOCK_PRODUCTS, costBatch, lengthFitsGrade, type LotGrade } from '@/lib/export/costing'

// Record one production batch: raw kg used from the lot + finished pieces
// by product/length. Works out yield and wastage, shares the batch cost
// over the pieces by list value, and adds them to stock.

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  let ctx
  try {
    ctx = await requireRole('agent')
  } catch (err) {
    return toErrorResponse(err)
  }
  const b = await request.json().catch(() => null)
  const items: { product: string; length: number; qty: number }[] = Array.isArray(b?.items) ? b.items : []
  const clean = items
    .map((i) => ({ product: String(i.product), length: Number(i.length), qty: Number(i.qty) }))
    .filter((i) => i.qty > 0)
  if (clean.length === 0) return NextResponse.json({ error: 'Add at least one quantity.' }, { status: 400 })
  for (const i of clean) {
    if (!STOCK_PRODUCTS.includes(i.product) || !STOCK_LENGTHS.includes(i.length) || !Number.isInteger(i.qty) || i.qty > 100000) {
      return NextResponse.json({ error: `Invalid line: ${i.product} ${i.length}" x${i.qty}` }, { status: 400 })
    }
  }
  const rawKg = Number(b?.raw_kg)
  if (!(rawKg > 0)) return NextResponse.json({ error: 'Enter the raw hair used (kg).' }, { status: 400 })
  const db = supabaseAdmin()
  const { data: lot } = await db.from('raw_lots').select('*').eq('id', id).eq('account_id', ctx.accountId).maybeSingle()
  if (!lot) return NextResponse.json({ error: 'Lot not found' }, { status: 404 })
  const tooLong = clean.find((i) => !lengthFitsGrade(lot.grade, i.length))
  if (tooLong) {
    const g = LOT_GRADES[lot.grade as LotGrade]
    return NextResponse.json({ error: `Lot ${lot.code} is ${g.label} hair - it can't make ${tooLong.length}" pieces.` }, { status: 400 })
  }
  const left = Number(lot.weight_kg) - Number(lot.used_kg)
  if (rawKg > left + 0.0005) {
    return NextResponse.json({ error: `Only ${left.toFixed(3)} kg left in lot ${lot.code}.` }, { status: 400 })
  }
  const batch = costBatch(lot, rawKg, clean)
  if (batch.output_kg > rawKg + 0.0005) {
    return NextResponse.json({ error: `${batch.pieces} pieces weigh ${batch.output_kg} kg - more than the ${rawKg} kg raw used.` }, { status: 400 })
  }
  const { data: saved, error: batchErr } = await db
    .from('production_batches')
    .insert({
      account_id: ctx.accountId,
      lot_id: lot.id,
      user_id: ctx.userId,
      raw_kg: rawKg,
      pieces: batch.pieces,
      output_kg: batch.output_kg,
      wastage_kg: batch.wastage_kg,
      yield_pct: batch.yield_pct,
      cost_inr: batch.total_cost_inr,
      lines: batch.lines,
    })
    .select('id')
    .single()
  if (batchErr) return NextResponse.json({ error: batchErr.message }, { status: 500 })
  await db
    .from('raw_lots')
    .update({
      used_kg: Number(lot.used_kg) + rawKg,
      output_kg: Number(lot.output_kg) + batch.output_kg,
      pieces_made: Number(lot.pieces_made) + batch.pieces,
      updated_at: new Date().toISOString(),
    })
    .eq('id', lot.id)
  for (const i of batch.lines) {
    try {
      const variantId = await hairVariantId(db, ctx.accountId, i.product, i.length)
      await applyMove(db, {
        accountId: ctx.accountId,
        variantId,
        qtyChange: i.qty,
        unitCost: i.unit_cost_inr,
        reason: 'produce',
        lotId: lot.id,
        userId: ctx.userId,
        note: `Lot ${lot.code}, batch ${saved.id.slice(0, 8)}`,
      })
    } catch (e) {
      return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 })
    }
  }
  return NextResponse.json({ ok: true, batch })
}
