import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { parseVariantNames } from '@/lib/inventory'

// Add options (sizes, colours, lengths...) to a product.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  let ctx
  try {
    ctx = await requireRole('agent')
  } catch (err) {
    return toErrorResponse(err)
  }
  const b = await request.json().catch(() => null)
  const names = parseVariantNames(String(b?.options ?? ''))
  if (names.length === 0) return NextResponse.json({ error: 'Add at least one option.' }, { status: 400 })
  const db = supabaseAdmin()
  const { data: product } = await db.from('products').select('id').eq('id', id).eq('account_id', ctx.accountId).maybeSingle()
  if (!product) return NextResponse.json({ error: 'Product not found' }, { status: 404 })
  const { data: existing } = await db.from('product_variants').select('name, position').eq('product_id', id)
  const have = new Set((existing ?? []).map((v) => v.name.toLowerCase()))
  const start = Math.max(-1, ...(existing ?? []).map((v) => v.position)) + 1
  const rows = names
    .filter((n) => !have.has(n.toLowerCase()))
    .map((n, i) => ({ account_id: ctx.accountId, product_id: id, name: n, position: start + i }))
  if (rows.length === 0) return NextResponse.json({ error: 'Those options already exist.' }, { status: 409 })
  const { error } = await db.from('product_variants').insert(rows)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ added: rows.length }, { status: 201 })
}
