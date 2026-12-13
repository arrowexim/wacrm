import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'

// Edit one product option: its price, SKU, name and low-stock level.
// Stock itself changes only through /api/inventory/move (kept in history).
export async function PATCH(request: Request, { params }: { params: Promise<{ variantId: string }> }) {
  const { variantId } = await params
  let ctx
  try {
    ctx = await requireRole('agent')
  } catch (err) {
    return toErrorResponse(err)
  }
  const b = (await request.json().catch(() => null)) as Record<string, unknown> | null
  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() }
  if (typeof b?.name === 'string') {
    const v = b.name.trim().slice(0, 120)
    if (!v) return NextResponse.json({ error: 'Option name cannot be empty.' }, { status: 400 })
    patch.name = v
  }
  if ('sku' in (b ?? {})) patch.sku = typeof b?.sku === 'string' ? b.sku.trim().slice(0, 80) || null : null
  if ('price' in (b ?? {})) {
    const n = b?.price === null || b?.price === '' ? null : Number(b?.price)
    if (n !== null && !(Number.isFinite(n) && n >= 0 && n < 1e9)) return NextResponse.json({ error: 'Invalid price.' }, { status: 400 })
    patch.price = n
  }
  if ('low_stock_at' in (b ?? {})) {
    const n = Number(b?.low_stock_at ?? 0)
    if (!(Number.isFinite(n) && n >= 0 && n < 1e7)) return NextResponse.json({ error: 'Invalid low-stock level.' }, { status: 400 })
    patch.low_stock_at = n
  }
  const { data, error } = await supabaseAdmin().from('product_variants').update(patch).eq('id', variantId).eq('account_id', ctx.accountId).select('id').maybeSingle()
  if (error) return NextResponse.json({ error: /duplicate|unique/i.test(error.message) ? 'Another option already has that name.' : 'Could not save.' }, { status: 400 })
  if (!data) return NextResponse.json({ error: 'Option not found' }, { status: 404 })
  return NextResponse.json({ ok: true })
}
