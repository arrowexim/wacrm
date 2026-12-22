import { NextResponse } from 'next/server'
import { getCurrentAccount, toErrorResponse } from '@/lib/auth/account'
import { getInrPerUsd, valueIn, workspaceMoney } from '@/lib/export/fx'
import { supabaseAdmin } from '@/lib/automations/admin-client'

// Daily brief: what happened since yesterday and what needs you today.
export async function GET() {
  try {
    const { supabase, accountId } = await getCurrentAccount()
    const now = Date.now()
    const day = new Date(now - 86_400_000).toISOString()
    const todayEnd = new Date(new Date().setUTCHours(23, 59, 59, 999)).toISOString()
    const today = new Date().toISOString().slice(0, 10)
    const count = async (q: PromiseLike<{ count: number | null }>) => (await q).count ?? 0
    const [newLeads, hotLeads, tasksDue, unpaidQuotes, paidQuotes, unpaidInvoices, openComplaints, lateProduction, receipts, variants, fx, m] = await Promise.all([
      count(supabase.from('leads').select('id', { count: 'exact', head: true }).gte('created_at', day)),
      count(supabase.from('leads').select('id', { count: 'exact', head: true }).eq('score', 'hot').in('status', ['new', 'contacted'])),
      count(supabase.from('tasks').select('id', { count: 'exact', head: true }).is('done_at', null).lte('due_at', todayEnd)),
      supabase.from('quotations').select('total_usd').eq('status', 'sent').gte('created_at', new Date(now - 14 * 86_400_000).toISOString()),
      supabase.from('quotations').select('total_usd').eq('status', 'paid').gte('paid_at', day),
      count(supabase.from('invoices').select('id', { count: 'exact', head: true }).eq('kind', 'commercial').eq('status', 'issued')),
      count(supabase.from('complaints').select('id', { count: 'exact', head: true }).neq('status', 'resolved')),
      count(supabase.from('production_orders').select('id', { count: 'exact', head: true }).in('status', ['planned', 'in_progress']).lt('due_on', today)),
      supabase.from('finance_entries').select('amount, currency, amount_inr').in('kind', ['receipt', 'other_income']).gte('entry_date', day.slice(0, 10)),
      supabase.from('product_variants').select('qty, low_stock_at').gt('low_stock_at', 0).limit(5000),
      getInrPerUsd(supabase as never).catch(() => null),
      workspaceMoney(supabaseAdmin(), accountId),
    ])
    const sum = (rows: { total_usd: number }[] | null) =>
      Math.round((rows ?? []).reduce((s, r) => s + Number(r.total_usd ?? 0), 0) * 100) / 100
    return NextResponse.json({
      new_leads_24h: newLeads,
      hot_leads_open: hotLeads,
      tasks_due: tasksDue,
      unpaid_quotes: { count: unpaidQuotes.data?.length ?? 0, usd: sum(unpaidQuotes.data) },
      paid_24h: { count: paidQuotes.data?.length ?? 0, usd: sum(paidQuotes.data) },
      unpaid_invoices: unpaidInvoices,
      open_complaints: openComplaints,
      late_production: lateProduction,
      currency: m.currency,
      received_24h: Math.round((receipts.data ?? []).reduce((s, r) => s + valueIn(r, m.currency, m.inrPer), 0) * 100) / 100,
      low_stock: (variants.data ?? []).filter((v) => Number(v.qty) <= Number(v.low_stock_at)).length,
      /** What 1 US dollar is in the workspace currency (null for dollar workspaces). */
      per_usd: fx && m.currency !== 'USD' ? fx.inr_per_usd / m.inrPer : null,
    })
  } catch (err) {
    return toErrorResponse(err)
  }
}
