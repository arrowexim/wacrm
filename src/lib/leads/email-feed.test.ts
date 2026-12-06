import { describe, expect, it } from 'vitest'
import { explainMailError, htmlToText, parseExtraction, usableEmail, sourceForSender, toLead, type RawEnquiryEmail } from './email-feed'

const email: RawEnquiryEmail = {
  uid: 5,
  messageId: '<abc@alibaba.com>',
  from: 'notice@service.alibaba.com',
  subject: 'New inquiry: Raw Indian hair bundles',
  date: '2026-12-05T10:00:00.000Z',
  text: 'Buyer John from Ghana sent an inquiry about raw hair, 50 bundles.',
}

describe('enquiry emails', () => {
  it('knows which marketplace sent the email', () => {
    expect(sourceForSender('notice@service.alibaba.com')?.source).toBe('alibaba')
    expect(sourceForSender('buyleads@exportersindia.com')?.source).toBe('exportersindia')
    expect(sourceForSender('x@globalsources.com')?.label).toBe('Global Sources')
    expect(sourceForSender('fake@notalibaba.com')).toBeNull()
    expect(sourceForSender('me@gmail.com')).toBeNull()
  })

  it('reads the AI answer even with words around the JSON', () => {
    expect(parseExtraction('Here: {"is_enquiry": true, "name": "John"} done')).toEqual({ is_enquiry: true, name: 'John' })
    expect(parseExtraction('no json')).toBeNull()
  })

  it('builds a lead from the AI answer', () => {
    const lead = toLead(email, {
      is_enquiry: true,
      name: 'John Mensah',
      company: 'JM Hair',
      country: 'Ghana',
      phone: '+233 24 123 4567',
      email: 'john@x.com',
      product: 'Raw Indian hair bundles',
      quantity: '50 bundles',
      message: 'Please send price list',
    })
    expect(lead).toMatchObject({
      external_id: '<abc@alibaba.com>',
      name: 'John Mensah',
      phone: '+233241234567',
      country: 'Ghana',
      interest: 'Raw Indian hair bundles — Qty 50 bundles — Please send price list',
      received_at: '2026-12-05T10:00:00.000Z',
    })
  })

  it('adds +1 to a 10-digit US number', () => {
    expect(toLead(email, { is_enquiry: true, name: 'Milan', country: 'United States', phone: '2672066944' })?.phone).toBe('+12672066944')
  })

  it('skips emails the AI says are not enquiries', () => {
    expect(toLead(email, { is_enquiry: false })).toBeNull()
  })

  it('skips enquiries with no phone and no email, and anything without AI', () => {
    expect(toLead(email, { is_enquiry: true, name: 'Symone', country: 'United States' })).toBeNull()
    expect(toLead(email, { is_enquiry: true, name: 'A', email: 'a@x.com' })).toMatchObject({ email: 'a@x.com' })
    expect(toLead(email, null)).toBeNull()
  })

  it('explains mail login problems in plain words', () => {
    expect(explainMailError({ authenticationFailed: true, responseText: 'Application-specific password required' }).message).toMatch(/app password/)
    expect(explainMailError({ authenticationFailed: true }).message).toMatch(/did not accept/)
    expect(explainMailError({ code: 'ENOTFOUND' }).message).toMatch(/server name/)
    expect(explainMailError({ code: 'ETIMEDOUT' }).retryLater).toBe(true)
  })
})

describe('htmlToText', () => {
  it('drops styles and tags', () => {
    const t = htmlToText('<html><head><style>.a{color:red}</style></head><body><p>Dear Paneer,</p><div>New RFQ &amp; quote</div></body></html>')
    expect(t).not.toContain('color')
    expect(t.replace(/\s+/g, ' ').trim()).toBe('Dear Paneer, New RFQ & quote')
  })
})

describe('usableEmail', () => {
  it('drops masked addresses', () => {
    expect(usableEmail('xxx.xxxxx@gmail.com')).toBeNull()
    expect(usableEmail('xxxxxxxxxxxxxxxxxxxx@gmail.com')).toBeNull()
    expect(usableEmail('Ravi.Kumar@x.com')).toBe('ravi.kumar@x.com')
    expect(usableEmail('maxx@x.com')).toBe('maxx@x.com')
    expect(usableEmail('nope')).toBeNull()
  })
})
