import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { cleanBulkEdits } from '@/lib/store/bulk-edit'
import { applyMove } from '@/lib/inventory'

// Change many products at once:
//   { ids, action: 'archive' | 'activate' }
//   { ids, action: 'category', category }            set one category
//   { action: 'rename_category', from, to }           rename a collection everywhere
//   { ids, action: 'stock', qty, only_raise? }       set every option's stock (through stock moves)
//   { action: 'edit', products: [{id,name?,category?}], options: [{id,price?,sku?,low_stock_at?}] }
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

  if (b?.action === 'stock') {
    const target = Number(b.qty)
    if (!Number.isInteger(target) || target < 0 || target > 1_000_000) return NextResponse.json({ error: 'Enter a whole number of pieces.' }, { status: 400 })
    const raiseOnly = b.only_raise !== false
    const pids = Array.isArray(b.ids) ? (b.ids as unknown[]).filter((x): x is string => typeof x === 'string' && /^[0-9a-f-]{36}$/i.test(x)).slice(0, 3000) : []
    if (!pids.length) return NextResponse.json({ error: 'Pick some products first.' }, { status: 400 })
    const variants: { id: string; qty: number }[] = []
    // Paged: a select returns at most 1000 rows.
    for (let i = 0; i < pids.length; i += 200) {
      for (let from = 0; ; from += 1000) {
        const { data, error } = await db.from('product_variants').select('id, qty').eq('account_id', ctx.accountId).in('product_id', pids.slice(i, i + 200)).order('id').range(from, from + 999)
        if (error) return NextResponse.json({ error: 'Could not read stock.' }, { status: 500 })
        variants.push(...((data ?? []) as { id: string; qty: number }[]))
        if (!data || data.length < 1000) break
      }
    }
    const todo = variants
      .map((v) => ({ id: v.id, change: target - Number(v.qty ?? 0) }))
      .filter((v) => v.change !== 0 && (!raiseOnly || v.change > 0))
    let changed = 0
    let failed = 0
    for (let i = 0; i < todo.length; i += 10) {
      const res = await Promise.allSettled(
        todo.slice(i, i + 10).map((v) =>
          applyMove(db, { accountId: ctx.accountId, variantId: v.id, qtyChange: v.change, unitCost: 0, reason: v.change > 0 ? 'count' : 'adjust', userId: ctx.userId, note: `Bulk set stock to ${target}` }),
        ),
      )
      for (const r of res) {
        if (r.status === 'fulfilled') changed++
        else failed++
      }
    }
    if (failed) return NextResponse.json({ error: `${failed} option${failed === 1 ? '' : 's'} could not be updated.`, changed }, { status: 500 })
    return NextResponse.json({ ok: true, changed })
  }

  if (b?.action === 'edit') {
    const { products, options, error } = cleanBulkEdits(b)
    if (error) return NextResponse.json({ error }, { status: 400 })
    if (!products.length && !options.length) return NextResponse.json({ error: 'Nothing changed.' }, { status: 400 })
    let changed = 0
    let failed = 0
    const run = async (jobs: (() => PromiseLike<{ data: unknown[] | null; error: unknown }>)[]) => {
      for (let i = 0; i < jobs.length; i += 20) {
        const res = await Promise.all(jobs.slice(i, i + 20).map((j) => j()))
        for (const r of res) {
          if (r.error) failed++
          else changed += r.data?.length ?? 0
        }
      }
    }
    await run(
      products.map(({ id, ...patch }) => () =>
        db.from('products').update({ ...patch, updated_at: now }).eq('account_id', ctx.accountId).eq('id', id).select('id'),
      ),
    )
    await run(
      options.map(({ id, ...patch }) => () =>
        db.from('product_variants').update(patch).eq('account_id', ctx.accountId).eq('id', id).select('id'),
      ),
    )
    if (failed) return NextResponse.json({ error: `${failed} change${failed === 1 ? '' : 's'} could not be saved.`, changed }, { status: 500 })
    return NextResponse.json({ ok: true, changed })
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
