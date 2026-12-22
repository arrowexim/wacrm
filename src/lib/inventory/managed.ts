// Stock is "managed" for an option once it has any stock movement
// (purchase, production, count, sale). Options that never had one are
// made to order: qty 0 there means "not counted", not "sold out", so
// they are left out of out-of-stock counts and alerts.

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any

const chunk = <T,>(a: T[], n: number) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n))

/** Of these option ids, the ones whose stock is managed. */
export async function managedVariantIds(db: Db, accountId: string, ids: string[]): Promise<Set<string>> {
  const managed = new Set<string>()
  for (const part of chunk([...new Set(ids)], 300)) {
    const { data } = await db.from('inventory_moves').select('variant_id').eq('account_id', accountId).in('variant_id', part).limit(100000)
    for (const d of (data ?? []) as { variant_id: string }[]) managed.add(d.variant_id)
  }
  return managed
}

/**
 * Whole units a buyer can still order of an option with stock, or null when
 * there is no number to go by. Zero or less says nothing by itself: it is
 * "sold out" only for a tracked option (soldOutIds).
 */
export function unitsLeft(qty: unknown): number | null {
  const n = Number(qty)
  return n > 0 ? Math.floor(n) : null
}

/**
 * The options that are sold out (of `only`, or the whole account): their stock is tracked and
 * none is left. Tracked means the owner (or a connected shop) has put a
 * number on it: a purchase, production, count or adjustment. A sale or a
 * return alone doesn't start tracking, so a made-to-order option doesn't
 * become "sold out" after its first sale.
 */
export async function soldOutIds(db: Db, accountId: string, only?: string[]): Promise<Set<string>> {
  const out = new Set<string>()
  // One row per option, not per stock change. A read returns at most 1000 rows.
  for (let from = 0; from < 50000; from += 1000) {
    let q = db
      .from('product_variants')
      .select('id, inventory_moves!inner(id)')
      .eq('account_id', accountId)
      .lte('qty', 0)
      .in('inventory_moves.reason', ['purchase', 'produce', 'count', 'adjust'])
      .limit(1, { referencedTable: 'inventory_moves' })
    if (only) q = q.in('id', only)
    const { data, error } = await q.order('id').range(from, from + 999)
    if (error) throw new Error(`Could not check stock: ${error.message}`)
    for (const d of (data ?? []) as { id: string }[]) out.add(d.id)
    if ((data ?? []).length < 1000) break
  }
  return out
}

export interface StockRow {
  id: string
  qty: number | string
  low_stock_at: number | string | null
}

/** Out-of-stock and low-stock counts, counting only managed options. */
export async function stockCounts(db: Db, accountId: string, rows: StockRow[]): Promise<{ out: number; low: number; madeToOrder: number }> {
  const zero = rows.filter((r) => Number(r.qty) <= 0)
  const managed = zero.length ? await managedVariantIds(db, accountId, zero.map((r) => r.id)) : new Set<string>()
  const out = zero.filter((r) => managed.has(r.id)).length
  const low = rows.filter((r) => Number(r.qty) > 0 && r.low_stock_at != null && Number(r.low_stock_at) > 0 && Number(r.qty) <= Number(r.low_stock_at)).length
  return { out, low, madeToOrder: zero.length - out }
}
