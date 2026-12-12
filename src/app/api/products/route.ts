import { NextResponse } from 'next/server'
import { getCurrentAccount, requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { applyMove, parseVariantNames } from '@/lib/inventory'

// Universal products & stock for any business.

const str = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null)
const money = (v: unknown) => {
  if (v === null || v === undefined || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null
}
const currency = (v: unknown, fallback: string) =>
  typeof v === 'string' && /^[A-Za-z]{3}$/.test(v) ? v.toUpperCase() : fallback

export async function GET() {
  try {
    const { supabase } = await getCurrentAccount()
    // Page through every product: a single request stops at 1000 rows,
    // which hid the rest of large catalogues (marketplace listings).
    const data: Record<string, unknown>[] = []
    for (let from = 0; from < 20000; from += 1000) {
      const { data: page, error } = await supabase
        .from('products')
        .select('*, variants:product_variants(id, name, sku, price, qty, avg_cost, low_stock_at, position)')
        .order('name')
        .order('id')
        .range(from, from + 999)
      if (error) return NextResponse.json({ error: error.message }, { status: 500 })
      data.push(...(page ?? []))
      if (!page || page.length < 1000) break
    }
    const products = data.map((p) => ({
      ...p,
      variants: [...((p.variants as { position: number; name: string }[] | null) ?? [])].sort(
        (a: { position: number; name: string }, b: { position: number; name: string }) =>
          a.position - b.position || a.name.localeCompare(b.name, undefined, { numeric: true }),
      ),
    }))
    return NextResponse.json({ products })
  } catch (err) {
    return toErrorResponse(err)
  }
}

export async function POST(request: Request) {
  let ctx
  try {
    ctx = await requireRole('agent')
  } catch (err) {
    return toErrorResponse(err)
  }
  const b = await request.json().catch(() => null)
  const name = str(b?.name, 200)
  if (!name) return NextResponse.json({ error: 'Product name is required.' }, { status: 400 })
  const optionName = str(b?.option_name, 60)
  const names = optionName ? parseVariantNames(String(b?.options ?? '')) : []
  if (optionName && names.length === 0) {
    return NextResponse.json({ error: `Add at least one ${optionName} option, e.g. S, M, L.` }, { status: 400 })
  }
  const db = supabaseAdmin()
  const { data: product, error } = await db
    .from('products')
    .insert({
      account_id: ctx.accountId,
      name,
      sku: str(b?.sku, 80),
      category: str(b?.category, 80),
      description: str(b?.description, 2000),
      unit: str(b?.unit, 20) ?? 'piece',
      option_name: optionName,
      price: money(b?.price),
      price_currency: currency(b?.price_currency, 'USD'),
      cost_currency: currency(b?.cost_currency, 'INR'),
    })
    .select('id')
    .single()
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  const lowAt = Math.max(0, Number(b?.low_stock_at) || 0)
  const rows = (names.length ? names : ['Default']).map((n, i) => ({
    account_id: ctx.accountId,
    product_id: product.id,
    name: n,
    position: i,
    low_stock_at: lowAt,
  }))
  const { data: variants, error: vErr } = await db.from('product_variants').insert(rows).select('id, name')
  if (vErr) return NextResponse.json({ error: vErr.message }, { status: 500 })

  // Optional opening stock: same quantity and unit cost for every option.
  const openingQty = Number(b?.opening_qty) || 0
  if (openingQty > 0) {
    for (const v of variants ?? []) {
      await applyMove(db, {
        accountId: ctx.accountId,
        variantId: v.id,
        qtyChange: openingQty,
        unitCost: money(b?.opening_unit_cost) ?? 0,
        reason: 'count',
        userId: ctx.userId,
        note: 'Opening stock',
      })
    }
  }
  return NextResponse.json({ id: product.id }, { status: 201 })
}
