import { NextResponse } from 'next/server'
import { getCurrentAccount, toErrorResponse } from '@/lib/auth/account'

// Website orders, newest first. ?status=paid|pending|… to filter.
export async function GET(request: Request) {
  try {
    const { supabase, accountId } = await getCurrentAccount()
    const status = new URL(request.url).searchParams.get('status')
    let q = supabase
      .from('store_orders')
      .select('id, number, status, fulfillment, tracking, currency, lines, pieces, subtotal, discount, shipping, shipping_method, fee, total, buyer_name, buyer_email, buyer_phone, country, ship_to, note, paid_at, created_at')
      .eq('account_id', accountId)
      .order('created_at', { ascending: false })
      .limit(300)
    if (status && /^(pending|paid|cancelled|failed|refunded)$/.test(status)) q = q.eq('status', status)
    const { data, error } = await q
    if (error) return NextResponse.json({ orders: [], missing: true })
    return NextResponse.json({ orders: data ?? [] })
  } catch (err) {
    return toErrorResponse(err)
  }
}
