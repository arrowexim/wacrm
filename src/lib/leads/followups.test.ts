import { describe, expect, it } from 'vitest'
import { decideQuoteFollowup, type FollowupSettings, type QuoteForFollowup } from './followups'

const H = 3600 * 1000
const NOW = Date.parse('2026-12-10T12:00:00Z')
const s: FollowupSettings = {
  account_id: 'a',
  followup_enabled: true,
  followup_first_hours: 20,
  followup_second_hours: 72,
  followup_template: null,
  followup_template_lang: 'en',
}
const quote = (over: Partial<QuoteForFollowup> = {}): QuoteForFollowup => ({
  id: 'q',
  total_usd: 245.03,
  payment_url: 'https://pay.example/x',
  sent_at: new Date(NOW - 21 * H).toISOString(),
  created_at: new Date(NOW - 21 * H).toISOString(),
  followups_sent: 0,
  contact_id: 'c',
  conversation_id: 'v',
  user_id: 'u',
  contact: { name: 'Amara Okafor' },
  // buyer's last message was just before the quote went out
  conversation: { last_inbound_at: new Date(NOW - 21.2 * H).toISOString() },
  ...over,
})

describe('decideQuoteFollowup', () => {
  it('sends a text reminder while the 24h window is open', () => {
    const a = decideQuoteFollowup(quote(), s, NOW)
    expect(a.kind).toBe('text')
    if (a.kind === 'text') {
      expect(a.step).toBe(1)
      expect(a.text).toContain('Hi Amara')
      expect(a.text).toContain('$245.03')
      expect(a.text).toContain('https://pay.example/x')
    }
  })
  it('waits until the first reminder is due', () => {
    expect(decideQuoteFollowup(quote({ sent_at: new Date(NOW - 5 * H).toISOString() }), s, NOW)).toEqual({ kind: 'skip', reason: 'not due' })
  })
  it('stops when the buyer replied after the quote', () => {
    const a = decideQuoteFollowup(quote({ conversation: { last_inbound_at: new Date(NOW - 2 * H).toISOString() } }), s, NOW)
    expect(a).toEqual({ kind: 'skip', reason: 'buyer replied' })
  })
  it('second reminder needs a template once the window closed, else a task', () => {
    const old = quote({
      followups_sent: 1,
      sent_at: new Date(NOW - 80 * H).toISOString(),
      conversation: { last_inbound_at: new Date(NOW - 81 * H).toISOString() },
    })
    expect(decideQuoteFollowup(old, s, NOW).kind).toBe('task')
    expect(decideQuoteFollowup(old, { ...s, followup_template: 'quote_follow_up' }, NOW)).toEqual({ kind: 'template', step: 2 })
  })
  it('never more than two, never without a chat, never very old', () => {
    expect(decideQuoteFollowup(quote({ followups_sent: 2 }), s, NOW).kind).toBe('skip')
    expect(decideQuoteFollowup(quote({ conversation_id: null }), s, NOW).kind).toBe('skip')
    expect(decideQuoteFollowup(quote({ followups_sent: 1, sent_at: new Date(NOW - 20 * 24 * H).toISOString() }), s, NOW).kind).toBe('skip')
  })
})
