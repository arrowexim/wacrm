import { NextResponse } from 'next/server'
import { getCurrentAccount, requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import type { Quote } from '@/lib/sales/pricing'
import {
  EMPTY_BUYER,
  cleanBuyer,
  cleanLines,
  fromQuote,
  fromStoreOrder,
  invoiceTotals,
  isInvoiceKind,
  sellerSnapshot,
  type BuyerDetails,
  type InvoiceLine,
  type InvoiceTotals,
} from '@/lib/invoices'

// Invoices: list and create (from a quote, a store order, or typed in).

const LIST_COLUMNS =
  'id, kind, number, status, issued_on, due_on, currency, buyer_name, buyer_company, buyer_country, total, quotation_id, channel_order_id, paid_at, created_at'

export async function GET() {
  try {
    const { supabase } = await getCurrentAccount()
    const [{ data, error }, { data: quotes }, { data: orders }] = await Promise.all([
      supabase.from('invoices').select(LIST_COLUMNS).order('created_at', { ascending: false }).limit(500),
      // Paid quotes and recent store orders, to start an invoice from.
      supabase
        .from('quotations')
        .select('id, status, total_usd, created_at, paid_at, contact:contacts(name, phone)')
        .in('status', ['sent', 'paid'])
        .order('created_at', { ascending: false })
        .limit(50),
      supabase
        .from('channel_orders')
        .select('id, number, buyer_name, currency, total, ordered_at, payment_status')
        .order('ordered_at', { ascending: false })
        .limit(50),
    ])
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ invoices: data ?? [], quotes: quotes ?? [], orders: orders ?? [] })
  } catch (err) {
    return toErrorResponse(err)
  }
}

const money = (v: unknown) => {
  const n = Number(v)
  return Number.isFinite(n) && n >= 0 ? n : 0
}

export async function POST(request: Request) {
  let ctx
  try {
    ctx = await requireRole('agent')
  } catch (err) {
    return toErrorResponse(err)
  }
  const b = (await request.json().catch(() => null)) as Record<string, unknown> | null
  const kind = b?.kind
  if (!isInvoiceKind(kind)) return NextResponse.json({ error: 'Choose a proforma or a commercial invoice.' }, { status: 400 })
  const db = supabaseAdmin()
  const { data: settings } = await db.from('invoice_settings').select('*').eq('account_id', ctx.accountId).maybeSingle()
  const hs = (settings?.default_hs_code as string | null) ?? null

  let lines: InvoiceLine[]
  let totals: InvoiceTotals
  let buyer: BuyerDetails = { ...EMPTY_BUYER }
  let currency = String(b?.currency ?? settings?.default_currency ?? 'USD').toUpperCase()
  let quotationId: string | null = null
  let channelOrderId: string | null = null
  let contactId: string | null = null

  if (typeof b?.quotation_id === 'string') {
    const { data: q } = await db
      .from('quotations')
      .select('id, quote, contact_id, contact:contacts(name, phone, email, company)')
      .eq('id', b.quotation_id)
      .eq('account_id', ctx.accountId)
      .maybeSingle()
    if (!q) return NextResponse.json({ error: 'Quote not found.' }, { status: 404 })
    ;({ lines, totals } = fromQuote(q.quote as Quote, hs))
    const c = (Array.isArray(q.contact) ? q.contact[0] : q.contact) as { name?: string; phone?: string; email?: string; company?: string } | null
    buyer = { ...buyer, buyer_name: c?.name ?? null, buyer_phone: c?.phone ?? null, buyer_email: c?.email ?? null, buyer_company: c?.company ?? null }
    currency = 'USD'
    quotationId = q.id as string
    contactId = (q.contact_id as string | null) ?? null
  } else if (typeof b?.channel_order_id === 'string') {
    const { data: o } = await db
      .from('channel_orders')
      .select('id, currency, total, items, buyer_name, buyer_email, buyer_phone, country')
      .eq('id', b.channel_order_id)
      .eq('account_id', ctx.accountId)
      .maybeSingle()
    if (!o) return NextResponse.json({ error: 'Store order not found.' }, { status: 404 })
    ;({ lines, totals } = fromStoreOrder(
      { currency: o.currency as string | null, total: o.total === null ? null : Number(o.total), items: (o.items ?? []) as never },
      hs,
    ))
    buyer = { ...buyer, buyer_name: o.buyer_name as string | null, buyer_email: o.buyer_email as string | null, buyer_phone: o.buyer_phone as string | null, buyer_country: o.country as string | null }
    currency = String(o.currency ?? currency).toUpperCase()
    channelOrderId = o.id as string
  } else {
    const cleaned = cleanLines(b?.lines)
    if (typeof cleaned === 'string') return NextResponse.json({ error: cleaned }, { status: 400 })
    lines = cleaned
    totals = invoiceTotals(lines, { discount: money(b?.discount), shipping: money(b?.shipping), fee: money(b?.fee), tax: money(b?.tax) })
  }
  // Typed buyer details win over the ones copied from the quote or order.
  const typed = cleanBuyer(b)
  for (const k of Object.keys(typed) as (keyof BuyerDetails)[]) if (typed[k]) buyer[k] = typed[k]
  if (!/^[A-Z]{3}$/.test(currency)) return NextResponse.json({ error: 'Currency is a 3-letter code, e.g. USD.' }, { status: 400 })

  const { data: number, error: numErr } = await db.rpc('next_invoice_number', { p_account_id: ctx.accountId, p_kind: kind })
  if (numErr || !number) return NextResponse.json({ error: numErr?.message ?? 'Could not number the invoice.' }, { status: 500 })

  const str = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null)
  const dueOn = typeof b?.due_on === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(b.due_on) ? b.due_on : null
  const { data: inv, error } = await db
    .from('invoices')
    .insert({
      account_id: ctx.accountId,
      kind,
      number,
      status: 'issued',
      due_on: dueOn,
      currency,
      ...buyer,
      lines,
      ...totals,
      notes: str(b?.notes, 2000),
      terms: str(b?.terms, 1500) ?? (settings?.default_terms as string | null) ?? null,
      seller: sellerSnapshot(settings ?? null),
      quotation_id: quotationId,
      channel_order_id: channelOrderId,
      contact_id: contactId,
      created_by: ctx.userId,
    })
    .select('id, number')
    .single()
  if (error || !inv) return NextResponse.json({ error: error?.message ?? 'Could not save the invoice.' }, { status: 500 })
  return NextResponse.json(inv, { status: 201 })
}
