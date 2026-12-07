import { NextResponse } from 'next/server'
import { getCurrentAccount, toErrorResponse } from '@/lib/auth/account'
import { fetchAllPages } from '@/lib/supabase/paged-query'
import { leadReport, type ReportLead } from '@/lib/leads/report'

/** ?days=30|90|365|0 (0 = all time) */
export async function GET(request: Request) {
  try {
    const { supabase, accountId } = await getCurrentAccount()
    const days = Number(new URL(request.url).searchParams.get('days') ?? 90)
    const since = days > 0 ? new Date(Date.now() - days * 24 * 3600 * 1000).toISOString() : null
    const rows = await fetchAllPages<ReportLead>((f, t) => {
      let q = supabase.from('leads').select('source, source_detail, country, status, value, currency').eq('account_id', accountId)
      if (since) q = q.gte('created_at', since)
      return q.order('id').range(f, t)
    })
    return NextResponse.json({ days, ...leadReport(rows) })
  } catch (err) {
    return toErrorResponse(err)
  }
}
