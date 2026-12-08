import {
  SESv2Client,
  SendEmailCommand,
  GetAccountCommand,
  GetEmailIdentityCommand,
  type MessageHeader,
} from '@aws-sdk/client-sesv2'
import { decrypt } from '@/lib/whatsapp/encryption'

/** An account's SES settings with the secret decrypted (server only). */
export interface SesConfig {
  region: string
  accessKeyId: string
  secretAccessKey: string
  fromEmail: string
  fromName: string
  replyTo: string | null
  footerAddress: string
  configurationSet: string | null
  maxPerSecond: number
}

export interface SenderRow {
  region: string
  access_key_id: string
  secret_key: string
  from_email: string
  from_name: string
  reply_to: string | null
  footer_address: string
  configuration_set: string | null
  max_per_second: number
  is_active: boolean
}

export function toSesConfig(row: SenderRow): SesConfig {
  return {
    region: row.region,
    accessKeyId: row.access_key_id,
    secretAccessKey: decrypt(row.secret_key),
    fromEmail: row.from_email,
    fromName: row.from_name,
    replyTo: row.reply_to,
    footerAddress: row.footer_address,
    configurationSet: row.configuration_set,
    maxPerSecond: row.max_per_second,
  }
}

const clients = new Map<string, SESv2Client>()
function client(c: Pick<SesConfig, 'region' | 'accessKeyId' | 'secretAccessKey'>): SESv2Client {
  const key = `${c.region}:${c.accessKeyId}:${c.secretAccessKey.slice(-6)}`
  let cl = clients.get(key)
  if (!cl) {
    cl = new SESv2Client({
      region: c.region,
      credentials: { accessKeyId: c.accessKeyId, secretAccessKey: c.secretAccessKey },
      maxAttempts: 3,
    })
    clients.set(key, cl)
  }
  return cl
}

/** "Arrow Exim <offers@news.arrowexim.com>", quoting the name when needed. */
export function formatFrom(name: string, email: string): string {
  const n = name.trim().replace(/[\r\n"]/g, '')
  return n ? `"${n}" <${email}>` : email
}

export interface SesAccountInfo {
  productionAccess: boolean
  sendingEnabled: boolean
  max24HourSend: number
  maxSendRate: number
  sentLast24Hours: number
  identityVerified: boolean | null
  identityDkim: string | null
}

/** Checks the keys work and reports SES limits + whether the from domain is verified. */
export async function sesAccountInfo(c: SesConfig | (Pick<SesConfig, 'region' | 'accessKeyId' | 'secretAccessKey'> & { fromEmail?: string })): Promise<SesAccountInfo> {
  const cl = client(c)
  const acct = await cl.send(new GetAccountCommand({}))
  let identityVerified: boolean | null = null
  let identityDkim: string | null = null
  const from = 'fromEmail' in c ? c.fromEmail : undefined
  if (from) {
    const domain = from.split('@')[1]
    for (const id of [from, domain]) {
      try {
        const r = await cl.send(new GetEmailIdentityCommand({ EmailIdentity: id }))
        identityVerified = !!r.VerifiedForSendingStatus
        identityDkim = r.DkimAttributes?.Status ?? null
        if (identityVerified) break
      } catch {
        // identity not found under this name — try the next
      }
    }
  }
  return {
    productionAccess: !!acct.ProductionAccessEnabled,
    sendingEnabled: acct.SendingEnabled !== false,
    max24HourSend: acct.SendQuota?.Max24HourSend ?? 0,
    maxSendRate: acct.SendQuota?.MaxSendRate ?? 1,
    sentLast24Hours: acct.SendQuota?.SentLast24Hours ?? 0,
    identityVerified,
    identityDkim,
  }
}

export interface OutgoingEmail {
  to: string
  subject: string
  html: string
  text: string
  /** One-click unsubscribe URL (RFC 8058) — required by Gmail/Yahoo for bulk mail. */
  unsubscribeUrl?: string
  tags?: Record<string, string>
}

export class SesSendError extends Error {
  constructor(
    message: string,
    /** true when retrying later may work (throttling, network). */
    public readonly retryable: boolean,
    /** true when the whole run should stop (bad keys, account paused, quota). */
    public readonly fatal: boolean,
  ) {
    super(message)
  }
}

export async function sesSend(c: SesConfig, m: OutgoingEmail): Promise<string> {
  const headers: MessageHeader[] = []
  if (m.unsubscribeUrl) {
    headers.push({ Name: 'List-Unsubscribe', Value: `<${m.unsubscribeUrl}>` })
    headers.push({ Name: 'List-Unsubscribe-Post', Value: 'List-Unsubscribe=One-Click' })
  }
  try {
    const r = await client(c).send(
      new SendEmailCommand({
        FromEmailAddress: formatFrom(c.fromName, c.fromEmail),
        Destination: { ToAddresses: [m.to] },
        ReplyToAddresses: c.replyTo ? [c.replyTo] : undefined,
        ConfigurationSetName: c.configurationSet || undefined,
        EmailTags: m.tags
          ? Object.entries(m.tags).map(([Name, Value]) => ({ Name, Value: Value.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 256) }))
          : undefined,
        Content: {
          Simple: {
            Subject: { Data: m.subject, Charset: 'UTF-8' },
            Body: { Html: { Data: m.html, Charset: 'UTF-8' }, Text: { Data: m.text, Charset: 'UTF-8' } },
            Headers: headers.length ? headers : undefined,
          },
        },
      }),
    )
    return r.MessageId ?? ''
  } catch (err) {
    const name = (err as { name?: string }).name ?? ''
    const msg = (err as Error).message ?? 'SES error'
    if (/Throttling|TooManyRequests|ServiceUnavailable|InternalFailure|TimeoutError|NetworkingError/i.test(name)) {
      throw new SesSendError(msg, true, false)
    }
    if (/AccountSuspended|SendingPaused|InvalidClientTokenId|SignatureDoesNotMatch|UnrecognizedClient|AccessDenied|LimitExceeded|NotAuthorized|MailFromDomainNotVerified/i.test(name + msg)) {
      throw new SesSendError(msg, false, true)
    }
    // Bad recipient, message rejected, etc. — this one address only.
    throw new SesSendError(msg, false, false)
  }
}
