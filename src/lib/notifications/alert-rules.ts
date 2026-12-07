// ============================================================
// Alert rules: pure, unit-tested. Which people get an alert, whether
// it goes to their phone, and quiet hours.
// ============================================================

export type AlertKind = 'buyer' | 'order' | 'payment' | 'lead' | 'followup' | 'system'
export type AlertPriority = 'high' | 'default'

export const ALERT_KINDS: { id: AlertKind; label: string; hint: string }[] = [
  { id: 'buyer', label: 'Buyer needs you', hint: 'The AI handed a WhatsApp chat to you' },
  { id: 'order', label: 'New orders', hint: 'Orders from your stores and big WhatsApp orders' },
  { id: 'payment', label: 'Payments', hint: 'Paid orders and payment links' },
  { id: 'lead', label: 'New leads', hint: 'Enquiries from TradeIndia, email and other feeds' },
  { id: 'followup', label: 'Follow-up reminders', hint: 'Leads to follow up today' },
  { id: 'system', label: 'Problems', hint: 'A store or lead feed stopped working' },
]

export const isAlertKind = (v: unknown): v is AlertKind => ALERT_KINDS.some((k) => k.id === v)

export interface AlertPrefs {
  muted_kinds: string[]
  silent_kinds: string[]
  push_enabled: boolean
  quiet_enabled: boolean
  /** Minutes after midnight, local time. */
  quiet_start: number
  quiet_end: number
  quiet_allow_urgent: boolean
  timezone: string
}

export const DEFAULT_PREFS: AlertPrefs = {
  muted_kinds: [],
  silent_kinds: [],
  push_enabled: true,
  quiet_enabled: false,
  quiet_start: 22 * 60,
  quiet_end: 7 * 60,
  quiet_allow_urgent: true,
  timezone: 'Asia/Kolkata',
}

/** Agents only get buyer hand-offs by default; owners and admins get everything. */
export function roleGets(role: string, kind: AlertKind): boolean {
  if (role === 'owner' || role === 'admin') return true
  if (role === 'agent') return kind === 'buyer'
  return false
}

/** Minutes after midnight in a time zone. */
export function localMinutes(now: Date, timezone: string): number {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', { timeZone: timezone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now)
    const h = Number(parts.find((p) => p.type === 'hour')?.value ?? 0)
    const m = Number(parts.find((p) => p.type === 'minute')?.value ?? 0)
    return (h % 24) * 60 + m
  } catch {
    return now.getUTCHours() * 60 + now.getUTCMinutes()
  }
}

export function inQuietHours(prefs: Pick<AlertPrefs, 'quiet_enabled' | 'quiet_start' | 'quiet_end' | 'timezone'>, now: Date): boolean {
  if (!prefs.quiet_enabled || prefs.quiet_start === prefs.quiet_end) return false
  const t = localMinutes(now, prefs.timezone)
  return prefs.quiet_start < prefs.quiet_end
    ? t >= prefs.quiet_start && t < prefs.quiet_end
    : t >= prefs.quiet_start || t < prefs.quiet_end
}

/** What happens to one alert for one person. */
export function deliveryFor(
  prefs: AlertPrefs,
  role: string,
  kind: AlertKind,
  priority: AlertPriority,
  now: Date,
): { bell: boolean; push: boolean } {
  if (!roleGets(role, kind) || prefs.muted_kinds.includes(kind)) return { bell: false, push: false }
  let push = prefs.push_enabled && !prefs.silent_kinds.includes(kind)
  if (push && inQuietHours(prefs, now) && !(priority === 'high' && prefs.quiet_allow_urgent)) push = false
  return { bell: true, push }
}

/** "22:00" <-> 1320 */
export const minutesToTime = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
export function timeToMinutes(s: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(s.trim())
  if (!m) return null
  const h = Number(m[1])
  const min = Number(m[2])
  return h < 24 && min < 60 ? h * 60 + min : null
}
