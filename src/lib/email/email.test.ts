import { beforeAll, describe, expect, it } from 'vitest'
import { generateKeyPairSync, createSign } from 'node:crypto'
import { firstName, htmlToText, mergeTags, renderEmail } from './render'
import { checkLinkSig, linkSig, makeToken, readToken } from './tokens'
import { cleanAudience } from './campaigns'
import { isAwsCertUrl, parseSesEvent, stringToSign, verifySns, type SnsMessage } from './sns'
import { formatFrom } from './ses'

beforeAll(() => {
  process.env.ENCRYPTION_KEY = 'a'.repeat(64)
  process.env.NEXT_PUBLIC_SITE_URL = 'https://crm.example.com'
})

const RID = '0b6f6d1e-2c3a-4b5c-8d9e-0f1a2b3c4d5e'

describe('merge tags', () => {
  it('fills first name, name, company with fallbacks and escapes HTML', () => {
    const f = { name: 'sarah JOHNSON', company: 'A<B> Hair', email: 's@x.com' }
    expect(mergeTags('Hi {{first_name}} from {{company}}', f, true)).toBe('Hi Sarah from A&lt;B&gt; Hair')
    expect(mergeTags('Hi {{first_name|there}}', { email: 's@x.com', name: 's@x.com' }, false)).toBe('Hi there')
    expect(mergeTags('{{unknown}} stays', f, false)).toBe('{{unknown}} stays')
  })
  it('first name ignores emails used as names', () => {
    expect(firstName('buyer@shop.com')).toBe('')
    expect(firstName('  ama  mensah')).toBe('Ama')
  })
})

describe('tokens', () => {
  it('round-trips and rejects tampering or the wrong purpose', () => {
    const t = makeToken('u', RID)
    expect(readToken('u', t)).toBe(RID)
    expect(readToken('o', t)).toBeNull()
    expect(readToken('u', t.slice(0, -1) + (t.endsWith('A') ? 'B' : 'A'))).toBeNull()
    expect(readToken('u', 'nonsense')).toBeNull()
  })
  it('signs click destinations', () => {
    const s = linkSig(RID, 'https://arrowexim.com')
    expect(checkLinkSig(RID, 'https://arrowexim.com', s)).toBe(true)
    expect(checkLinkSig(RID, 'https://evil.example', s)).toBe(false)
  })
})

describe('renderEmail', () => {
  const base = {
    subject: 'Hi {{first_name|there}}',
    preheader: 'New stock',
    html: '<p>Hello {{name}}</p><a href="https://arrowexim.com/shop?a=1&amp;b=2">Shop</a> <a href="mailto:x@y.com">Mail</a>',
    fromName: 'Arrow Exim',
    footerAddress: 'Chennai, India',
    recipientId: RID,
    fields: { name: 'Ama Mensah', company: null, email: 'ama@x.com' },
    trackOpens: true,
    trackClicks: true,
  }
  it('adds footer, unsubscribe, pixel and tracked links', () => {
    const r = renderEmail(base)
    expect(r.subject).toBe('Hi Ama')
    expect(r.html).toContain('Chennai, India')
    expect(r.html).toContain('/api/public/email/u?t=')
    expect(r.html).toContain('/api/public/email/o?t=')
    expect(r.html).toContain('/api/public/email/c?t=')
    expect(r.html).toContain(encodeURIComponent('https://arrowexim.com/shop?a=1&b=2'))
    expect(r.html).toContain('href="mailto:x@y.com"')
    expect(r.text).toContain('Hello Ama Mensah')
    expect(r.text).toContain('Unsubscribe: https://crm.example.com/api/public/email/u?t=')
    expect(r.unsubscribeUrl).toMatch(/^https:\/\/crm\.example\.com\/api\/public\/email\/u\?t=/)
  })
  it('skips tracking when turned off', () => {
    const r = renderEmail({ ...base, trackOpens: false, trackClicks: false })
    expect(r.html).not.toContain('/api/public/email/o?')
    expect(r.html).not.toContain('/api/public/email/c?')
    expect(r.html).toContain('href="https://arrowexim.com/shop?a=1&amp;b=2"')
  })
  it('makes readable plain text', () => {
    expect(htmlToText('<p>A &amp; B</p><ul><li>One</li></ul><a href="https://x.com">Go</a>')).toBe('A & B\n• One\nGo (https://x.com)')
  })
})

describe('cleanAudience', () => {
  it('keeps only known statuses and real tag ids', () => {
    expect(cleanAudience({ statuses: ['valid', 'invalid', 'hack'], tag_ids: ['x', RID, RID], include_unchecked: true })).toEqual({
      statuses: ['valid'],
      tag_ids: [RID],
      include_unchecked: true,
    })
    expect(cleanAudience(null).statuses).toEqual(['valid'])
  })
})

describe('formatFrom', () => {
  it('quotes the name and strips line breaks', () => {
    expect(formatFrom('Arrow "Exim"\n', 'a@b.com')).toBe('"Arrow Exim" <a@b.com>')
    expect(formatFrom('', 'a@b.com')).toBe('a@b.com')
  })
})

describe('SNS / SES events', () => {
  it('only trusts AWS certificate URLs', () => {
    expect(isAwsCertUrl('https://sns.us-east-1.amazonaws.com/SimpleNotificationService-abc.pem')).toBe(true)
    expect(isAwsCertUrl('https://sns.us-east-1.amazonaws.com.evil.com/x.pem')).toBe(false)
    expect(isAwsCertUrl('http://sns.us-east-1.amazonaws.com/x.pem')).toBe(false)
  })

  it('verifies a correctly signed message and rejects a changed one', async () => {
    const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
    const pem = publicKey.export({ type: 'spki', format: 'pem' }).toString()
    const m: SnsMessage = {
      Type: 'Notification',
      MessageId: 'm1',
      TopicArn: 'arn:aws:sns:us-east-1:1:t',
      Message: '{"notificationType":"Bounce"}',
      Timestamp: '2026-12-09T00:00:00.000Z',
      SignatureVersion: '2',
      Signature: '',
      SigningCertURL: 'https://sns.us-east-1.amazonaws.com/cert.pem',
    }
    m.Signature = createSign('RSA-SHA256').update(stringToSign(m)).sign(privateKey, 'base64')
    // verifySns needs a public cert; Node accepts a SPKI public key PEM too.
    const fakeFetch = (async () => new Response(pem)) as unknown as typeof fetch
    expect(await verifySns(m, fakeFetch)).toBe(true)
    expect(await verifySns({ ...m, Message: '{"x":1}' }, fakeFetch)).toBe(false)
  })

  it('reads bounces and complaints', () => {
    expect(
      parseSesEvent(JSON.stringify({ notificationType: 'Bounce', mail: { messageId: 'abc' }, bounce: { bounceType: 'Permanent', bouncedRecipients: [{ emailAddress: 'A@x.com' }] } })),
    ).toEqual({ kind: 'bounce', permanent: true, messageId: 'abc', recipients: ['a@x.com'] })
    expect(parseSesEvent(JSON.stringify({ eventType: 'Complaint', mail: { messageId: 'z' }, complaint: { complainedRecipients: [{ emailAddress: 'b@x.com' }] } })).kind).toBe('complaint')
    expect(parseSesEvent('not json').kind).toBe('other')
  })
})
