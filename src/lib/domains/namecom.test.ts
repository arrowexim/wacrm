import { describe, expect, it } from 'vitest'
import { cleanContact, namecomBase, namecomUser, retailPrice } from './namecom'

describe('Name.com helpers', () => {
  it('prices with markup and a minimum margin, ending .99', () => {
    expect(retailPrice(10.99, 30, 3)).toBe(14.99)
    expect(retailPrice(2, 30, 3)).toBe(4.99)
  })
  it('uses the sandbox user and host in test mode', () => {
    expect(namecomBase('test')).toBe('https://api.dev.name.com')
    expect(namecomUser({ username: 'a@b.com', token: 'x', mode: 'test' })).toBe('a@b.com-test')
    expect(namecomUser({ username: 'a@b.com', token: 'x', mode: 'live' })).toBe('a@b.com')
  })
  it('checks the registrant contact', () => {
    const good = { firstName: 'Paneer', lastName: 'Selvam', address1: '1 Road', city: 'Chennai', state: 'TN', zip: '600117', country: 'in', email: 'a@b.com', phone: '+91 98765 43210' }
    const r = cleanContact(good)
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.contact.phone).toBe('+919876543210')
    expect(cleanContact({ ...good, phone: '98765' }).ok).toBe(false)
    expect(cleanContact({ ...good, email: 'x' }).ok).toBe(false)
  })
})
