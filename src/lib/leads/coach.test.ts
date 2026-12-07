import { describe, expect, it } from 'vitest'
import { coachRank, localDayHour, type CoachLead } from './coach'

const now = new Date('2026-12-07T10:00:00Z')
const L = (o: Partial<CoachLead>): CoachLead => ({
  id: 'x', name: 'A', company: null, phone: null, status: 'contacted', score: 'warm', value: null,
  created_at: '2026-11-20T00:00:00Z', last_contacted_at: '2026-12-01T00:00:00Z', last_reply_at: null,
  next_followup_at: null, ai_next_step: null, ai_draft: null, ai_scored_at: null, ...o,
})

describe('coachRank', () => {
  it('puts a buyer who replied and is waiting first', () => {
    const r = coachRank(
      [
        L({ id: 'cold', score: 'cold' }),
        L({ id: 'hot', score: 'hot' }),
        L({ id: 'replied', last_reply_at: '2026-12-06T09:00:00Z' }),
      ],
      now,
    )
    expect(r[0].lead.id).toBe('replied')
    expect(r[0].reasons).toContain('Replied and is waiting for you')
    expect(r.map((p) => p.lead.id)).not.toContain('cold')
  })
  it('flags new unanswered leads and due follow-ups, skips closed ones', () => {
    const r = coachRank(
      [
        L({ id: 'new', status: 'new', last_contacted_at: null, created_at: '2026-12-07T08:00:00Z' }),
        L({ id: 'due', next_followup_at: '2026-12-06T00:00:00Z' }),
        L({ id: 'won', status: 'won', score: 'hot' }),
      ],
      now,
    )
    expect(r.map((p) => p.lead.id)).toEqual(['new', 'due'])
    expect(r[0].reasons).toContain('New today, nobody has answered yet')
  })
  it('limits the list', () => {
    expect(coachRank(Array.from({ length: 9 }, (_, i) => L({ id: String(i), score: 'hot' })), now, 5)).toHaveLength(5)
  })
})

describe('localDayHour', () => {
  it('reads the local day and hour', () => {
    expect(localDayHour(new Date('2026-12-07T20:00:00Z'), 'Asia/Kolkata')).toEqual({ day: '2026-12-08', hour: 1 })
  })
})
