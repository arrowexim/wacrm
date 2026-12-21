import { describe, expect, it } from 'vitest'
import { cleanAutoReplies, decideAutoReplies, DEFAULT_AUTO_REPLIES, isOpenNow, isStartMessage, isStopMessage } from './auto-replies'

const s = { ...DEFAULT_AUTO_REPLIES, timezone: 'UTC' }
// 2026-12-21 is a Monday.
const mon = (hhmm: string) => new Date(`2026-12-21T${hhmm}:00Z`)

describe('stop words', () => {
  it('needs the whole message to be a stop word', () => {
    expect(isStopMessage('STOP')).toBe(true)
    expect(isStopMessage(' stop. ')).toBe(true)
    expect(isStopMessage('Unsubscribe')).toBe(true)
    expect(isStopMessage("don't stop sending")).toBe(false)
    expect(isStartMessage('Start!')).toBe(true)
  })
})

describe('isOpenNow', () => {
  it('follows the hours of the day', () => {
    expect(isOpenNow(s, mon('10:00'))).toBe(true)
    expect(isOpenNow(s, mon('18:00'))).toBe(false)
    expect(isOpenNow(s, mon('08:59'))).toBe(false)
    expect(isOpenNow(s, new Date('2026-12-20T10:00:00Z'))).toBe(false) // Sunday closed
  })
  it('handles overnight shifts', () => {
    const night = { ...s, hours: [null, { open: '22:00', close: '02:00' }, null, null, null, null, null] }
    expect(isOpenNow(night, mon('23:00'))).toBe(true)
    expect(isOpenNow(night, new Date('2026-12-22T01:00:00Z'))).toBe(true)
    expect(isOpenNow(night, new Date('2026-12-22T03:00:00Z'))).toBe(false)
  })
  it('uses the time zone', () => {
    // 05:00 UTC is 10:30 in India.
    expect(isOpenNow({ ...s, timezone: 'Asia/Kolkata' }, mon('05:00'))).toBe(true)
  })
})

describe('decideAutoReplies', () => {
  const base = { settings: s, text: 'hello', isFirstInbound: false, optedOut: false, awaySentAt: null }
  it('takes STOP and START', () => {
    expect(decideAutoReplies({ ...base, text: 'stop' }).kind).toBe('stop')
    expect(decideAutoReplies({ ...base, text: 'start', optedOut: true }).kind).toBe('start')
    expect(decideAutoReplies({ ...base, text: 'start' }).kind).toBe('replies')
    expect(decideAutoReplies({ ...base, text: 'stop', settings: { ...s, stop_enabled: false } }).kind).toBe('replies')
  })
  it('sends welcome and away once every 12 hours', () => {
    const on = { ...s, welcome_enabled: true, away_enabled: true }
    const night = mon('22:00')
    expect(decideAutoReplies({ ...base, settings: on, isFirstInbound: true, now: night })).toEqual({ kind: 'replies', texts: [on.welcome_text, on.away_text], away: true })
    expect(decideAutoReplies({ ...base, settings: on, now: night, awaySentAt: mon('20:00').toISOString() })).toEqual({ kind: 'replies', texts: [], away: false })
    expect(decideAutoReplies({ ...base, settings: on, now: mon('11:00') })).toEqual({ kind: 'replies', texts: [], away: false })
  })
})

describe('cleanAutoReplies', () => {
  it('falls back for bad input', () => {
    const c = cleanAutoReplies({ timezone: 'Mars/Base', hours: [1, 2], away_text: '   ' })
    expect(c.timezone).toBe(DEFAULT_AUTO_REPLIES.timezone)
    expect(c.hours).toEqual(DEFAULT_AUTO_REPLIES.hours)
    expect(c.away_text).toBe(DEFAULT_AUTO_REPLIES.away_text)
  })
})
