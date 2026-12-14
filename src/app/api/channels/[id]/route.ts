import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { CHANNEL_PUBLIC_COLUMNS } from '@/lib/channels/sync'

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  let ctx
  try {
    ctx = await requireRole('admin')
  } catch (err) {
    return toErrorResponse(err)
  }
  const { id } = await params
  const b = await request.json().catch(() => null)
  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() }
  if (typeof b?.push_stock === 'boolean') patch.push_stock = b.push_stock
  if (typeof b?.import_orders === 'boolean') patch.import_orders = b.import_orders
  if (typeof b?.name === 'string' && b.name.trim()) patch.name = b.name.trim().slice(0, 120)
  if (typeof b?.create_products === 'boolean') {
    // Kept in settings: when on, store products with no match become OrchidBird products.
    const { data: cur } = await supabaseAdmin().from('sales_channels').select('settings').eq('id', id).eq('account_id', ctx.accountId).maybeSingle()
    patch.settings = { ...((cur?.settings as Record<string, unknown> | null) ?? {}), create_products: b.create_products }
  }

  const { data, error } = await supabaseAdmin()
    .from('sales_channels')
    .update(patch)
    .eq('id', id)
    .eq('account_id', ctx.accountId)
    .select(CHANNEL_PUBLIC_COLUMNS)
    .maybeSingle()
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  if (!data) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  return NextResponse.json({ channel: data })
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  let ctx
  try {
    ctx = await requireRole('admin')
  } catch (err) {
    return toErrorResponse(err)
  }
  const { id } = await params
  // Products and stock created from the store stay in OrchidBird.
  const { error } = await supabaseAdmin().from('sales_channels').delete().eq('id', id).eq('account_id', ctx.accountId)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true })
}
