import { NextResponse } from 'next/server'
import { getCurrentAccount, toErrorResponse } from '@/lib/auth/account'
import { buyerSegments, buyerSummaries, possibleDuplicates } from '@/lib/insights'
import { loadInsightRows } from '@/lib/insights/load'

// Buyers ranked by value and recency, plus likely duplicates.
export async function GET() {
  try {
    const { supabase } = await getCurrentAccount()
    const rows = await loadInsightRows(supabase)
    const today = new Date().toISOString().slice(0, 10)
    const buyers = buyerSummaries(rows.contacts, rows.quotes, rows.invoices, rows.orders, today)
    const rank = { A: 0, B: 1, C: 2, lead: 3 }
    buyers.sort((a, b) => rank[a.score] - rank[b.score] || b.value_usd - a.value_usd || (b.last_order_at ?? '').localeCompare(a.last_order_at ?? ''))
    return NextResponse.json({
      buyers: buyers.slice(0, 2000),
      duplicates: possibleDuplicates(rows.contacts).slice(0, 100),
      segments: buyerSegments(buyers, today),
    })
  } catch (err) {
    return toErrorResponse(err)
  }
}
