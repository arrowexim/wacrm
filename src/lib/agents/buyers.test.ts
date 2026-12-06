import { describe, expect, it } from 'vitest'
import { fillOffer, inWhatsAppWindow, isOrderQuestion, orderStatusReply, pickOrder, reviewRequest } from './buyers'
import type { PortalOrder } from '@/lib/share'

const order = (over: Partial<PortalOrder> = {}): PortalOrder => ({
  id: 'q1',
  date: '2026-12-01',
  items: '2 x Wavy 18"',
  total_usd: 180,
  stage: 'shipped',
  pay_url: null,
  carrier: 'DHL Express',
  tracking_number: '123',
  tracking_url: 'https://www.dhl.com/x?tracking-id=123',
  ...over,
})

describe('buyer agents', () => {
  it('spots order-status questions', () => {
    for (const t of ['Where is my order?', 'any tracking number pls', 'Has it shipped yet', 'I have not received my package', 'order status?', 'whats the AWB'])
      expect(isOrderQuestion(t)).toBe(true)
    for (const t of ['price for 20 inch wavy?', 'Do you have 613 blonde', 'hello', null]) expect(isOrderQuestion(t)).toBe(false)
  })

  it('writes a status reply for each stage', () => {
    expect(orderStatusReply('Ana Lee', order())).toBe(
      'Hi Ana, your order (2 x Wavy 18") has shipped with DHL Express. Tracking number: 123. Track it here: https://www.dhl.com/x?tracking-id=123',
    )
    expect(orderStatusReply(null, order({ stage: 'awaiting_payment', pay_url: 'https://pay.example/x' }))).toContain('You can pay here: https://pay.example/x')
    expect(orderStatusReply('Bo', order({ stage: 'paid' }))).toContain('being prepared')
  })

  it('picks the newest live order', () => {
    expect(pickOrder([order({ id: 'a', stage: 'cancelled' }), order({ id: 'b' })])?.id).toBe('b')
    expect(pickOrder([order({ stage: 'cancelled' })])).toBeNull()
  })

  it('fills offers and review requests', () => {
    expect(fillOffer('Hi {name}, 10% off this week!', 'Ana Lee')).toBe('Hi Ana, 10% off this week!')
    expect(fillOffer('Hi {name}, 10% off this week!', null)).toBe('Hi, 10% off this week!')
    expect(reviewRequest('Ana', 'https://g.page/r/x')).toContain('https://g.page/r/x')
  })

  it('knows the WhatsApp 24-hour window', () => {
    const now = Date.parse('2026-12-06T12:00:00Z')
    expect(inWhatsAppWindow('2026-12-06T01:00:00Z', now)).toBe(true)
    expect(inWhatsAppWindow('2026-12-05T11:00:00Z', now)).toBe(false)
    expect(inWhatsAppWindow(null, now)).toBe(false)
  })
})
