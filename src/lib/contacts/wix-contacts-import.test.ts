import { describe, expect, it } from 'vitest'
import { prepareWixContacts } from './wix-contacts-import'
import { mapWixContact } from '@/lib/channels/wix'

describe('Wix contacts import', () => {
  it('maps a Wix v4 contact', () => {
    expect(
      mapWixContact({
        id: 'a',
        primaryInfo: { email: 'X@Y.com' },
        info: { name: { first: 'Ama', last: 'Mensah' }, emails: { items: [{ email: 'X@Y.com', primary: true }] }, phones: { items: [{ phone: '20 123 4567', e164Phone: '+233201234567', primary: true }] } },
      }),
    ).toEqual({ id: 'a', name: 'Ama Mensah', email: 'x@y.com', phone: '+233201234567', company: null })
  })
  it('keeps email-only contacts, drops empty ones and in-page duplicates', () => {
    const r = prepareWixContacts(
      [
        { id: '1', name: null, email: 'a@b.com', phone: null, company: null },
        { id: '2', name: 'B', email: null, phone: '98841 11108', company: null },
        { id: '3', name: 'B again', email: null, phone: '+91 98841 11108', company: null },
        { id: '4', name: null, email: null, phone: null, company: null },
        { id: '5', name: null, email: 'a@b.com', phone: null, company: null },
      ],
      '91',
    )
    expect(r.rows).toEqual([
      { phone: '', email: 'a@b.com', name: null, company: null },
      { phone: '+919884111108', email: null, name: 'B', company: null },
    ])
    expect(r.skipped).toBe(3)
  })
})
