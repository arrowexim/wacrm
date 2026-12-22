// Bulk edit for products and their options (Store → Products → select →
// Bulk edit): name and collection per product; price, SKU and low-stock
// alert per option. Stock counts are not edited here: they move through
// stock moves so the history stays right.

export interface ProductEdit {
  id: string
  name?: string
  category?: string | null
}

export interface OptionEdit {
  id: string
  price?: number | null
  sku?: string | null
  low_stock_at?: number
}

export const BULK_LIMIT = 3000

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Prices to 2 decimals; null clears the price. Returns undefined for bad input. */
function price(v: unknown): number | null | undefined {
  if (v === null || v === '') return null
  const n = typeof v === 'number' ? v : Number(v)
  if (!Number.isFinite(n) || n < 0 || n > 100_000_000) return undefined
  return Math.round(n * 100) / 100
}

export function cleanBulkEdits(raw: unknown): { products: ProductEdit[]; options: OptionEdit[]; error?: string } {
  const b = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const products: ProductEdit[] = []
  const options: OptionEdit[] = []
  for (const r of Array.isArray(b.products) ? b.products : []) {
    if (!r || typeof r !== 'object' || !UUID.test(String((r as ProductEdit).id))) continue
    const x = r as Record<string, unknown>
    const e: ProductEdit = { id: String(x.id) }
    if (typeof x.name === 'string') {
      const n = x.name.trim().slice(0, 300)
      if (!n) return { products: [], options: [], error: 'A product name cannot be empty.' }
      e.name = n
    }
    if ('category' in x) e.category = typeof x.category === 'string' && x.category.trim() ? x.category.trim().slice(0, 80) : null
    if (Object.keys(e).length > 1) products.push(e)
  }
  for (const r of Array.isArray(b.options) ? b.options : []) {
    if (!r || typeof r !== 'object' || !UUID.test(String((r as OptionEdit).id))) continue
    const x = r as Record<string, unknown>
    const e: OptionEdit = { id: String(x.id) }
    if ('price' in x) {
      const p = price(x.price)
      if (p === undefined) return { products: [], options: [], error: 'One of the prices is not a valid number.' }
      e.price = p
    }
    if ('sku' in x) e.sku = typeof x.sku === 'string' && x.sku.trim() ? x.sku.trim().slice(0, 80) : null
    if ('low_stock_at' in x) {
      const n = Number(x.low_stock_at)
      e.low_stock_at = Number.isFinite(n) && n >= 0 ? Math.min(Math.floor(n), 1_000_000) : 0
    }
    if (Object.keys(e).length > 1) options.push(e)
  }
  if (products.length + options.length > BULK_LIMIT) return { products: [], options: [], error: `Save at most ${BULK_LIMIT} changes at a time.` }
  return { products, options }
}

/** "Set all to 50", "+10%", "-5%", "+3" (amount): the new price, 2 decimals, never below 0. */
export function adjustPrice(current: number | null, mode: 'set' | 'percent' | 'amount', value: number): number | null {
  if (!Number.isFinite(value)) return current
  if (mode === 'set') return Math.max(0, Math.round(value * 100) / 100)
  if (current === null) return null
  const next = mode === 'percent' ? current * (1 + value / 100) : current + value
  return Math.max(0, Math.round(next * 100) / 100)
}
