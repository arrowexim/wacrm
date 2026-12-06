import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { markQuotationPaid } from '@/lib/export/quotations'

// Manual actions: mark paid (bank/cash, or a payment the sync missed) or cancel.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  let ctx
  try {
    ctx = await requireRole('agent')
  } catch (err) {
    return toErrorResponse(err)
  }
  const b = await request.json().catch(() => null)
  const db = supabaseAdmin()
  if (b?.action === 'mark_paid') {
    const ok = await markQuotationPaid(db, ctx.accountId, id)
    if (!ok) return NextResponse.json({ error: 'Only an open (sent) quotation can be marked paid.' }, { status: 409 })
    return NextResponse.json({ ok: true })
  }
  if (b?.action === 'cancel') {
    const { data } = await db
      .from('quotations')
      .update({ status: 'cancelled' })
      .eq('id', id)
      .eq('account_id', ctx.accountId)
      .eq('status', 'sent')
      .select('id')
      .maybeSingle()
    if (!data) return NextResponse.json({ error: 'Only an open quotation can be cancelled.' }, { status: 409 })
    return NextResponse.json({ ok: true })
  }
  return NextResponse.json({ error: 'Unknown action' }, { status: 400 })
}
