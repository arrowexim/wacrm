import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'

// Edit a product, or archive it (active=false). Archived products keep
// their history and stop showing to the AI agent.
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  let ctx
  try {
    ctx = await requireRole('agent')
  } catch (err) {
    return toErrorResponse(err)
  }
  const b = await request.json().catch(() => null)
  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() }
  for (const [k, max] of [['name', 200], ['sku', 80], ['category', 80], ['description', 2000], ['unit', 20]] as const) {
    if (k in (b ?? {})) {
      const v = typeof b[k] === 'string' ? b[k].trim().slice(0, max) : null
      if (k === 'name' && !v) return NextResponse.json({ error: 'Name cannot be empty.' }, { status: 400 })
      patch[k] = v || null
    }
  }
  if ('price' in (b ?? {})) {
    const n = b.price === null || b.price === '' ? null : Number(b.price)
    if (n !== null && !(Number.isFinite(n) && n >= 0)) return NextResponse.json({ error: 'Invalid price.' }, { status: 400 })
    patch.price = n
  }
  if ('image_url' in (b ?? {})) {
    const u = typeof b.image_url === 'string' ? b.image_url.trim().slice(0, 1000) : ''
    if (u && !/^https:\/\/\S+$/i.test(u)) return NextResponse.json({ error: 'Image must be an https:// link.' }, { status: 400 })
    patch.image_url = u || null
  }
  if (typeof b?.active === 'boolean') patch.active = b.active
  const { data, error } = await supabaseAdmin()
    .from('products')
    .update(patch)
    .eq('id', id)
    .eq('account_id', ctx.accountId)
    .select('id')
    .maybeSingle()
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  if (!data) return NextResponse.json({ error: 'Product not found' }, { status: 404 })
  return NextResponse.json({ ok: true })
}
