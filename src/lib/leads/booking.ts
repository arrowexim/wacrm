// ============================================================
// Bookings: free slots from a business's open hours, in its time zone.
// Pure and tested. Times are stored and sent as UTC ISO strings; the
// buyer's page shows them in the buyer's own time zone.
// ============================================================

export interface BookingRules {
  booking_minutes: number
  booking_days: number[] // 0 = Sunday … 6 = Saturday, in the business's time zone
  booking_start: number // minutes after midnight
  booking_end: number
  booking_timezone: string
  booking_ahead_days: number
  booking_notice_hours: number
}

/** Offset (ms) of a time zone from UTC at a given moment. */
export function tzOffsetMs(at: Date, tz: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(at)
  const g = (k: string) => Number(parts.find((p) => p.type === k)?.value ?? 0)
  const asUtc = Date.UTC(g('year'), g('month') - 1, g('day'), g('hour') % 24, g('minute'), g('second'))
  return asUtc - Math.floor(at.getTime() / 1000) * 1000
}

/** UTC instant for a wall-clock time in a time zone. */
export function zonedTime(y: number, m: number, d: number, minutes: number, tz: string): Date {
  const guess = new Date(Date.UTC(y, m - 1, d, Math.floor(minutes / 60), minutes % 60))
  const first = new Date(guess.getTime() - tzOffsetMs(guess, tz))
  // Re-check across a DST change.
  return new Date(guess.getTime() - tzOffsetMs(first, tz))
}

function zonedYmd(at: Date, tz: string): { y: number; m: number; d: number; dow: number } {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short' }).formatToParts(at)
  const g = (k: string) => parts.find((p) => p.type === k)?.value ?? ''
  const dow = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(g('weekday'))
  return { y: Number(g('year')), m: Number(g('month')), d: Number(g('day')), dow }
}

export interface SlotDay {
  date: string // YYYY-MM-DD in the business's time zone
  slots: string[] // UTC ISO start times
}

/** Free slots for the next days, leaving out booked ones and anything too soon. */
export function freeSlots(rules: BookingRules, now: Date, booked: string[]): SlotDay[] {
  const tz = rules.booking_timezone || 'UTC'
  const step = Math.max(10, rules.booking_minutes)
  const earliest = now.getTime() + rules.booking_notice_hours * 3600 * 1000
  const taken = new Set(booked.map((b) => new Date(b).toISOString()))
  const out: SlotDay[] = []
  const today = zonedYmd(now, tz)
  for (let i = 0; i < Math.min(90, rules.booking_ahead_days); i++) {
    const noonUtc = new Date(Date.UTC(today.y, today.m - 1, today.d + i, 12))
    const day = zonedYmd(noonUtc, tz)
    if (!rules.booking_days.includes(day.dow)) continue
    const slots: string[] = []
    for (let t = rules.booking_start; t + step <= rules.booking_end; t += step) {
      const at = zonedTime(day.y, day.m, day.d, t, tz)
      if (at.getTime() < earliest) continue
      const iso = at.toISOString()
      if (!taken.has(iso)) slots.push(iso)
    }
    if (slots.length) out.push({ date: `${day.y}-${String(day.m).padStart(2, '0')}-${String(day.d).padStart(2, '0')}`, slots })
  }
  return out
}

/** Is this exact start time one of the free slots? */
export function isFreeSlot(rules: BookingRules, now: Date, booked: string[], start: string): boolean {
  const iso = new Date(start).toISOString()
  return freeSlots(rules, now, booked).some((d) => d.slots.includes(iso))
}

/** A calendar file (.ics) for the booking. */
export function bookingIcs(b: { id: string; title: string; starts_at: string; ends_at: string; description?: string }): string {
  const f = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
  const esc = (s: string) => s.replace(/[\\,;]/g, (c) => `\\${c}`).replace(/\n/g, '\\n')
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//OrchidBird//Booking//EN',
    'BEGIN:VEVENT',
    `UID:${b.id}@sellora`,
    `DTSTAMP:${f(new Date().toISOString())}`,
    `DTSTART:${f(b.starts_at)}`,
    `DTEND:${f(b.ends_at)}`,
    `SUMMARY:${esc(b.title)}`,
    ...(b.description ? [`DESCRIPTION:${esc(b.description)}`] : []),
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n')
}
