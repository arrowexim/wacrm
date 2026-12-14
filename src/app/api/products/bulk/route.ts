import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'

// Change many products at once:
//   { ids, action: 'archive' | 'activate' }
//   { ids, action: 'category', category }            set one category
//   { action: 'rename_category', from, to }           rename a collection everywhere
export async function POST(request: Request) {
  let ctx
  try {
    ctx = await requireRole('agent')
  } catch (err) {
    return toErrorResponse(err)
  }
  const b = (await request.json().catch(() => null)) as Record<string, unknown> | null
  const db = supabaseAdmin()
  const now = new Date().toISOString()

  if (b?.action === 'rename_category') {
    const from = typeof b.from === 'string' ? b.from.trim() : ''
    const to = typeof b.to === 'string' ? b.to.trim().slice(0, 80) : ''
    if (!from || !to) return NextResponse.json({ error: 'Give the old and new name.' }, { status: 400 })
    const { data, error } = await db.from('products').update({ category: to, updated_at: now }).eq('account_id', ctx.accountId).eq('category', from).select('id')
    if (error) return NextResponse.json({ error: 'Could not rename.' }, { status: 500 })
    return NextResponse.json({ ok: true, changed: data?.length ?? 0 })
  }

  const ids = Array.isArray(b?.ids) ? (b.ids as unknown[]).filter((x): x is string => typeof x === 'string' && /^[0-9a-f-]{36}$/i.test(x)).slice(0, 2000) : []
  if (!ids.length) return NextResponse.json({ error: 'Pick some products first.' }, { status: 400 })
  let patch: Record<string, unknown>
  if (b?.action === 'archive') patch = { active: false }
  else if (b?.action === 'activate') patch = { active: true }
  else if (b?.action === 'category') {
    const c = typeof b.category === 'string' ? b.category.trim().slice(0, 80) : ''
    patch = { category: c || null }
  } else return NextResponse.json({ error: 'Unknown action' }, { status: 400 })
  let changed = 0
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await db.from('products').update({ ...patch, updated_at: now }).eq('account_id', ctx.accountId).in('id', ids.slice(i, i + 200)).select('id')
    if (error) return NextResponse.json({ error: 'Could not save.', changed }, { status: 500 })
    changed += data?.length ?? 0
  }
  return NextResponse.json({ ok: true, changed })
}
