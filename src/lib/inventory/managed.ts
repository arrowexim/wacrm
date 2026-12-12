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
