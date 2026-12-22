import { describe, expect, it } from 'vitest'
import { checkRecord, cleanHost, isStoreRecord, PRESETS } from './dns'

describe('domain DNS records', () => {
  it('reads host names the way people type them', () => {
    expect(cleanHost('@', 'brand.com')).toBe('')
    expect(cleanHost('brand.com', 'brand.com')).toBe('')
    expect(cleanHost('www.brand.com', 'brand.com')).toBe('www')
    expect(cleanHost('_dmarc', 'brand.com')).toBe('_dmarc')
    expect(cleanHost('bad host', 'brand.com')).toBeNull()
  })
  it('checks each type', () => {
    expect(checkRecord({ type: 'A', host: '@', answer: '217.21.90.126' }, 'brand.com')).toMatchObject({ ok: true, record: { host: '', ttl: 3600 } })
    expect(checkRecord({ type: 'A', host: '@', answer: 'orchidbird.com' }, 'brand.com').ok).toBe(false)
    expect(checkRecord({ type: 'CNAME', host: '@', answer: 'orchidbird.com' }, 'brand.com').ok).toBe(false)
    expect(checkRecord({ type: 'CNAME', host: 'shop', answer: 'Orchidbird.com.' }, 'brand.com')).toMatchObject({ ok: true, record: { answer: 'orchidbird.com' } })
    expect(checkRecord({ type: 'MX', host: '', answer: 'smtp.google.com', priority: 1 }, 'brand.com')).toMatchObject({ ok: true, record: { priority: 1 } })
    expect(checkRecord({ type: 'TXT', host: '', answer: '"v=spf1 ~all"' }, 'brand.com')).toMatchObject({ ok: true, record: { answer: 'v=spf1 ~all' } })
    expect(checkRecord({ type: 'NS', host: '', answer: 'x.com' }, 'brand.com').ok).toBe(false)
    expect(checkRecord({ type: 'A', host: '', answer: '1.2.3.4', ttl: 60 }, 'brand.com').ok).toBe(false)
  })
  it('knows the records that open the store, and the presets check out', () => {
    expect(isStoreRecord({ type: 'ANAME', host: '', answer: 'orchidbird.com' }, 'orchidbird.com')).toBe(true)
    expect(isStoreRecord({ type: 'CNAME', host: 'mail', answer: 'orchidbird.com' }, 'orchidbird.com')).toBe(false)
    for (const p of Object.values(PRESETS)) for (const r of p.records('orchidbird.com')) expect(checkRecord(r, 'brand.com').ok).toBe(true)
  })
})
