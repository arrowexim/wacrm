import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'

// Add the e-BRC / FIRC number to a receipt once the bank issues it.
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  let ctx
  try {
    ctx = await requireRole('agent')
  } catch (err) {
    return toErrorResponse(err)
  }
  const b = await request.json().catch(() => null)
  const brc = typeof b?.brc_number === 'string' ? b.brc_number.trim().slice(0, 120) : ''
  const { data, error } = await supabaseAdmin()
    .from('finance_entries')
    .update({ brc_number: brc || null, brc_status: brc ? 'received' : 'pending', updated_at: new Date().toISOString() })
    .eq('id', id)
    .eq('account_id', ctx.accountId)
    .eq('kind', 'receipt')
    .select('id')
    .maybeSingle()
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  if (!data) return NextResponse.json({ error: 'Receipt not found' }, { status: 404 })
  return NextResponse.json({ ok: true })
}

// Remove an entry typed by mistake (admins only).
export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  let ctx
  try {
    ctx = await requireRole('admin')
  } catch (err) {
    return toErrorResponse(err)
  }
  const { data, error } = await supabaseAdmin().from('finance_entries').delete().eq('id', id).eq('account_id', ctx.accountId).select('id').maybeSingle()
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  if (!data) return NextResponse.json({ error: 'Entry not found' }, { status: 404 })
  return NextResponse.json({ ok: true })
}
