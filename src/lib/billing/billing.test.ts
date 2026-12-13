import { describe, expect, it } from 'vitest'
import { daysLeft, hasAccess, type Billing } from './billing'

const base: Billing = { plan: null, status: 'trialing', trial_ends_at: null, paypal_subscription_id: null, pending_plan: null, current_period_end: null }
const now = Date.parse('2026-12-13T00:00:00Z')

describe('hasAccess', () => {
  it('allows comped, active and running trials', () => {
    expect(hasAccess({ ...base, status: 'comped' }, now)).toBe(true)
    expect(hasAccess({ ...base, status: 'active' }, now)).toBe(true)
    expect(hasAccess({ ...base, trial_ends_at: '2026-12-20T00:00:00Z' }, now)).toBe(true)
  })
  it('stops after the trial or the paid period ends', () => {
    expect(hasAccess({ ...base, trial_ends_at: '2026-12-01T00:00:00Z' }, now)).toBe(false)
    expect(hasAccess({ ...base, status: 'cancelled', current_period_end: '2026-12-20T00:00:00Z' }, now)).toBe(true)
    expect(hasAccess({ ...base, status: 'cancelled', current_period_end: '2026-12-01T00:00:00Z' }, now)).toBe(false)
  })
  it('counts days left', () => {
    expect(daysLeft('2026-12-15T12:00:00Z', now)).toBe(3)
    expect(daysLeft('2026-12-01T00:00:00Z', now)).toBe(0)
  })
})
