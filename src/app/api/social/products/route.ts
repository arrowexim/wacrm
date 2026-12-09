import { NextResponse } from 'next/server'
import { getCurrentAccount, toErrorResponse } from '@/lib/auth/account'

/** GET ?q= → products that have a photo, for the post composer. */
export async function GET(request: Request) {
  try {
    const { supabase, accountId } = await getCurrentAccount()
    const q = (new URL(request.url).searchParams.get('q') ?? '').replace(/[%_,()]/g, ' ').trim()
    let query = supabase
      .from('products')
      .select('id, name, image_url, price, price_currency')
      .eq('account_id', accountId)
      .not('image_url', 'is', null)
      .order('name')
      .limit(40)
    if (q) query = query.ilike('name', `%${q}%`)
    const { data, error } = await query
    if (error) throw error
    return NextResponse.json({ products: (data ?? []).filter((p) => /^https:\/\//.test(String(p.image_url))) })
  } catch (err) {
    return toErrorResponse(err)
  }
}
