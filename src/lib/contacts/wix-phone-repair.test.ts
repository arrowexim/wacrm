import { describe, expect, it } from 'vitest'
import { dialCodeForCountry, toInternationalDigits } from './country-dial-codes'
import { repairTarget } from './wix-phone-repair'
import { wixPhoneDigits } from './wix-contacts-import'
import { mapWixContact } from '@/lib/channels/wix'

describe('country dial codes', () => {
  it('maps ISO codes and common names', () => {
    expect(dialCodeForCountry('US')).toBe('1')
    expect(dialCodeForCountry('gb')).toBe('44')
    expect(dialCodeForCountry('United States')).toBe('1')
    expect(dialCodeForCountry('ZZ')).toBeNull()
    expect(dialCodeForCountry(null)).toBeNull()
  })

  it('builds international digits from a local number', () => {
    expect(toInternationalDigits('(713) 555-1234', '1')).toBe('17135551234')
    expect(toInternationalDigits('1-713-555-1234', '1')).toBe('17135551234')
    expect(toInternationalDigits('07911 123456', '44')).toBe('447911123456')
    expect(toInternationalDigits('+44 7911 123456', '1')).toBe('447911123456')
  })
})

describe('Wix phone country', () => {
  it('reads the phone or address country from Wix', () => {
    const row = mapWixContact({
      id: 'x',
      info: {
        phones: { items: [{ phone: '713 555 1234', primary: true }] },
        addresses: { items: [{ address: { country: 'US' } }] },
      },
    })
    expect(row).toMatchObject({ phone: '713 555 1234', phoneRaw: '713 555 1234', country: 'US' })
    expect(wixPhoneDigits(row, '91')).toBe('17135551234')
  })

  it('falls back to the default code only when Wix has no country', () => {
    expect(wixPhoneDigits({ id: 'y', name: null, email: null, phone: '98841 11108', company: null }, '91')).toBe('919884111108')
  })
})

describe('repairTarget', () => {
  const base = { id: '1', name: 'Donna Parks', email: 'd@x.com', company: null }

  it('finds the +91 number the old import saved and the right one', () => {
    expect(repairTarget({ ...base, phone: '7135551234', phoneRaw: '7135551234', country: 'US' }, '91', null)).toEqual({
      wrong: '917135551234',
      correct: '17135551234',
    })
  })

  it('reports no country when Wix has none and no fallback is given', () => {
    expect(repairTarget({ ...base, phone: '7135551234', phoneRaw: '7135551234' }, '91', null)).toEqual({
      wrong: '917135551234',
      correct: null,
    })
    expect(repairTarget({ ...base, phone: '7135551234', phoneRaw: '7135551234' }, '91', '1')?.correct).toBe('17135551234')
  })

  it('uses the +1 fallback only for North American-looking numbers', () => {
    expect(repairTarget({ ...base, phone: '1919336901', phoneRaw: '1919336901' }, '91', '1')?.correct ?? null).toBeNull()
    expect(repairTarget({ ...base, phone: '31616676375', phoneRaw: '31616676375' }, '91', '1')).toBeNull()
  })

  it('leaves real Indian numbers and full international numbers alone', () => {
    expect(repairTarget({ ...base, phone: '9884111108', phoneRaw: '9884111108', country: 'IN' }, '91', null)).toBeNull()
    expect(repairTarget({ ...base, phone: '+17135551234' }, '91', null)).toBeNull()
  })
})
