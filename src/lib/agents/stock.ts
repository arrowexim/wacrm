// ============================================================
// Stock agent: when a product that sells is running low, make one
// task with how many to make or buy. It never messages anyone.
// ============================================================

import type { supabaseAdmin } from '@/lib/automations/admin-client'

type Db = ReturnType<typeof supabaseAdmin>

export interface VariantForAgent {
  qty: number
  low_stock_at: number
  low_stock_alerted_on: string | null
}

/** Days of stock a selling item should not fall below. */
export const MIN_DAYS_LEFT = 14

/**
 * alert: low now and not yet told; reset: back above the line, so the
 * next drop alerts again; none: nothing to do.
 */
export function stockDecision(v: VariantForAgent, sold30: number): 'alert' | 'reset' | 'none' {
  const qty = Number(v.qty)
  const perDay = sold30 / 30
  const daysLeft = perDay > 0 ? qty / perDay : Infinity
  const belowLevel = Number(v.low_stock_at) > 0 && qty <= Number(v.low_stock_at)
  const low = sold30 > 0 && (belowLevel || daysLeft < MIN_DAYS_LEFT)
  if (low) return v.low_stock_alerted_on ? 'none' : 'alert'
  return v.low_stock_alerted_on ? 'reset' : 'none'
}

/** Pieces to add for about 60 days of sales. */
export const suggestQty = (qty: number, sold30: number) => Math.max(0, Math.ceil((sold30 / 30) * 60 - Math.max(0, qty)))

export async function runStockAgent(db: Db, today = new Date().toISOString().slice(0, 10)): Promise<{ tasks: number; reset: number }> {
  const since = new Date(Date.now() - 30 * 86_400_000).toISOString()
  const { data: moves } = await db.from('inventory_moves').select('variant_id, qty_change').eq('reason', 'sale').gte('created_at', since).limit(50000)
  const sold = new Map<string, number>()
  for (const m of moves ?? []) sold.set(m.variant_id as string, (sold.get(m.variant_id as string) ?? 0) + Math.abs(Number(m.qty_change)))

  // Only options that sold recently or were already flagged matter.
  const { data: flagged } = await db.from('product_variants').select('id').not('low_stock_alerted_on', 'is', null).limit(5000)
  const ids = [...new Set([...sold.keys(), ...(flagged ?? []).map((f) => f.id as string)])]
  const out = { tasks: 0, reset: 0 }
  for (let i = 0; i < ids.length; i += 300) {
    const { data: variants } = await db
      .from('product_variants')
      .select('id, account_id, name, qty, low_stock_at, low_stock_alerted_on, product:products(name, archived)')
      .in('id', ids.slice(i, i + 300))
    for (const v of variants ?? []) {
      const p = (Array.isArray(v.product) ? v.product[0] : v.product) as { name?: string; archived?: boolean } | null
      if (p?.archived) continue
      const s = sold.get(v.id as string) ?? 0
      const d = stockDecision(v as unknown as VariantForAgent, s)
      if (d === 'reset') {
        await db.from('product_variants').update({ low_stock_alerted_on: null }).eq('id', v.id)
        out.reset++
      } else if (d === 'alert') {
        const { data: claimed } = await db
          .from('product_variants')
          .update({ low_stock_alerted_on: today })
          .eq('id', v.id)
          .is('low_stock_alerted_on', null)
          .select('id')
          .maybeSingle()
        if (!claimed) continue
        const name = [p?.name, v.name !== 'Default' ? v.name : null].filter(Boolean).join(', ')
        const qty = Number(v.qty)
        const daysLeft = s > 0 ? Math.floor(Math.max(0, qty) / (s / 30)) : null
        const { error } = await db.from('tasks').insert({
          account_id: v.account_id,
          title: `Low stock: ${name}`.slice(0, 300),
          notes: `${qty} left, about ${daysLeft ?? 0} days at the last 30 days' pace (${s} sold). Make or buy about ${suggestQty(qty, s)} for 60 days.`,
          due_at: new Date().toISOString(),
          priority: 'high',
          source: 'stock_agent',
        })
        if (!error) out.tasks++
      }
    }
  }
  return out
}
