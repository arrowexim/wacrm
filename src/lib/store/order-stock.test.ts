import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'

const alertOwner = vi.hoisted(() => vi.fn<(a: { message: string }) => Promise<void>>(async () => undefined))
vi.mock('@/lib/sales/owner-alert', () => ({ alertOwner }))

import { closeOrder, markOrderPaidByHand, type StoreOrderRow } from './orders'
import { isAbandoned } from './order-status'

const V = '0b6f3c1e-1111-4222-8333-944455556666'

/** A database with one order; status changes only land when the filter matches, as in Postgres. */
function fake(status: string, short = 0) {
  const row = { status }
  const db = {
    from(table: string) {
      let patch: { status?: string } | null = null
      let allowed: string[] | null = null
      const run = () => {
        if (table === 'store_orders') {
          if (!patch || !allowed?.includes(row.status)) return { data: [], error: null }
          row.status = patch.status!
          return { data: [{ id: 'o1' }], error: null }
        }
        return { data: short ? [{ id: V, name: 'Default', qty: -short, products: { name: 'Mug' } }] : [], error: null }
      }
      const q: Record<string, unknown> = { then: (ok: (v: unknown) => unknown) => Promise.resolve(run()).then(ok) }
      for (const m of ['select', 'eq', 'lt', 'lte', 'limit', 'order', 'range']) q[m] = () => q
      q.update = (p: { status: string }) => ((patch = p), q)
      q.in = (_: string, v: string[]) => ((allowed = v), q)
      return q
    },
  } as unknown as SupabaseClient
  return { db, row }
}
const order = (status: string): StoreOrderRow => ({ id: 'o1', account_id: 'a1', number: 'W1', status, total: 26, buyer_name: 'Ada', buyer_email: null, country: null, provider_order_id: null, provider: 'cod', lines: [{ description: 'Mug', qty: 2, variantId: V }] })

describe('closing an order', () => {
  it('refunds only a paid order, once', async () => {
    const { db, row } = fake('paid')
    expect(await closeOrder(db, order('paid'), 'refunded')).toBe('refunded')
    expect(row.status).toBe('refunded')
    expect(await closeOrder(db, order('paid'), 'refunded')).toBeNull()
    expect(await closeOrder(fake('awaiting_payment').db, order('awaiting_payment'), 'refunded')).toBeNull()
  })
  it('cancels paid and waiting orders, but not one that is already closed', async () => {
    expect(await closeOrder(fake('paid').db, order('paid'), 'cancelled')).toBe('cancelled')
    expect(await closeOrder(fake('awaiting_payment').db, order('awaiting_payment'), 'cancelled')).toBe('cancelled')
    expect(await closeOrder(fake('refunded').db, order('paid'), 'cancelled')).toBeNull()
  })
})

describe('a paid order', () => {
  it('tells the owner when more was sold than there is', async () => {
    alertOwner.mockClear()
    await markOrderPaidByHand(fake('awaiting_payment', 1).db, order('awaiting_payment'))
    expect(alertOwner.mock.calls[0][0].message).toContain('Sold more than you have in stock: Mug: 1 short.')
  })
  it('says nothing about stock when there is enough, and alerts once if two confirmations race', async () => {
    alertOwner.mockClear()
    const { db } = fake('awaiting_payment')
    await Promise.all([markOrderPaidByHand(db, order('awaiting_payment')), markOrderPaidByHand(db, order('awaiting_payment'))])
    expect(alertOwner).toHaveBeenCalledTimes(1)
    expect(alertOwner.mock.calls[0][0].message).not.toContain('stock')
  })
})

describe('isAbandoned', () => {
  it('is only a checkout the buyer left, never an order the shop cancelled', () => {
    expect(isAbandoned({ status: 'pending', provider: 'paypal' })).toBe(true)
    expect(isAbandoned({ status: 'cancelled', provider: 'paypal', paid_at: null })).toBe(true)
    expect(isAbandoned({ status: 'cancelled', provider: 'paypal', paid_at: '2026-12-22' })).toBe(false)
    expect(isAbandoned({ status: 'cancelled', provider: 'cod', paid_at: null })).toBe(false)
    expect(isAbandoned({ status: 'refunded', provider: 'paypal', paid_at: '2026-12-22' })).toBe(false)
  })
})

// The stock itself is changed by the trigger in this migration. These guard the parts that keep it safe.
describe('migration 125', () => {
  const sql = readFileSync(join(process.cwd(), 'supabase/migrations/125_store_order_stock.sql'), 'utf8')
  it('changes stock in the same transaction as the status, only for counted options', () => {
    expect(sql).toMatch(/AFTER INSERT OR UPDATE OF status ON store_orders\s+FOR EACH ROW/)
    expect(sql).toContain("m.reason IN ('purchase', 'produce', 'count', 'adjust')")
    expect(sql).toContain('v.account_id = NEW.account_id')
  })
  it('adds to the current number (never writes back one it read) and locks options in a fixed order', () => {
    expect(sql).toContain('SET qty = qty - r.qty')
    expect(sql).toContain('qty = qty + r.qty')
    expect(sql).toMatch(/ORDER BY v\.id\s+LOOP/)
    expect(sql).toMatch(/ORDER BY m\.variant_id\s+LOOP/)
  })
})
