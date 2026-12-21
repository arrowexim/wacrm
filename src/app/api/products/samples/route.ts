import { NextResponse } from 'next/server'
import { getCurrentAccount, requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { SAMPLE_PREFIX, sampleProducts, sampleTheme } from '@/lib/store/sample-products'

// Sample products from a theme's demo store: see how many there are, add
// them, or remove every sample in one go. Only rows marked as samples
// (external_key "sample:…") are ever removed.

export async function GET() {
  try {
    const { supabase } = await getCurrentAccount()
    const { count, error } = await supabase.from('products').select('id', { count: 'exact', head: true }).like('external_key', `${SAMPLE_PREFIX}%`)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ count: count ?? 0 })
  } catch (err) {
    return toErrorResponse(err)
  }
}

export async function POST(request: Request) {
  let ctx
  try {
    ctx = await requireRole('admin')
  } catch (err) {
    return toErrorResponse(err)
  }
  const b = await request.json().catch(() => null)
  const db = supabaseAdmin()
  const { data: link } = await db.from('catalogue_links').select('site').eq('account_id', ctx.accountId).maybeSingle()
  const current = (link?.site as { theme?: { preset?: string } } | null)?.theme?.preset
  const theme = sampleTheme(b?.theme, current)
  const items = sampleProducts(theme)

  const { data: have } = await db.from('products').select('external_key').eq('account_id', ctx.accountId).in('external_key', items.map((x) => x.key))
  const taken = new Set((have ?? []).map((x) => x.external_key as string))
  let added = 0
  for (const s of items) {
    if (taken.has(s.key)) continue
    const { data: product, error } = await db
      .from('products')
      .insert({
        account_id: ctx.accountId,
        name: s.name,
        category: s.category,
        description: s.description,
        image_url: s.image,
        option_name: s.optionName,
        price: s.price,
        price_currency: 'USD',
        external_key: s.key,
      })
      .select('id')
      .single()
    if (error) return NextResponse.json({ error: error.message, added }, { status: 500 })
    const rows = s.options.map((name, i) => ({ account_id: ctx.accountId, product_id: product.id, name, position: i, price: s.price }))
    const { error: vErr } = await db.from('product_variants').insert(rows)
    if (vErr) return NextResponse.json({ error: vErr.message, added }, { status: 500 })
    added++
  }
  return NextResponse.json({ added, theme })
}

export async function DELETE() {
  let ctx
  try {
    ctx = await requireRole('admin')
  } catch (err) {
    return toErrorResponse(err)
  }
  const { data, error } = await supabaseAdmin()
    .from('products')
    .delete()
    .eq('account_id', ctx.accountId)
    .like('external_key', `${SAMPLE_PREFIX}%`)
    .select('id')
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ removed: data?.length ?? 0 })
}
