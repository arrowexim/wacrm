import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { markQuotationPaid } from '@/lib/export/quotations'
import { cleanTrackingNumber, isCarrier, shippedMessage, trackingUrl } from '@/lib/export/tracking'
import { engineSendText } from '@/lib/flows/meta-send'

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
  if (b?.action === 'ship') {
    const carrier = b?.carrier
    const number = cleanTrackingNumber(String(b?.tracking_number ?? ''))
    if (!isCarrier(carrier) || !number) {
      return NextResponse.json({ error: 'Choose the courier and enter the tracking number.' }, { status: 400 })
    }
    const { data: q } = await db
      .from('quotations')
      .update({ carrier, tracking_number: number, shipped_at: new Date().toISOString() })
      .eq('id', id)
      .eq('account_id', ctx.accountId)
      .eq('status', 'paid')
      .select('id, contact_id, conversation_id')
      .maybeSingle()
    if (!q) return NextResponse.json({ error: 'Only a paid order can be marked shipped.' }, { status: 409 })
    let sent = false
    let sendError: string | null = null
    if (b?.notify !== false) {
      if (q.contact_id && q.conversation_id) {
        try {
          await engineSendText({
            accountId: ctx.accountId,
            userId: ctx.userId,
            conversationId: q.conversation_id,
            contactId: q.contact_id,
            text: shippedMessage(carrier, number),
          })
          sent = true
        } catch (e) {
          // Usually the 24-hour WhatsApp window has closed.
          sendError = e instanceof Error ? e.message : String(e)
        }
      } else {
        sendError = 'No WhatsApp chat for this order - send the tracking link yourself.'
      }
    }
    return NextResponse.json({ ok: true, tracking_url: trackingUrl(carrier, number), sent, send_error: sendError })
  }
  return NextResponse.json({ error: 'Unknown action' }, { status: 400 })
}
