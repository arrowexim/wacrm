import { NextResponse } from 'next/server'
import { getCurrentAccount, requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { isInvoiceStatus } from '@/lib/invoices'

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  try {
    const { supabase } = await getCurrentAccount()
    const { data, error } = await supabase.from('invoices').select('*').eq('id', id).maybeSingle()
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    if (!data) return NextResponse.json({ error: 'Invoice not found' }, { status: 404 })
    return NextResponse.json({ invoice: data })
  } catch (err) {
    return toErrorResponse(err)
  }
}

// Mark paid, void, or issued again. Numbers are never reused, so an
// invoice is voided, not deleted.
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  let ctx
  try {
    ctx = await requireRole('agent')
  } catch (err) {
    return toErrorResponse(err)
  }
  const b = await request.json().catch(() => null)
  if (!isInvoiceStatus(b?.status)) return NextResponse.json({ error: 'Status must be issued, paid or void.' }, { status: 400 })
  const now = new Date().toISOString()
  const { data, error } = await supabaseAdmin()
    .from('invoices')
    .update({ status: b.status, paid_at: b.status === 'paid' ? now : null, updated_at: now })
    .eq('id', id)
    .eq('account_id', ctx.accountId)
    .select('id, status')
    .maybeSingle()
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  if (!data) return NextResponse.json({ error: 'Invoice not found' }, { status: 404 })
  return NextResponse.json(data)
}
