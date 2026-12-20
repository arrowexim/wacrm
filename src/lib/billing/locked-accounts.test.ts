import { describe, expect, it } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { isAccountLocked, lockedAccounts } from './billing'

const NOW = Date.parse('2026-12-21T00:00:00Z')
const past = '2026-12-01T00:00:00Z'
const future = '2027-01-15T00:00:00Z'

function fakeDb(rows: unknown[] | null, opts: { error?: boolean; throws?: boolean } = {}) {
  const calls: string[][] = []
  const db = {
    from(table: string) {
      if (opts.throws) throw new Error('boom')
      expect(table).toBe('account_billing')
      return {
        select() {
          return {
            in(_col: string, ids: string[]) {
              calls.push(ids)
              return Promise.resolve(opts.error ? { data: null, error: { message: 'x' } } : { data: rows, error: null })
            },
          }
        },
      }
    },
  }
  return { db: db as unknown as SupabaseClient, calls }
}

const row = (account_id: string, status: string, extra: Record<string, unknown> = {}) => ({
  account_id,
  plan: null,
  status,
  trial_ends_at: null,
  paypal_subscription_id: null,
  pending_plan: null,
  current_period_end: null,
  ...extra,
})

describe('lockedAccounts', () => {
  it('locks ended trials and lapsed plans only', async () => {
    const { db, calls } = fakeDb([
      row('trial-over', 'trialing', { trial_ends_at: past }),
      row('trial-on', 'trialing', { trial_ends_at: future }),
      row('paid', 'active'),
      row('comped', 'comped'),
      row('cancelled-old', 'cancelled', { current_period_end: past }),
      row('cancelled-still-paid', 'cancelled', { current_period_end: future }),
    ])
    const locked = await lockedAccounts(db, ['trial-over', 'trial-on', 'paid', 'comped', 'cancelled-old', 'cancelled-still-paid', 'no-row', 'trial-over'], NOW)
    expect([...locked].sort()).toEqual(['cancelled-old', 'trial-over'])
    expect(calls[0]).toHaveLength(7) // de-duplicated
  })

  it('skips the lookup when there is nothing to check', async () => {
    const { db, calls } = fakeDb([])
    expect((await lockedAccounts(db, [null, undefined, ''], NOW)).size).toBe(0)
    expect(calls).toHaveLength(0)
  })

  it('fails open on a database error or exception', async () => {
    expect((await lockedAccounts(fakeDb(null, { error: true }).db, ['a'], NOW)).size).toBe(0)
    expect((await lockedAccounts(fakeDb(null, { throws: true }).db, ['a'], NOW)).size).toBe(0)
  })

  it('isAccountLocked answers for one account', async () => {
    expect(await isAccountLocked(fakeDb([row('a', 'trialing', { trial_ends_at: past })]).db, 'a', NOW)).toBe(true)
    expect(await isAccountLocked(fakeDb([row('a', 'active')]).db, 'a', NOW)).toBe(false)
  })
})
