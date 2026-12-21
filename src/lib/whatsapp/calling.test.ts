import { describe, expect, it } from 'vitest'
import { callLogText, callUpdate } from './calling'

describe('WhatsApp calls', () => {
  it('rings with the buyer offer, and logs how it ended', () => {
    expect(callUpdate({ id: 'c1', event: 'connect', timestamp: '1700000000', session: { sdp_type: 'offer', sdp: 'v=0' } }, true)).toMatchObject({ status: 'ringing', offer_sdp: 'v=0' })
    expect(callUpdate({ id: 'c1', event: 'terminate', status: 'COMPLETED', duration: 95 }, true)).toMatchObject({ status: 'completed', duration_seconds: 95, offer_sdp: null })
    expect(callUpdate({ id: 'c1', event: 'terminate', status: 'COMPLETED', duration: 0 }, true).status).toBe('missed')
    expect(callUpdate({ id: 'c1', event: 'terminate', status: ['REJECTED'] }, true).status).toBe('rejected')
  })
  it('an outbound call connects when the buyer answers', () => {
    expect(callUpdate({ id: 'c2', event: 'connect', session: { sdp_type: 'answer', sdp: 'v=0 answer' } }, false)).toMatchObject({ status: 'answered', answer_sdp: 'v=0 answer' })
  })
  it('writes a short line for the chat', () => {
    expect(callLogText('completed', true, 95)).toBe('📞 Call from buyer · 1:35')
    expect(callLogText('missed', true)).toBe('📞 Missed call from buyer')
  })
})
