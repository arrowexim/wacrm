import { describe, expect, it } from 'vitest'
import { addDays, needsReorderReminder, needsStandingReminder, nextStandingDue, reorderDueOn, tierPrice, typicalGapDays } from './index'

describe('resellers', () => {
  const today = '2026-12-06'

  it('works out reorder dates and reminders once per cycle', () => {
    expect(addDays('2026-12-30', 5)).toBe('2027-01-04')
    expect(reorderDueOn('2026-11-01', 30)).toBe('2026-12-01')
    expect(reorderDueOn(null, 30)).toBeNull()
    const r = { last_order_on: '2026-11-01', reorder_days: 30, last_reminded_on: null }
    expect(needsReorderReminder(r, today)).toBe(true)
    expect(needsReorderReminder({ ...r, last_reminded_on: '2026-12-02' }, today)).toBe(false)
    expect(needsReorderReminder({ ...r, last_reminded_on: '2026-10-01' }, today)).toBe(true)
    expect(needsReorderReminder({ ...r, reorder_days: 60 }, today)).toBe(false)
  })

  it('handles standing orders', () => {
    expect(needsStandingReminder({ active: true, next_due_on: '2026-12-06', last_reminded_on: null }, today)).toBe(true)
    expect(needsStandingReminder({ active: false, next_due_on: '2026-12-01', last_reminded_on: null }, today)).toBe(false)
    expect(needsStandingReminder({ active: true, next_due_on: '2026-12-01', last_reminded_on: '2026-12-01' }, today)).toBe(false)
    expect(nextStandingDue('2026-12-01', 30, today)).toBe('2026-12-31')
    expect(nextStandingDue('2026-10-01', 14, today)).toBe('2026-12-10')
  })

  it('prices by tier and finds the usual gap', () => {
    expect(tierPrice(85, 10)).toBe(76.5)
    expect(tierPrice(85, 200)).toBe(8.5)
    expect(typicalGapDays(['2026-01-01', '2026-02-01', '2026-03-01', '2026-03-01'])).toBe(30)
    expect(typicalGapDays(['2026-01-01'])).toBeNull()
  })
})
