import { NextResponse } from 'next/server'
import { getCurrentAccount, toErrorResponse } from '@/lib/auth/account'

// Website orders, newest first. ?status=paid|pending|… to filter.
export async function GET(request: Request) {
  try {
    const { supabase, accountId } = await getCurrentAccount()
    const status = new URL(request.url).searchParams.get('status')
    let q = supabase
      .from('store_orders')
      .select('id, number, status, fulfillment, tracking, currency, lines, pieces, subtotal, discount, shipping, shipping_method, fee, tax, tax_included, duties, total, provider, buyer_name, buyer_email, buyer_phone, country, ship_to, note, paid_at, created_at')
      .eq('account_id', accountId)
      .order('created_at', { ascending: false })
      .limit(300)
    if (status && /^(pending|awaiting_payment|paid|cancelled|failed|refunded)$/.test(status)) q = q.eq('status', status)
    const first = await q
    let data: unknown[] | null = first.data
    let error = first.error
    if (error && /tax|duties|provider/.test(error.message)) {
      // Before migration 114.
      let q2 = supabase.from('store_orders').select('id, number, status, fulfillment, tracking, currency, lines, pieces, subtotal, discount, shipping, shipping_method, fee, total, buyer_name, buyer_email, buyer_phone, country, ship_to, note, paid_at, created_at').eq('account_id', accountId).order('created_at', { ascending: false }).limit(300)
      if (status && /^(pending|awaiting_payment|paid|cancelled|failed|refunded)$/.test(status)) q2 = q2.eq('status', status)
      const second = await q2
      data = second.data
      error = second.error
    }
    if (error) return NextResponse.json({ orders: [], missing: true })
    return NextResponse.json({ orders: data ?? [] })
  } catch (err) {
    return toErrorResponse(err)
  }
}
