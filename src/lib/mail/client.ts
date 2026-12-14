// Talk to a business's own mailbox: IMAP to read, SMTP to send.
import { lookup } from 'node:dns/promises'
import { isIP } from 'node:net'
import { ImapFlow } from 'imapflow'
import nodemailer from 'nodemailer'
import { HOST } from './presets'

export interface MailConn {
  address: string
  displayName?: string | null
  username: string
  password: string
  imap: { host: string; port: number; secure: boolean }
  smtp: { host: string; port: number; secure: boolean }
}

function privateIp(ip: string): boolean {
  if (isIP(ip) === 4) {
    const [a, b] = ip.split('.').map(Number)
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224
  }
  const v = ip.toLowerCase()
  return v === '::1' || v === '::' || v.startsWith('fc') || v.startsWith('fd') || v.startsWith('fe80') || v.startsWith('::ffff:')
}

/** Only public mail servers: never the app's own network. */
export async function publicHost(host: string): Promise<boolean> {
  if (!HOST.test(host)) return false
  try {
    const all = await lookup(host, { all: true })
    return all.length > 0 && all.every((a) => !privateIp(a.address))
  } catch {
    return false
  }
}

export function imapClient(c: MailConn): ImapFlow {
  return new ImapFlow({
    host: c.imap.host,
    port: c.imap.port,
    secure: c.imap.secure,
    auth: { user: c.username, pass: c.password },
    logger: false,
    socketTimeout: 60_000,
    greetingTimeout: 15_000,
    connectionTimeout: 15_000,
  })
}

export function smtpTransport(c: MailConn) {
  return nodemailer.createTransport({
    host: c.smtp.host,
    port: c.smtp.port,
    secure: c.smtp.secure,
    requireTLS: !c.smtp.secure,
    auth: { user: c.username, pass: c.password },
    connectionTimeout: 15_000,
    greetingTimeout: 15_000,
    socketTimeout: 60_000,
  })
}

function plain(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e)
  if (/auth|credential|login|password|invalid/i.test(m)) return 'The mail server did not accept the email and password. Many providers need an app password.'
  if (/timeout|ETIMEDOUT|ECONNREFUSED|ENOTFOUND|EHOSTUNREACH/i.test(m)) return 'Could not reach the mail server. Check the server name and port.'
  return m.slice(0, 200)
}

/** Sign in to IMAP and SMTP; returns a plain-words problem, or null when both work. */
export async function testMail(c: MailConn): Promise<string | null> {
  if (!(await publicHost(c.imap.host))) return 'The IMAP server name is not a public mail server.'
  if (!(await publicHost(c.smtp.host))) return 'The SMTP server name is not a public mail server.'
  const imap = imapClient(c)
  try {
    await imap.connect()
    await imap.logout()
  } catch (e) {
    return `Reading mail: ${plain(e)}`
  }
  try {
    await smtpTransport(c).verify()
  } catch (e) {
    return `Sending mail: ${plain(e)}`
  }
  return null
}

export { plain as plainMailError }
