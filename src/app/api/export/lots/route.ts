import { NextResponse } from 'next/server'
import { getCurrentAccount, requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { isLotGrade, rawCostPerKg } from '@/lib/export/costing'

// Raw hair lots (e.g. 100 kg bought at temple auction) with INR cost.

export async function GET() {
  try {
    const { supabase } = await getCurrentAccount()
    const { data, error } = await supabase
      .from('raw_lots')
      .select('*')
      .order('purchased_on', { ascending: false })
      .limit(200)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    const lots = (data ?? []).map((l) => ({ ...l, raw_cost_per_kg: rawCostPerKg(l) }))
    return NextResponse.json({ lots })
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
  const b = await request.json().catch(() => null)
  const code = typeof b?.code === 'string' ? b.code.trim() : ''
  const weight = Number(b?.weight_kg)
  const cost = Number(b?.cost_inr)
  const processing = Number(b?.processing_inr_per_piece ?? 0)
  if (!isLotGrade(b?.grade)) {
    return NextResponse.json({ error: 'Choose the lot grade: 10-18", 18-28" or 28-30".' }, { status: 400 })
  }
  if (!code || !(weight > 0) || !(cost >= 0) || !(processing >= 0)) {
    return NextResponse.json({ error: 'Lot code, weight (kg) and cost (INR) are required.' }, { status: 400 })
  }
  const { data, error } = await supabaseAdmin()
    .from('raw_lots')
    .insert({
      account_id: ctx.accountId,
      user_id: ctx.userId,
      code: code.slice(0, 60),
      purchased_on: typeof b?.purchased_on === 'string' && b.purchased_on ? b.purchased_on : undefined,
      supplier: typeof b?.supplier === 'string' ? b.supplier.slice(0, 120) : null,
      grade: b.grade,
      weight_kg: weight,
      cost_inr: cost,
      processing_inr_per_piece: processing,
      notes: typeof b?.notes === 'string' ? b.notes.slice(0, 1000) : null,
    })
    .select()
    .single()
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ lot: data }, { status: 201 })
}
