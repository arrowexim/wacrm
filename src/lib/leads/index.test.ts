import { describe, expect, it } from 'vitest'
import { countryFromPhone, parsePastedLeads, scoreLeadText } from './index'

describe('scoreLeadText', () => {
  it('hot for wholesale intent or real quantities', () => {
    expect(scoreLeadText('Need wholesale price list for my salon')).toBe('hot')
    expect(scoreLeadText('I want 50 pcs of 22 inch')).toBe('hot')
    expect(scoreLeadText('MOQ?')).toBe('hot')
  })
  it('warm for price / sample questions', () => {
    expect(scoreLeadText('How much is shipping to UK?')).toBe('warm')
    expect(scoreLeadText('can I get a sample')).toBe('warm')
  })
  it('cold for greetings', () => {
    expect(scoreLeadText('Hi')).toBe('cold')
    expect(scoreLeadText('')).toBe('cold')
  })
  it('small quantities are not hot by themselves', () => {
    expect(scoreLeadText('need 2 pcs')).toBe('cold')
  })
})

describe('countryFromPhone', () => {
  it('matches the longest prefix', () => {
    expect(countryFromPhone('+971501234567')).toBe('UAE')
    expect(countryFromPhone('447911123456')).toBe('United Kingdom')
    expect(countryFromPhone('233241234567')).toBe('Ghana')
    expect(countryFromPhone('18761234567')).toBe('Jamaica')
    expect(countryFromPhone('123')).toBeNull()
  })
})

describe('parsePastedLeads', () => {
  it('reads a header row from a marketplace export', () => {
    const rows = parsePastedLeads(
      'Sender Name\tMobile\tEmail\tCompany\tCountry\tRequirement\n' +
        'Jane Doe\t+44 7911 123456\tjane@x.com\tHair Co\tUK\t100 bundles wavy\n',
    )
    expect(rows).toEqual([
      { name: 'Jane Doe', phone: '+447911123456', email: 'jane@x.com', company: 'Hair Co', country: 'UK', interest: '100 bundles wavy' },
    ])
  })
  it('reads loose lines', () => {
    const rows = parsePastedLeads('Kofi Mensah +233 24 123 4567 kofi@mail.com\nonly-a-name')
    expect(rows[0]).toMatchObject({ name: 'Kofi Mensah', phone: '+233241234567', email: 'kofi@mail.com', country: 'Ghana' })
    expect(rows[1]).toMatchObject({ name: 'only-a-name', phone: null })
  })
})
