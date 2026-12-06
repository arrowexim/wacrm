import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { encrypt } from '@/lib/whatsapp/encryption'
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
  if (typeof b?.api_key === 'string' && b.api_key.trim().length >= 20) patch.credentials_enc = encrypt(b.api_key.trim())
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
  // Products and stock created from the store stay in Sellora.
  const { error } = await supabaseAdmin().from('sales_channels').delete().eq('id', id).eq('account_id', ctx.accountId)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true })
}
