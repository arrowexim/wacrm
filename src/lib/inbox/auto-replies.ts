// Automatic WhatsApp replies that need no flow or automation, like WATI's
// "default actions":
//   * STOP / START: a buyer opts out of broadcasts (and back in).
//   * Welcome: the first time a buyer ever messages.
//   * Away: outside business hours, at most once every 12 hours per chat.
// Settings live in inbox_settings (migration 124), one row per workspace.

export interface DayHours {
  open: string // "09:00"
  close: string // "18:00"
}

export interface AutoReplySettings {
  stop_enabled: boolean
  stop_reply: string
  start_reply: string
  welcome_enabled: boolean
  welcome_text: string
  away_enabled: boolean
  away_text: string
  timezone: string
  /** Sunday = 0 … Saturday = 6. null = closed all day. */
  hours: (DayHours | null)[]
}

export const DEFAULT_AUTO_REPLIES: AutoReplySettings = {
  stop_enabled: true,
  stop_reply: "You're unsubscribed. You won't get offers from us any more. Send START to subscribe again.",
  start_reply: "Welcome back! You'll get our updates and offers again. Send STOP any time to unsubscribe.",
  welcome_enabled: false,
  welcome_text: 'Hi! Thanks for messaging us. How can we help you today?',
  away_enabled: false,
  away_text: "Thanks for your message! We're closed right now. We'll reply as soon as we open.",
  timezone: 'Asia/Kolkata',
  hours: [
    null,
    { open: '09:00', close: '18:00' },
    { open: '09:00', close: '18:00' },
    { open: '09:00', close: '18:00' },
    { open: '09:00', close: '18:00' },
    { open: '09:00', close: '18:00' },
    { open: '09:00', close: '14:00' },
  ],
}

export const AUTO_REPLY_LIMIT = 1000
export const AWAY_GAP_MS = 12 * 60 * 60 * 1000

const STOP_WORDS = ['stop', 'unsubscribe', 'stop all', 'opt out', 'optout', 'cancel subscription', 'stop promotions', 'remove me']
const START_WORDS = ['start', 'subscribe', 'unstop', 'opt in', 'optin', 'resubscribe']

function bare(text: string): string {
  return text.toLowerCase().replace(/[^\p{L}\p{N} ]+/gu, ' ').replace(/\s+/g, ' ').trim()
}

/** The whole message is a stop word ("STOP", "stop.", "Unsubscribe"), not a sentence containing one. */
export function isStopMessage(text: string): boolean {
  return STOP_WORDS.includes(bare(text))
}

export function isStartMessage(text: string): boolean {
  return START_WORDS.includes(bare(text))
}

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/

function minutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number)
  return h * 60 + m
}

/** Day of week and minutes since midnight in the given time zone. */
export function localClock(now: Date, timezone: string): { day: number; mins: number } {
  let parts: Intl.DateTimeFormatPart[]
  try {
    parts = new Intl.DateTimeFormat('en-US', { timeZone: timezone, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now)
  } catch {
    parts = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now)
  }
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '0'
  const day = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(get('weekday'))
  return { day, mins: Number(get('hour')) * 60 + Number(get('minute')) }
}

/** Open right now? A day whose close is before its open runs past midnight. */
export function isOpenNow(settings: Pick<AutoReplySettings, 'hours' | 'timezone'>, now = new Date()): boolean {
  const { day, mins } = localClock(now, settings.timezone)
  const today = settings.hours[day]
  if (today && HHMM.test(today.open) && HHMM.test(today.close)) {
    const o = minutes(today.open)
    const c = minutes(today.close)
    if (o < c ? mins >= o && mins < c : mins >= o) return true
  }
  // Yesterday's overnight shift still running.
  const y = settings.hours[(day + 6) % 7]
  if (y && HHMM.test(y.open) && HHMM.test(y.close) && minutes(y.close) < minutes(y.open) && mins < minutes(y.close)) return true
  return false
}

function validZone(tz: unknown): tz is string {
  if (typeof tz !== 'string' || !tz) return false
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz })
    return true
  } catch {
    return false
  }
}

/** Clean settings from the browser or the database; anything odd falls back to the default. */
export function cleanAutoReplies(raw: unknown): AutoReplySettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const d = DEFAULT_AUTO_REPLIES
  const text = (v: unknown, fallback: string) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, AUTO_REPLY_LIMIT) : fallback)
  const bool = (v: unknown, fallback: boolean) => (typeof v === 'boolean' ? v : fallback)
  const hours = Array.isArray(r.hours) && r.hours.length === 7
    ? r.hours.map((h) => {
        if (!h || typeof h !== 'object') return null
        const { open, close } = h as Record<string, unknown>
        return typeof open === 'string' && typeof close === 'string' && HHMM.test(open) && HHMM.test(close) && open !== close ? { open, close } : null
      })
    : d.hours
  return {
    stop_enabled: bool(r.stop_enabled, d.stop_enabled),
    stop_reply: text(r.stop_reply, d.stop_reply),
    start_reply: text(r.start_reply, d.start_reply),
    welcome_enabled: bool(r.welcome_enabled, d.welcome_enabled),
    welcome_text: text(r.welcome_text, d.welcome_text),
    away_enabled: bool(r.away_enabled, d.away_enabled),
    away_text: text(r.away_text, d.away_text),
    timezone: validZone(r.timezone) ? r.timezone : d.timezone,
    hours,
  }
}

export type AutoReplyDecision =
  | { kind: 'stop'; reply: string }
  | { kind: 'start'; reply: string }
  | { kind: 'replies'; texts: string[]; away: boolean }

/**
 * What to do with an inbound message. STOP/START take the whole message
 * (no bot or AI reply after). Otherwise, zero to two plain replies: the
 * welcome for a first message, then the away note when closed and not
 * sent to this chat in the last 12 hours.
 */
export function decideAutoReplies(args: {
  settings: AutoReplySettings
  text: string
  isFirstInbound: boolean
  optedOut: boolean
  awaySentAt: string | null
  now?: Date
}): AutoReplyDecision {
  const { settings: s, text } = args
  const now = args.now ?? new Date()
  if (s.stop_enabled && text) {
    if (isStopMessage(text)) return { kind: 'stop', reply: s.stop_reply }
    if (args.optedOut && isStartMessage(text)) return { kind: 'start', reply: s.start_reply }
  }
  const texts: string[] = []
  if (s.welcome_enabled && args.isFirstInbound) texts.push(s.welcome_text)
  let away = false
  if (s.away_enabled && !isOpenNow(s, now)) {
    const last = args.awaySentAt ? Date.parse(args.awaySentAt) : NaN
    if (!(now.getTime() - last < AWAY_GAP_MS)) {
      texts.push(s.away_text)
      away = true
    }
  }
  return { kind: 'replies', texts, away }
}
