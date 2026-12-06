import { NextResponse } from 'next/server'
import { getCurrentAccount, toErrorResponse } from '@/lib/auth/account'
import {
  countryBreakdown,
  forecastNextMonth,
  leadSources,
  monthlySales,
  productBreakdown,
  stockPlan,
  yieldByGrade,
  type BatchRow,
  type LotRow,
} from '@/lib/insights'
import { loadInsightRows } from '@/lib/insights/load'

// Analytics: countries, products, lead sources, sales by month and a
// forecast, bot performance, production yield and a stock plan.
export async function GET() {
  try {
    const { supabase } = await getCurrentAccount()
    const rows = await loadInsightRows(supabase)
    const since30 = new Date(Date.now() - 30 * 86_400_000).toISOString()
    const [batches, lots, variants, sales, aiReplies, botMsgs] = await Promise.all([
      supabase.from('production_batches').select('lot_id, raw_kg, output_kg, wastage_kg').limit(5000),
      supabase.from('raw_lots').select('id, grade').limit(5000),
      supabase.from('product_variants').select('id, name, qty, product:products(name, archived)').limit(5000),
      supabase.from('inventory_moves').select('variant_id, qty_change').eq('reason', 'sale').gte('created_at', since30).limit(20000),
      supabase.from('ai_usage_log').select('id', { count: 'exact', head: true }).eq('mode', 'auto_reply').gte('created_at', since30),
      supabase.from('messages').select('id', { count: 'exact', head: true }).eq('sender_type', 'bot').gte('created_at', since30),
    ])
    const months = monthlySales(rows.quotes, rows.orders)
    const thisMonth = new Date().toISOString().slice(0, 7)
    const sold = new Map<string, number>()
    for (const m of sales.data ?? []) sold.set(m.variant_id as string, (sold.get(m.variant_id as string) ?? 0) + Math.abs(Number(m.qty_change)))
    const variantRows = (variants.data ?? [])
      .map((v) => {
        const p = (Array.isArray(v.product) ? v.product[0] : v.product) as { name?: string; archived?: boolean } | null
        return p?.archived ? null : { variant_id: v.id as string, name: [p?.name, v.name !== 'Default' ? v.name : null].filter(Boolean).join(', '), qty: Number(v.qty) }
      })
      .filter((v): v is { variant_id: string; name: string; qty: number } => !!v)
    const botQuotes = rows.quotes.filter((q) => q.source === 'bot' && q.created_at >= since30)
    return NextResponse.json({
      countries: countryBreakdown(rows.leads, rows.quotes, rows.contacts, rows.orders).slice(0, 60),
      products: productBreakdown(rows.quotes, rows.orders).slice(0, 60),
      sources: leadSources(rows.leads),
      months: months.slice(-13),
      forecast: forecastNextMonth(months, thisMonth),
      bot: {
        replies_30d: aiReplies.count ?? 0,
        messages_30d: botMsgs.count ?? 0,
        quotes_30d: botQuotes.length,
        paid_30d: botQuotes.filter((q) => q.status === 'paid').length,
        paid_value_30d: Math.round(botQuotes.filter((q) => q.status === 'paid').reduce((s, q) => s + Number(q.total_usd), 0) * 100) / 100,
      },
      yield: yieldByGrade((batches.data ?? []) as BatchRow[], (lots.data ?? []) as LotRow[]),
      stock_plan: stockPlan(variantRows, sold).slice(0, 100),
    })
  } catch (err) {
    return toErrorResponse(err)
  }
}
