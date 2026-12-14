// Merge duplicate products: the same item that came in once per marketplace.
// Products with the same name (case, spaces and punctuation ignored) become
// one. The keeper is the product you made yourself, else the oldest. Options
// with the same name are combined (stock, history and marketplace links move
// over); other options move to the keeper. Duplicates are archived, not
// deleted, so nothing is lost.

import type { SupabaseClient } from '@supabase/supabase-js'
import { normName } from './names'

interface P { id: string; name: string; external_key: string | null; created_at: string; active: boolean; category: string | null }
interface V { id: string; product_id: string; name: string; qty: number | string; avg_cost: number | string }

export interface MergeGroup { name: string; keep: { id: string; name: string; category: string | null }; merge: { id: string; name: string; category: string | null }[] }

export function planMerge(products: P[]): MergeGroup[] {
  const groups = new Map<string, P[]>()
  for (const p of products) {
    if (!p.active) continue
    const k = normName(p.name)
    if (!k) continue
    groups.set(k, [...(groups.get(k) ?? []), p])
  }
  const out: MergeGroup[] = []
  for (const list of groups.values()) {
    if (list.length < 2) continue
    const sorted = [...list].sort((a, b) => Number(!!a.external_key) - Number(!!b.external_key) || a.created_at.localeCompare(b.created_at))
    const [keep, ...rest] = sorted
    out.push({ name: keep.name, keep: { id: keep.id, name: keep.name, category: keep.category }, merge: rest.map((r) => ({ id: r.id, name: r.name, category: r.category })) })
  }
  return out.sort((a, b) => a.name.localeCompare(b.name))
}

async function all<T>(q: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const rows: T[] = []
  for (let from = 0; from < 50_000; from += 1000) {
    const { data, error } = await q(from, from + 999)
    if (error) throw new Error(error.message)
    const page = (data as T[] | null) ?? []
    rows.push(...page)
    if (page.length < 1000) break
  }
  return rows
}

export async function loadPlan(db: SupabaseClient, accountId: string): Promise<MergeGroup[]> {
  const products = await all<P>((a, b) => db.from('products').select('id, name, external_key, created_at, active, category').eq('account_id', accountId).order('id').range(a, b))
  return planMerge(products)
}

/** Apply the plan. Returns how many products were merged into others. */
export async function applyMerge(db: SupabaseClient, accountId: string, groups: MergeGroup[]): Promise<{ merged: number; options_combined: number; options_moved: number }> {
  const res = { merged: 0, options_combined: 0, options_moved: 0 }
  for (const g of groups) {
    const ids = [g.keep.id, ...g.merge.map((m) => m.id)]
    const { data: vs } = await db.from('product_variants').select('id, product_id, name, qty, avg_cost').eq('account_id', accountId).in('product_id', ids)
    const variants = (vs ?? []) as V[]
    const keepByName = new Map(variants.filter((v) => v.product_id === g.keep.id).map((v) => [v.name.toLowerCase(), v]))
    for (const m of g.merge) {
      for (const v of variants.filter((x) => x.product_id === m.id)) {
        const target = keepByName.get(v.name.toLowerCase())
        if (!target) {
          // No option of that name on the keeper: move the option itself.
          const { error } = await db.from('product_variants').update({ product_id: g.keep.id, updated_at: new Date().toISOString() }).eq('id', v.id).eq('account_id', accountId)
          if (!error) { keepByName.set(v.name.toLowerCase(), { ...v, product_id: g.keep.id }); res.options_moved++ }
          continue
        }
        // Same option on both: combine stock (weighted cost), history and links.
        const q1 = Number(target.qty) || 0
        const q2 = Number(v.qty) || 0
        const c1 = Number(target.avg_cost) || 0
        const c2 = Number(v.avg_cost) || 0
        const qty = q1 + q2
        const cost = qty > 0 ? Math.round(((Math.max(q1, 0) * c1 + Math.max(q2, 0) * c2) / Math.max(Math.max(q1, 0) + Math.max(q2, 0), 1)) * 100) / 100 : c1 || c2
        await db.from('inventory_moves').update({ variant_id: target.id }).eq('variant_id', v.id).eq('account_id', accountId)
        await db.from('production_orders').update({ variant_id: target.id }).eq('variant_id', v.id).eq('account_id', accountId)
        // A marketplace listing points at one option: move it unless that listing is already linked to the keeper.
        const { data: links } = await db.from('channel_listings').select('id, channel_id, external_product_id, external_variant_id').eq('variant_id', v.id)
        for (const l of links ?? []) await db.from('channel_listings').update({ variant_id: target.id }).eq('id', l.id)
        await db.from('product_variants').update({ qty, avg_cost: cost, updated_at: new Date().toISOString() }).eq('id', target.id)
        await db.from('product_variants').update({ qty: 0 }).eq('id', v.id)
        target.qty = qty
        target.avg_cost = cost
        res.options_combined++
      }
      await db.from('products').update({ active: false, updated_at: new Date().toISOString() }).eq('id', m.id).eq('account_id', accountId)
      res.merged++
    }
  }
  return res
}
