import { afterEach, describe, expect, it, vi } from 'vitest'
import { ensureOnHosting, hostingConfig } from './hostinger'

const c = { token: 't', account: 'u185563347', website: 'crm.arrowexim.com' }
const seq = (...r: [number, unknown][]) => {
  const f = vi.fn()
  for (const [s, b] of r) f.mockImplementationOnce(async () => new Response(JSON.stringify(b), { status: s }))
  return f
}
afterEach(() => vi.unstubAllGlobals())

describe('Hostinger domains', () => {
  it('needs all three settings', () => {
    expect(hostingConfig({})).toBeNull()
    expect(hostingConfig({ HOSTINGER_API_TOKEN: 't', HOSTINGER_ACCOUNT: 'u1234567', HOSTINGER_WEBSITE: 'crm.arrowexim.com' })).toEqual({ token: 't', account: 'u1234567', website: 'crm.arrowexim.com' })
  })
  it('parks a new domain and starts its certificate', async () => {
    const f = seq([200, []], [200, {}], [404, {}], [200, {}])
    vi.stubGlobal('fetch', f)
    expect(await ensureOnHosting(c, 'thehumanhairstore.com')).toEqual({ ok: true, state: 'requested' })
    expect(f.mock.calls[1][0]).toBe('https://developers.hostinger.com/api/hosting/v1/accounts/u185563347/websites/crm.arrowexim.com/parked-domains')
    expect(JSON.parse(f.mock.calls[1][1].body)).toEqual({ parked_domain: 'thehumanhairstore.com' })
    expect(f.mock.calls[3][0]).toContain('/websites/thehumanhairstore.com/ssl/setup')
  })
  it('does nothing more once the certificate is active', async () => {
    const f = seq([200, [{ domain: 'thehumanhairstore.com' }]], [200, { status: 'active' }])
    vi.stubGlobal('fetch', f)
    expect(await ensureOnHosting(c, 'thehumanhairstore.com')).toEqual({ ok: true, state: 'active' })
    expect(f).toHaveBeenCalledTimes(2)
  })
  it('says when the token is wrong', async () => {
    vi.stubGlobal('fetch', seq([401, { message: 'Unauthenticated' }]))
    expect(await ensureOnHosting(c, 'x.com')).toEqual({ ok: false, error: 'Hostinger did not accept the API token.' })
  })
})
