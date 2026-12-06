import { describe, expect, it } from 'vitest'
import { cleanWhatsApp, isShareToken, mergeBotPhotos, newShareToken, portalOrders } from '.'
import { PRODUCT_PHOTOS } from '@/lib/sales/product-photos'

describe('share tokens', () => {
  it('makes long url-safe tokens', () => {
    const t = newShareToken()
    expect(isShareToken(t)).toBe(true)
    expect(t).not.toBe(newShareToken())
    expect(isShareToken('short')).toBe(false)
    expect(isShareToken('../../etc/passwd/xxxxxxxx')).toBe(false)
  })
})

describe('mergeBotPhotos', () => {
  it('replaces only known keys with https images and keeps defaults otherwise', () => {
    const m = mergeBotPhotos([
      { key: 'straight', image_url: 'https://cdn.example.com/s.jpg', caption: null, page_url: null },
      { key: 'unknown', image_url: 'https://cdn.example.com/u.jpg', caption: 'x', page_url: null },
      { key: 'wavy', image_url: 'http://insecure/w.jpg', caption: 'x', page_url: null },
    ])
    expect(m.straight.image).toBe('https://cdn.example.com/s.jpg')
    expect(m.straight.caption).toBe(PRODUCT_PHOTOS.straight.caption)
    expect(m.unknown).toBeUndefined()
    expect(m.wavy).toEqual(PRODUCT_PHOTOS.wavy)
  })
})

describe('cleanWhatsApp', () => {
  it('keeps digits only', () => {
    expect(cleanWhatsApp('+91 97000 12345')).toBe('919700012345')
    expect(cleanWhatsApp('12')).toBeNull()
  })
})

describe('portalOrders', () => {
  const base = { items: [{ product: 'wavy_1b', length: 18, qty: 2 }], total_usd: '170', payment_url: 'https://pay.example/x', carrier: null, tracking_number: null, shipped_at: null, delivered_at: null, created_at: '2026-11-01T00:00:00Z', paid_at: null }
  it('works out the stage and only offers payment while unpaid', () => {
    const out = portalOrders([
      { ...base, id: 'a', status: 'sent' },
      { ...base, id: 'b', status: 'paid', paid_at: '2026-11-02T00:00:00Z' },
      { ...base, id: 'c', status: 'paid', carrier: 'dhl', tracking_number: '123' },
      { ...base, id: 'd', status: 'draft' },
    ])
    expect(out.map((o) => o.stage)).toEqual(['awaiting_payment', 'paid', 'shipped'])
    expect(out[0].pay_url).toBe('https://pay.example/x')
    expect(out[1].pay_url).toBeNull()
    expect(out[2].tracking_url).toContain('123')
    expect(out[0].items).toBe('2 x Raw Indian wavy bundle, natural 1B 18"')
  })
})
