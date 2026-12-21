import { NextResponse } from 'next/server'
import { usesHairCatalog } from '@/lib/account/hair-catalog'
import { getCurrentAccount, requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { QuoteError, formatQuote } from '@/lib/sales/pricing'
import { createQuotation, syncOpenQuotations } from '@/lib/export/quotations'
import { engineSendText } from '@/lib/flows/meta-send'

// Quotations / orders. GET first checks open quotes for payment.

export async function GET() {
  try {
    const { supabase, accountId } = await getCurrentAccount()
    await syncOpenQuotations(supabaseAdmin(), accountId).catch((e) => console.warn('[export] sync failed', e))
    const { data, error } = await supabase
      .from('quotations')
      .select('*, contact:contacts(id, name, phone)')
      .order('created_at', { ascending: false })
      .limit(200)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ quotations: data ?? [] })
  } catch (err) {
    return toErrorResponse(err)
  }
}

// Create a quote for a contact; optionally send it on WhatsApp.
export async function POST(request: Request) {
  let ctx
  try {
    ctx = await requireRole('agent')
  } catch (err) {
    return toErrorResponse(err)
  }
  const b = await request.json().catch(() => null)
  const db = supabaseAdmin()
  // Export quotes are priced from ARROW EXIM's own price list and invoiced on its PayPal.
  if (!(await usesHairCatalog(db, ctx.accountId))) return NextResponse.json({ error: 'Export & quotes is not available for this workspace.' }, { status: 403 })
  const contactId = typeof b?.contact_id === 'string' ? b.contact_id : null
  let contact: { id: string; name: string | null; phone: string } | null = null
  if (contactId) {
    const { data } = await db.from('contacts').select('id, name, phone').eq('id', contactId).eq('account_id', ctx.accountId).maybeSingle()
    if (!data) return NextResponse.json({ error: 'Contact not found' }, { status: 404 })
    contact = data
  }
  let conversationId: string | null = null
  if (contact) {
    const { data: conv } = await db
      .from('conversations')
      .select('id')
      .eq('contact_id', contact.id)
      .order('last_message_at', { ascending: false, nullsFirst: false })
      .limit(1)
      .maybeSingle()
    conversationId = conv?.id ?? null
  }
  const buyer = contact ? `${contact.name ?? ''} +${contact.phone}`.trim() : 'buyer'
  try {
    const created = await createQuotation({
      db,
      accountId: ctx.accountId,
      userId: ctx.userId,
      contactId: contact?.id ?? null,
      conversationId,
      order: { items: b?.items ?? [], shipping: b?.shipping },
      source: 'manual',
      buyerLabel: buyer,
    })
    let sent = false
    let sendError: string | null = null
    if (b?.send && contact && conversationId) {
      const text = created.link
        ? `Your ARROW EXIM quotation:\n\n${formatQuote(created.quote)}\n\nSecure payment link:\n${created.link.url}\n\nMade in 3-4 working days after payment, then 5-7 days delivery by DHL / FedEx (customs delays not included).`
        : `Your ARROW EXIM quotation:\n\n${formatQuote(created.quote)}\n\nWe'll send your secure payment link shortly.`
      try {
        await engineSendText({ accountId: ctx.accountId, userId: ctx.userId, conversationId, contactId: contact.id, text })
        sent = true
      } catch (e) {
        sendError = e instanceof Error ? e.message : String(e)
      }
    } else if (b?.send) {
      sendError = 'No WhatsApp chat with this contact yet - copy the link and send it yourself.'
    }
    return NextResponse.json({ id: created.id, quote: created.quote, link: created.link, link_errors: created.linkErrors, sent, send_error: sendError }, { status: 201 })
  } catch (err) {
    if (err instanceof QuoteError) return NextResponse.json({ error: err.message }, { status: 400 })
    return NextResponse.json({ error: err instanceof Error ? err.message : String(err) }, { status: 500 })
  }
}
