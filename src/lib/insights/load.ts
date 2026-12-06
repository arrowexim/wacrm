import type { SupabaseClient } from '@supabase/supabase-js'
import type { ContactRow, InvoiceRow, LeadRow, QuoteRow, StoreOrderRow } from '@/lib/insights'

// The rows the insight screens are built from (RLS keeps them to the
// signed-in account). Capped so a large account still loads quickly.
export async function loadInsightRows(supabase: SupabaseClient) {
  const since = new Date(Date.now() - 400 * 86_400_000).toISOString()
  const [contacts, quotes, invoices, orders, leads] = await Promise.all([
    supabase.from('contacts').select('id, name, phone, email, created_at').order('created_at', { ascending: false }).limit(10000),
    supabase.from('quotations').select('id, contact_id, status, total_usd, paid_at, created_at, source, quote').gte('created_at', since).limit(10000),
    supabase.from('invoices').select('id, contact_id, kind, status, currency, total, issued_on, buyer_country').limit(10000),
    supabase
      .from('channel_orders')
      .select('id, buyer_name, buyer_phone, buyer_email, country, currency, total, payment_status, status, ordered_at, items')
      .gte('ordered_at', since)
      .limit(10000),
    supabase.from('leads').select('id, contact_id, source, status, country, created_at').gte('created_at', since).limit(10000),
  ])
  return {
    contacts: (contacts.data ?? []) as ContactRow[],
    quotes: (quotes.data ?? []) as QuoteRow[],
    invoices: (invoices.data ?? []) as InvoiceRow[],
    orders: (orders.data ?? []) as StoreOrderRow[],
    leads: (leads.data ?? []) as LeadRow[],
  }
}
