import { createVerify } from 'node:crypto'

/**
 * Verifies an Amazon SNS message signature (SignatureVersion 1 = SHA1,
 * 2 = SHA256) against the signing certificate, which must come from an
 * sns.<region>.amazonaws.com host over https.
 * https://docs.aws.amazon.com/sns/latest/dg/sns-verify-signature-of-message.html
 */

export interface SnsMessage {
  Type: string
  MessageId: string
  TopicArn: string
  Subject?: string
  Message: string
  Timestamp: string
  SignatureVersion: string
  Signature: string
  SigningCertURL: string
  SubscribeURL?: string
  Token?: string
}

const certCache = new Map<string, string>()

export function isAwsCertUrl(u: string): boolean {
  try {
    const url = new URL(u)
    return url.protocol === 'https:' && /^sns\.[a-z0-9-]+\.amazonaws\.com(\.cn)?$/.test(url.hostname) && url.pathname.endsWith('.pem')
  } catch {
    return false
  }
}

export function stringToSign(m: SnsMessage): string {
  const keys =
    m.Type === 'Notification'
      ? ['Message', 'MessageId', ...(m.Subject !== undefined ? ['Subject'] : []), 'Timestamp', 'TopicArn', 'Type']
      : ['Message', 'MessageId', 'SubscribeURL', 'Timestamp', 'Token', 'TopicArn', 'Type']
  return keys.map((k) => `${k}\n${(m as unknown as Record<string, string>)[k]}\n`).join('')
}

export async function verifySns(m: SnsMessage, fetchImpl: typeof fetch = fetch): Promise<boolean> {
  if (!m?.Signature || !m.SigningCertURL || !isAwsCertUrl(m.SigningCertURL)) return false
  let pem = certCache.get(m.SigningCertURL)
  if (!pem) {
    const r = await fetchImpl(m.SigningCertURL)
    if (!r.ok) return false
    pem = await r.text()
    certCache.set(m.SigningCertURL, pem)
  }
  const algo = m.SignatureVersion === '2' ? 'RSA-SHA256' : 'RSA-SHA1'
  try {
    return createVerify(algo).update(stringToSign(m), 'utf8').verify(pem, m.Signature, 'base64')
  } catch {
    return false
  }
}

export interface SesEvent {
  kind: 'bounce' | 'complaint' | 'delivery' | 'other'
  permanent: boolean
  messageId: string | null
  recipients: string[]
}

/** Reads an SES notification (identity notifications or configuration-set events). */
export function parseSesEvent(message: string): SesEvent {
  let o: Record<string, unknown>
  try {
    o = JSON.parse(message)
  } catch {
    return { kind: 'other', permanent: false, messageId: null, recipients: [] }
  }
  const type = String(o.eventType ?? o.notificationType ?? '').toLowerCase()
  const mail = (o.mail ?? {}) as { messageId?: string }
  const messageId = mail.messageId ?? null
  if (type === 'bounce') {
    const b = (o.bounce ?? {}) as { bounceType?: string; bouncedRecipients?: { emailAddress?: string }[] }
    return {
      kind: 'bounce',
      permanent: b.bounceType === 'Permanent',
      messageId,
      recipients: (b.bouncedRecipients ?? []).map((r) => (r.emailAddress ?? '').toLowerCase()).filter(Boolean),
    }
  }
  if (type === 'complaint') {
    const c = (o.complaint ?? {}) as { complainedRecipients?: { emailAddress?: string }[] }
    return {
      kind: 'complaint',
      permanent: true,
      messageId,
      recipients: (c.complainedRecipients ?? []).map((r) => (r.emailAddress ?? '').toLowerCase()).filter(Boolean),
    }
  }
  if (type === 'delivery') return { kind: 'delivery', permanent: false, messageId, recipients: [] }
  return { kind: 'other', permanent: false, messageId, recipients: [] }
}
