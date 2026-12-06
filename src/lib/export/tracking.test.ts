import { describe, expect, it } from 'vitest'
import { cleanTrackingNumber, isCarrier, shippedMessage, trackingUrl } from './tracking'

describe('tracking', () => {
  it('builds each carrier link', () => {
    expect(trackingUrl('dhl', '1234567890')).toContain('tracking-id=1234567890')
    expect(trackingUrl('fedex', '7777 8888 9999')).toBe('https://www.fedex.com/fedextrack/?trknbr=777788889999')
    expect(trackingUrl('ups', '1Z999AA10123456784')).toContain('tracknum=1Z999AA10123456784')
    expect(trackingUrl('usps', '9400100000000000000000')).toContain('tLabels=9400100000000000000000')
    expect(trackingUrl('aramex', '123')).toContain('ShipmentNumber=123')
    expect(trackingUrl('tnt', '123')).toContain('cons=123')
  })
  it('has no link for other couriers or bad input', () => {
    expect(trackingUrl('other', '123')).toBeNull()
    expect(trackingUrl('nope', '123')).toBeNull()
    expect(trackingUrl('dhl', '')).toBeNull()
    expect(isCarrier('ups')).toBe(true)
  })
  it('strips unsafe characters', () => {
    expect(cleanTrackingNumber('AB 12/34<script>')).toBe('AB1234script')
  })
  it('writes the buyer message', () => {
    const m = shippedMessage('dhl', '123')
    expect(m).toContain('DHL Express')
    expect(m).toContain('Tracking number: 123')
    expect(m).toContain('customs')
  })
})
