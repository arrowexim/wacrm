// ============================================================
// Universal stock (any business). Products have variants (sizes,
// colours, lengths, or one "Default"); every change goes through
// apply_inventory_move() so qty and weighted-average cost stay right.
// ============================================================

import type { supabaseAdmin } from '@/lib/automations/admin-client'
import { PRICE_LIST } from '@/lib/sales/pricing'

type Db = ReturnType<typeof supabaseAdmin>

export const MOVE_REASONS = ['purchase', 'produce', 'sale', 'adjust', 'return', 'count'] as const
export type MoveReason = (typeof MOVE_REASONS)[number]

export function isMoveReason(r: unknown): r is MoveReason {
  return typeof r === 'string' && (MOVE_REASONS as readonly string[]).includes(r)
}

export interface MoveInput {
  accountId: string
  variantId: string
  qtyChange: number
  unitCost?: number
  reason: MoveReason
  note?: string | null
  lotId?: string | null
  quotationId?: string | null
  userId?: string | null
}

/** Change stock; returns the unit cost used (average cost for removals). */
export async function applyMove(db: Db, m: MoveInput): Promise<number> {
  const { data, error } = await db.rpc('apply_inventory_move', {
    p_account_id: m.accountId,
    p_variant_id: m.variantId,
    p_qty_change: m.qtyChange,
    p_unit_cost: m.unitCost ?? 0,
    p_reason: m.reason,
    p_note: m.note ?? null,
    p_lot_id: m.lotId ?? null,
    p_quotation_id: m.quotationId ?? null,
    p_user_id: m.userId ?? null,
  })
  if (error) throw new Error(error.message)
  return Number(data ?? 0)
}

/** Parse "S, M, L" or one per line into clean, unique variant names. */
export function parseVariantNames(raw: string): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const part of raw.split(/[\n,]/)) {
    const v = part.trim().slice(0, 120)
    if (v && !seen.has(v.toLowerCase())) {
      seen.add(v.toLowerCase())
      out.push(v)
    }
  }
  return out.slice(0, 100)
}

// ---------------- Hair export desk bridge ----------------
// The hair price list (product code + length) maps onto ordinary
// products/variants, found again by external_key.

export const hairProductKey = (code: string) => `hair:${code}`
export const hairVariantKey = (code: string, length: number) => `hair:${code}:${length}`

async function findOrInsert<T extends { id: string }>(
  select: () => PromiseLike<{ data: T | null }>,
  insert: () => PromiseLike<{ data: T | null; error: { code?: string; message: string } | null }>,
): Promise<T> {
  const found = await select()
  if (found.data) return found.data
  const ins = await insert()
  if (ins.data) return ins.data
  // Lost a race with another request: read the row it created.
  const again = await select()
  if (again.data) return again.data
  throw new Error(ins.error?.message ?? 'could not create inventory row')
}

/** The variant for a hair product code + length, created on first use. */
export async function hairVariantId(db: Db, accountId: string, code: string, length: number): Promise<string> {
  const p = PRICE_LIST[code]
  if (!p) throw new Error(`Unknown product ${code}`)
  const product = await findOrInsert<{ id: string }>(
    () => db.from('products').select('id').eq('account_id', accountId).eq('external_key', hairProductKey(code)).maybeSingle(),
    () =>
      db
        .from('products')
        .insert({
          account_id: accountId,
          name: p.label,
          sku: code,
          category: 'Hair bundles',
          unit: 'piece',
          option_name: 'Length',
          price_currency: 'USD',
          cost_currency: 'INR',
          external_key: hairProductKey(code),
        })
        .select('id')
        .single(),
  )
  const variant = await findOrInsert<{ id: string }>(
    () =>
      db
        .from('product_variants')
        .select('id')
        .eq('account_id', accountId)
        .eq('external_key', hairVariantKey(code, length))
        .maybeSingle(),
    () =>
      db
        .from('product_variants')
        .insert({
          account_id: accountId,
          product_id: product.id,
          name: `${length}"`,
          sku: `${code}-${length}`,
          price: p.prices[length] ?? null,
          position: length,
          external_key: hairVariantKey(code, length),
        })
        .select('id')
        .single(),
  )
  return variant.id
}

/** Ready stock for the AI agent: "Product: option x qty, ...", one line per product. */
export async function readyStockText(db: Db, accountId: string): Promise<string | null> {
  const { data } = await db
    .from('product_variants')
    .select('name, qty, position, product:products!inner(name, sku, external_key, active)')
    .eq('account_id', accountId)
    .gt('qty', 0)
    .order('position')
    .limit(500)
  if (!data || data.length === 0) return null
  const by = new Map<string, string[]>()
  for (const r of data as unknown as { name: string; qty: number; product: { name: string; sku: string | null; external_key: string | null; active: boolean } }[]) {
    if (!r.product.active) continue
    // Hair products are named by price-list code, which the ORDER tag uses.
    const key = r.product.external_key?.startsWith('hair:') && r.product.sku ? r.product.sku : r.product.name
    const arr = by.get(key) ?? []
    arr.push(r.name === 'Default' ? `x${Number(r.qty)}` : `${r.name} x${Number(r.qty)}`)
    by.set(key, arr)
  }
  if (by.size === 0) return null
  return [...by.entries()].map(([p, l]) => `${p}: ${l.join(', ')}`).join('\n')
}
