import { describe, expect, it } from 'vitest'
import { parseLeadFields, replyLink } from './social'

describe('parseLeadFields', () => {
  it('reads the standard Lead Ads questions and keeps the rest as notes', () => {
    const f = parseLeadFields([
      { name: 'full_name', values: ['Ama Mensah'] },
      { name: 'email', values: ['AMA@Example.com'] },
      { name: 'phone_number', values: ['+233 20 123 4567'] },
      { name: 'city', values: ['Accra'] },
      { name: 'what_do_you_need?', values: ['Curly bundles'] },
    ])
    expect(f.name).toBe('Ama Mensah')
    expect(f.email).toBe('ama@example.com')
    expect(f.phone).toMatch(/^\+233/)
    expect(f.extra).toEqual(['City: Accra', 'what do you need?: Curly bundles'])
  })
  it('builds the name from first and last name', () => {
    expect(parseLeadFields([{ name: 'first_name', values: ['Jo'] }, { name: 'last_name', values: ['Lee'] }]).name).toBe('Jo Lee')
    expect(parseLeadFields([]).name).toBe('Lead Ads buyer')
  })
})

describe('replyLink', () => {
  it('points at the Business Suite inbox for the Page', () => {
    expect(replyLink('123')).toBe('https://business.facebook.com/latest/inbox/all?asset_id=123')
  })
})
