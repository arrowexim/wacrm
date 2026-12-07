import { describe, expect, it } from 'vitest'
import { bookingIcs, freeSlots, isFreeSlot, zonedTime, type BookingRules } from './booking'

const rules: BookingRules = {
  booking_minutes: 60,
  booking_days: [1, 2, 3, 4, 5],
  booking_start: 600,
  booking_end: 780,
  booking_timezone: 'Asia/Kolkata',
  booking_ahead_days: 7,
  booking_notice_hours: 3,
}
// Monday 7 Dec 2026, 09:00 India time (03:30 UTC)
const now = new Date('2026-12-07T03:30:00Z')

describe('zonedTime', () => {
  it('turns India wall time into UTC', () => {
    expect(zonedTime(2026, 12, 7, 600, 'Asia/Kolkata').toISOString()).toBe('2026-12-07T04:30:00.000Z')
  })
  it('handles a DST zone', () => {
    expect(zonedTime(2026, 7, 1, 600, 'America/New_York').toISOString()).toBe('2026-07-01T14:00:00.000Z')
    expect(zonedTime(2026, 12, 1, 600, 'America/New_York').toISOString()).toBe('2026-12-01T15:00:00.000Z')
  })
})

describe('freeSlots', () => {
  it('gives open-hour slots on working days, after the notice time', () => {
    const days = freeSlots(rules, now, [])
    // Today 10:00 and 11:00 are inside the 3-hour notice; 12:00 is free.
    expect(days[0]).toEqual({ date: '2026-12-07', slots: ['2026-12-07T06:30:00.000Z'] })
    expect(days[1].slots).toHaveLength(3)
    expect(days.map((d) => d.date)).not.toContain('2026-12-12') // Saturday
    expect(days.map((d) => d.date)).not.toContain('2026-12-13') // Sunday
  })
  it('leaves out booked slots', () => {
    const days = freeSlots(rules, now, ['2026-12-08T04:30:00.000Z'])
    expect(days[1].slots).not.toContain('2026-12-08T04:30:00.000Z')
    expect(isFreeSlot(rules, now, ['2026-12-08T04:30:00.000Z'], '2026-12-08T04:30:00Z')).toBe(false)
    expect(isFreeSlot(rules, now, [], '2026-12-08T05:30:00Z')).toBe(true)
    expect(isFreeSlot(rules, now, [], '2026-12-08T05:45:00Z')).toBe(false)
  })
})

describe('bookingIcs', () => {
  it('makes a calendar event', () => {
    const ics = bookingIcs({ id: 'b1', title: 'Video call, Shop', starts_at: '2026-12-08T04:30:00Z', ends_at: '2026-12-08T05:30:00Z' })
    expect(ics).toContain('DTSTART:20261208T043000Z')
    expect(ics).toContain('SUMMARY:Video call\\, Shop')
  })
})
