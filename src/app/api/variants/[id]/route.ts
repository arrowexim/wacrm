import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'

// Edit one option: its own price, SKU or low-stock alert level.
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  let ctx
  try {
    ctx = await requireRole('agent')
  } catch (err) {
    return toErrorResponse(err)
  }
  const b = await request.json().catch(() => null)
  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() }
  if ('price' in (b ?? {})) {
    const n = b.price === null || b.price === '' ? null : Number(b.price)
    if (n !== null && !(Number.isFinite(n) && n >= 0)) return NextResponse.json({ error: 'Invalid price.' }, { status: 400 })
    patch.price = n
  }
  if ('low_stock_at' in (b ?? {})) {
    const n = Number(b.low_stock_at)
    if (!(Number.isFinite(n) && n >= 0)) return NextResponse.json({ error: 'Invalid alert level.' }, { status: 400 })
    patch.low_stock_at = n
  }
  if ('sku' in (b ?? {})) patch.sku = typeof b.sku === 'string' && b.sku.trim() ? b.sku.trim().slice(0, 80) : null
  const { data, error } = await supabaseAdmin()
    .from('product_variants')
    .update(patch)
    .eq('id', id)
    .eq('account_id', ctx.accountId)
    .select('id')
    .maybeSingle()
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  if (!data) return NextResponse.json({ error: 'Option not found' }, { status: 404 })
  return NextResponse.json({ ok: true })
}
