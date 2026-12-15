import { describe, expect, it } from 'vitest'
import { afterContactPatch, leadContext, mailtoHref, nextFollowup, parseLeadAi } from './workflow'

const now = new Date('2026-12-07T10:00:00Z')

describe('nextFollowup', () => {
  it('follows up after 2, 5 and 10 days, then stops', () => {
    expect(nextFollowup(0, now)?.toISOString()).toBe('2026-12-09T10:00:00.000Z')
    expect(nextFollowup(1, now)?.toISOString()).toBe('2026-12-12T10:00:00.000Z')
    expect(nextFollowup(2, now)?.toISOString()).toBe('2026-12-17T10:00:00.000Z')
    expect(nextFollowup(3, now)).toBeNull()
  })
})

describe('afterContactPatch', () => {
  it('moves a new lead to contacted and schedules the first follow-up', () => {
    const p = afterContactPatch({ status: 'new', followup_step: 0 }, now)
    expect(p.status).toBe('contacted')
    expect(p.followup_step).toBe(1)
    expect(p.next_followup_at).toBe('2026-12-09T10:00:00.000Z')
    expect(p.last_contacted_at).toBe(now.toISOString())
  })
  it('stops after the last follow-up and keeps the stage', () => {
    const p = afterContactPatch({ status: 'quoted', followup_step: 3 }, now)
    expect(p.next_followup_at).toBeNull()
    expect(p.status).toBeUndefined()
  })
  it('never schedules for won or lost leads', () => {
    expect(afterContactPatch({ status: 'won', followup_step: 0 }, now).next_followup_at).toBeNull()
  })
})

describe('parseLeadAi', () => {
  it('reads JSON wrapped in text', () => {
    const r = parseLeadAi('Here: {"score":"hot","reasons":["asked MOQ"],"next_step":"Send price","reply":"Hi!"} done')
    expect(r).toEqual({ score: 'hot', reasons: ['asked MOQ'], next_step: 'Send price', reply: 'Hi!' })
  })
  it('rejects bad scores and missing fields', () => {
    expect(parseLeadAi('{"score":"great","next_step":"x","reply":"y"}')).toBeNull()
    expect(parseLeadAi('{"score":"hot"}')).toBeNull()
    expect(parseLeadAi('no json')).toBeNull()
  })
})

describe('leadContext', () => {
  it('includes the request, chat and timeline but not old AI notes', () => {
    const text = leadContext(
      { name: 'Ama', company: null, country: 'Ghana', source: 'whatsapp', status: 'contacted', interest: '20 bundles wavy', notes: null, value: null, currency: null, created_at: '2026-12-01T00:00:00Z', last_contacted_at: '2026-12-05T00:00:00Z', last_reply_at: null, followup_step: 1 },
      [
        { kind: 'ai', body: 'old read', created_at: '2026-12-02T00:00:00Z' },
        { kind: 'note', body: 'Called, no answer', created_at: '2026-12-05T00:00:00Z' },
      ],
      [{ from: 'buyer', text: 'price for 20 bundles?', at: '2026-12-01T09:00:00Z' }],
      now,
    )
    expect(text).toContain('20 bundles wavy')
    expect(text).toContain('Buyer (2026-12-01): price for 20 bundles?')
    expect(text).toContain('note: Called, no answer')
    expect(text).not.toContain('old read')
    expect(text).toContain('Last contacted 2 days ago')
  })
})

describe('mailtoHref', () => {
  it('encodes subject and body', () => {
    expect(mailtoHref('a@b.com', 'Hi there', 'Line 1\nLine 2')).toBe('mailto:a@b.com?subject=Hi%20there&body=Line%201%0ALine%202')
  })
})

import { parseLeadAi as parseLeadAi2 } from './workflow'
describe('parseLeadAi, loose answers', () => {
  it('reads fenced JSON with raw line breaks and capital score', () => {
    const r = parseLeadAi2('Here you go:\n```json\n{"score": "Hot", "reasons": ["asked price"], "next_step": "Send prices", "reply": "Hi Ana,\nhere are the prices.\nShall I send the order?"}\n```')
    expect(r).toMatchObject({ score: 'hot', next_step: 'Send prices' })
    expect(r?.reply).toContain('\n')
  })
  it('reads a cut-off answer and other key names', () => {
    expect(parseLeadAi2('{"score":"warm","reasons":"vague","nextStep":"Ask lengths","message":"Hi, which lengths do you need')).toMatchObject({ score: 'warm', reasons: ['vague'], reply: 'Hi, which lengths do you need' })
    expect(parseLeadAi2('no json')).toBeNull()
  })
})
