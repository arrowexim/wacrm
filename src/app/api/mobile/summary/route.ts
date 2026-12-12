import { stockCounts, type StockRow } from '@/lib/inventory/managed'
import { NextResponse } from 'next/server'
import { getCurrentAccount, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { getInrPerUsd } from '@/lib/export/fx'
import { syncOpenQuotations } from '@/lib/export/quotations'

// Numbers for the phone app's Home screen. Reads go through the caller's
// RLS-scoped client; only the FX cache and the paid-link sync use admin.

export async function GET() {
  try {
    const { supabase, accountId } = await getCurrentAccount()
    const admin = supabaseAdmin()
    await syncOpenQuotations(admin, accountId).catch((e) => console.warn('[mobile] sync failed', e))

    const now = new Date()
    const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString()
    const dayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())).toISOString()

    const count = (q: PromiseLike<{ count: number | null }>) => Promise.resolve(q).then((r) => r.count ?? 0)

    const endOfDay = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 23, 59, 59)).toISOString()
    const [openChats, needsYou, botToday, unpaid, outOfStock, paidRows, fx, tasksDue, hotLeads] = await Promise.all([
      count(supabase.from('conversations').select('id', { count: 'exact', head: true }).eq('status', 'open')),
      count(
        supabase
          .from('conversations')
          .select('id', { count: 'exact', head: true })
          .eq('status', 'open')
          .eq('ai_autoreply_disabled', true),
      ),
      count(
        supabase
          .from('messages')
          .select('id', { count: 'exact', head: true })
          .eq('ai_generated', true)
          .gte('created_at', dayStart),
      ),
      count(supabase.from('quotations').select('id', { count: 'exact', head: true }).eq('status', 'sent')),
      supabase
        .from('product_variants')
        .select('id, qty, low_stock_at, product:products!inner(active)')
        .eq('product.active', true)
        .limit(5000)
        .then(async (r) => {
          // Made-to-order options (never stocked) are not "out of stock".
          const c = await stockCounts(admin, accountId, (r.data ?? []) as StockRow[])
          return c.out + c.low
        }),
      supabase.from('quotations').select('total_usd, profit_inr').eq('status', 'paid').gte('paid_at', monthStart),
      getInrPerUsd(admin),
      count(supabase.from('tasks').select('id', { count: 'exact', head: true }).is('done_at', null).lte('due_at', endOfDay)),
      count(
        supabase
          .from('leads')
          .select('id', { count: 'exact', head: true })
          .eq('score', 'hot')
          .in('status', ['new', 'contacted', 'qualified']),
      ),
    ])
    const paid = paidRows.data ?? []
    return NextResponse.json({
      open_chats: openChats,
      needs_you: needsYou,
      bot_replies_today: botToday,
      unpaid_quotes: unpaid,
      out_of_stock: outOfStock,
      tasks_due: tasksDue,
      hot_leads: hotLeads,
      paid_orders_month: paid.length,
      paid_usd_month: Math.round(paid.reduce((s, q) => s + Number(q.total_usd ?? 0), 0) * 100) / 100,
      profit_inr_month: Math.round(paid.reduce((s, q) => s + Number(q.profit_inr ?? 0), 0)),
      fx,
    })
  } catch (err) {
    return toErrorResponse(err)
  }
}
