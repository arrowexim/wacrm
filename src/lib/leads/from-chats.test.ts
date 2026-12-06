import { describe, expect, it } from 'vitest'
import { leadsFromChats } from './from-chats'

describe('leadsFromChats', () => {
  const now = new Date('2026-12-06T00:00:00Z')

  it('makes one scored lead per chat the buyer wrote in', () => {
    const rows = leadsFromChats(
      'acc',
      [
        { contactId: 'c1', name: ' Ana ', phone: '+12672066944', texts: ['hi', 'Need wholesale price for 20 kg wavy'], lastMessageAt: '2026-12-01T10:00:00Z' },
        { contactId: 'c2', name: null, phone: '+447000000000', texts: ['how much is 18 inch?'], lastMessageAt: null },
        { contactId: 'c3', name: 'Quiet', phone: '+919800000000', texts: ['  '], lastMessageAt: null },
        { contactId: 'c1', name: 'dup', phone: null, texts: ['x'], lastMessageAt: null },
      ],
      now,
    )
    expect(rows).toHaveLength(2)
    expect(rows[0]).toMatchObject({
      account_id: 'acc',
      contact_id: 'c1',
      name: 'Ana',
      country: 'USA / Canada',
      source: 'whatsapp',
      score: 'hot',
      interest: 'Need wholesale price for 20 kg wavy',
      last_activity_at: '2026-12-01T10:00:00Z',
    })
    expect(rows[1]).toMatchObject({ contact_id: 'c2', score: 'warm', country: 'United Kingdom', last_activity_at: now.toISOString() })
  })
})
