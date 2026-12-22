import { describe, expect, it } from 'vitest'
import { POST } from './route'
import { safeReturnPath } from '@/lib/store/pay-return'

describe('pay-return', () => {
  it('only goes back to this site', () => {
    expect(safeReturnPath('/c/abc/checkout/return?o=1')).toBe('/c/abc/checkout/return?o=1')
    expect(safeReturnPath('/store/payments?test=payglocal')).toBe('/store/payments?test=payglocal')
    expect(safeReturnPath('//evil.com/c/x/checkout/return')).toBeNull()
    expect(safeReturnPath('https://evil.com')).toBeNull()
    expect(safeReturnPath('/login')).toBeNull()
  })
  it('turns the gateway form post into a redirect', async () => {
    const r = await POST(new Request('https://orchidbird.com/api/public/pay-return?to=%2Fc%2Fabc%2Fcheckout%2Freturn%3Fo%3D1', { method: 'POST' }))
    expect(r.status).toBe(303)
    expect(r.headers.get('location')).toBe('https://orchidbird.com/c/abc/checkout/return?o=1')
  })
})
