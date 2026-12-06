import { NextResponse } from 'next/server'
import { getCurrentAccount, toErrorResponse } from '@/lib/auth/account'
import { buyerSummaries, emailKey, matchStoreOrders, phoneKey, type StoreOrderRow } from '@/lib/insights'

// Buyer 360: one contact with its chats, lead, quotes, invoices, store
// orders, payments received and tasks.
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  try {
    const { supabase } = await getCurrentAccount()
    const { data: contact } = await supabase.from('contacts').select('id, name, phone, email, company, created_at').eq('id', id).maybeSingle()
    if (!contact) return NextResponse.json({ error: 'Buyer not found' }, { status: 404 })
    const [conversations, leads, quotes, invoices, tasks, resellers] = await Promise.all([
      supabase.from('conversations').select('id, status, last_message_text, last_message_at').eq('contact_id', id).order('last_message_at', { ascending: false }).limit(20),
      supabase.from('leads').select('id, source, status, score, interest, value, currency, created_at').eq('contact_id', id).limit(20),
      supabase.from('quotations').select('id, contact_id, status, total_usd, created_at, paid_at, source, carrier, tracking_number').eq('contact_id', id).order('created_at', { ascending: false }).limit(100),
      supabase.from('invoices').select('id, number, kind, status, currency, total, issued_on').eq('contact_id', id).order('issued_on', { ascending: false }).limit(100),
      supabase.from('tasks').select('id, title, due_at, done_at').eq('contact_id', id).order('created_at', { ascending: false }).limit(50),
      supabase.from('resellers').select('id, name, company, kind, tier_id, reorder_days, last_order_on').eq('contact_id', id).limit(5),
    ])
    // Store orders by the buyer's phone or email (matched in code, since
    // stores write numbers in many formats).
    let storeOrders: StoreOrderRow[] = []
    if (phoneKey(contact.phone) || emailKey(contact.email)) {
      const { data } = await supabase
        .from('channel_orders')
        .select('id, number, buyer_name, buyer_phone, buyer_email, country, currency, total, payment_status, status, ordered_at, items')
        .order('ordered_at', { ascending: false })
        .limit(5000)
      storeOrders = matchStoreOrders([contact], (data ?? []) as StoreOrderRow[]).get(id) ?? []
    }
    const invIds = (invoices.data ?? []).map((i) => i.id)
    const { data: receipts } = invIds.length
      ? await supabase.from('finance_entries').select('id, entry_date, amount, currency, invoice_id, brc_status').in('invoice_id', invIds)
      : { data: [] }
    const [summary] = buyerSummaries([contact], (quotes.data ?? []) as never, (invoices.data ?? []).map((i) => ({ ...i, contact_id: id, buyer_country: null })) as never, storeOrders, new Date().toISOString().slice(0, 10))
    return NextResponse.json({
      contact,
      summary,
      conversations: conversations.data ?? [],
      leads: leads.data ?? [],
      quotes: quotes.data ?? [],
      invoices: invoices.data ?? [],
      store_orders: storeOrders,
      receipts: receipts ?? [],
      tasks: tasks.data ?? [],
      resellers: resellers.data ?? [],
    })
  } catch (err) {
    return toErrorResponse(err)
  }
}
