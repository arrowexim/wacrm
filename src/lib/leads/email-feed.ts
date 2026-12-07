// ============================================================
// Enquiry emails → Leads.
//
// For marketplaces with no API for this seller (Alibaba, Global Sources,
// ExportersIndia, IndiaMART, TradeIndia as a backup), Sellora reads the
// owner's mailbox over IMAP with an app password. Only emails from
// those sites are opened; nothing is sent, moved or marked read.
// The account's AI (Settings → AI) reads each email and pulls out the
// buyer. Only enquiries with a phone number or email become leads.
// ============================================================

import type { supabaseAdmin } from '@/lib/automations/admin-client'
import { loadAiConfig } from '@/lib/ai/config'
import { generateReply } from '@/lib/ai/generate'
import { alertOwner, markBroken } from '@/lib/sales/owner-alert'
import { encrypt } from '@/lib/whatsapp/encryption'
import { countryFromPhone, scoreLeadText, type LeadSource } from './index'
import { normalizePhone, readFeedCredentials, type FeedLead } from './feeds'

type Db = ReturnType<typeof supabaseAdmin>

/** Sender domain → lead source. */
export const ENQUIRY_SENDERS: { domain: string; source: LeadSource; label: string }[] = [
  { domain: 'alibaba.com', source: 'alibaba', label: 'Alibaba' },
  { domain: 'globalsources.com', source: 'globalsources', label: 'Global Sources' },
  { domain: 'exportersindia.com', source: 'exportersindia', label: 'ExportersIndia' },
  { domain: 'indiamart.com', source: 'indiamart', label: 'IndiaMART' },
  { domain: 'tradeindia.com', source: 'tradeindia', label: 'TradeIndia' },
]

export const MAIL_PRESETS: Record<string, { host: string; port: number; label: string }> = {
  gmail: { host: 'imap.gmail.com', port: 993, label: 'Gmail / Google Workspace' },
  outlook: { host: 'outlook.office365.com', port: 993, label: 'Outlook / Microsoft 365' },
  hostinger: { host: 'imap.hostinger.com', port: 993, label: 'Hostinger email' },
  zoho: { host: 'imap.zoho.in', port: 993, label: 'Zoho Mail (India)' },
  yahoo: { host: 'imap.mail.yahoo.com', port: 993, label: 'Yahoo Mail' },
}

export function sourceForSender(from: string | null | undefined): (typeof ENQUIRY_SENDERS)[number] | null {
  const addr = (from ?? '').toLowerCase()
  const domain = addr.split('@')[1]?.replace(/[>\s].*$/, '') ?? ''
  return ENQUIRY_SENDERS.find((s) => domain === s.domain || domain.endsWith(`.${s.domain}`)) ?? null
}

export interface MailSettings {
  host: string
  port: number
  user: string
  /** Highest message UID already read, and the mailbox generation it belongs to. */
  last_uid?: number
  uid_validity?: string
}

export interface RawEnquiryEmail {
  uid: number
  messageId: string
  from: string
  subject: string
  date: string | null
  text: string
}

export class MailError extends Error {
  constructor(
    message: string,
    public retryLater = false,
  ) {
    super(message)
  }
}

export function explainMailError(err: unknown): MailError {
  const e = err as { authenticationFailed?: boolean; responseText?: string; code?: string; message?: string }
  const text = `${e?.responseText ?? ''} ${e?.message ?? ''}`
  if (e?.authenticationFailed || /AUTHENTICATIONFAILED|Invalid credentials|LOGIN failed|authentication failed/i.test(text)) {
    if (/application-specific|app password|web login/i.test(text))
      return new MailError('The mail server wants an app password, not your normal password. Create one (Gmail: myaccount.google.com/apppasswords) and paste it here.')
    return new MailError('The mail server did not accept this email address and app password.')
  }
  if (/IMAP.*(disabled|not enabled)|IMAP access/i.test(text))
    return new MailError('IMAP is turned off for this mailbox. Turn it on in your email settings (Gmail: Settings → Forwarding and POP/IMAP).')
  if (e?.code === 'ENOTFOUND' || e?.code === 'ECONNREFUSED')
    return new MailError('Could not reach the mail server. Check the server name.')
  if (e?.code === 'ETIMEDOUT' || /timeout/i.test(text)) return new MailError('The mail server did not answer in time. It will try again.', true)
  return new MailError(`Mail error: ${(e?.message ?? 'unknown').slice(0, 200)}`, true)
}

/** Visible text of an HTML email (drops styles, scripts and tags). */
export function htmlToText(html: string): string {
  return html
    .replace(/<(style|script|head)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>|<\/(p|div|tr|li|h\d)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
}

/** Read new emails from the enquiry senders (oldest first, at most `max`). */
export async function readEnquiryEmails(
  settings: MailSettings,
  password: string,
  opts: { sinceDays?: number; max?: number } = {},
): Promise<{ emails: RawEnquiryEmail[]; lastUid: number; uidValidity: string }> {
  const { ImapFlow } = await import('imapflow')
  const { simpleParser } = await import('mailparser')
  const client = new ImapFlow({
    host: settings.host,
    port: settings.port,
    secure: settings.port === 993,
    auth: { user: settings.user, pass: password },
    logger: false,
    socketTimeout: 60_000,
  })
  try {
    await client.connect()
  } catch (err) {
    throw explainMailError(err)
  }
  try {
    const lock = await client.getMailboxLock('INBOX', { readOnly: true })
    try {
      const box = client.mailbox && typeof client.mailbox === 'object' ? client.mailbox : null
      const uidValidity = String(box?.uidValidity ?? '')
      // A new mailbox generation means old UIDs no longer apply.
      const after = settings.uid_validity === uidValidity ? (settings.last_uid ?? 0) : 0
      const since = new Date(Date.now() - (opts.sinceDays ?? 7) * 24 * 3600_000)
      const found = new Set<number>()
      for (const s of ENQUIRY_SENDERS) {
        const uids = (await client.search({ from: s.domain, since }, { uid: true })) || []
        for (const u of uids) if (u > after) found.add(u)
      }
      const uids = [...found].sort((a, b) => a - b).slice(0, opts.max ?? 15)
      const emails: RawEnquiryEmail[] = []
      let lastUid = after
      if (uids.length) {
        for await (const msg of client.fetch(uids.join(','), { uid: true, source: true }, { uid: true })) {
          lastUid = Math.max(lastUid, msg.uid)
          if (!msg.source) continue
          const parsed = await simpleParser(msg.source)
          const fromAddr = parsed.from?.value?.[0]?.address ?? ''
          const html = typeof parsed.html === 'string' ? htmlToText(parsed.html) : ''
          const text = (parsed.text || html || '')
            .replace(/ /g, ' ')
            .replace(/[ \t]+/g, ' ')
            .replace(/\n{3,}/g, '\n\n')
            .trim()
          emails.push({
            uid: msg.uid,
            messageId: parsed.messageId ?? `uid-${uidValidity}-${msg.uid}`,
            from: fromAddr,
            subject: parsed.subject ?? '',
            date: parsed.date ? parsed.date.toISOString() : null,
            text,
          })
        }
      }
      return { emails, lastUid, uidValidity }
    } finally {
      lock.release()
    }
  } catch (err) {
    throw err instanceof MailError ? err : explainMailError(err)
  } finally {
    await client.logout().catch(() => undefined)
  }
}

/** Just check the login works. */
export async function testMailLogin(settings: MailSettings, password: string): Promise<void> {
  const { ImapFlow } = await import('imapflow')
  const client = new ImapFlow({
    host: settings.host,
    port: settings.port,
    secure: settings.port === 993,
    auth: { user: settings.user, pass: password },
    logger: false,
    socketTimeout: 30_000,
  })
  try {
    await client.connect()
  } catch (err) {
    throw explainMailError(err)
  }
  await client.logout().catch(() => undefined)
}

// ---------------- Reading an enquiry ----------------

export const EXTRACT_PROMPT = `You read emails that B2B marketplaces (Alibaba, Global Sources, ExportersIndia, IndiaMART, TradeIndia) send to a seller.
Decide if the email is a NEW BUYER ENQUIRY or buy request addressed to this seller (not a newsletter, promotion, invoice, account notice, payment reminder, or the seller's own sent message).
Reply with ONLY one JSON object, no other text:
{"is_enquiry": true|false, "name": string|null, "company": string|null, "country": string|null, "phone": string|null, "email": string|null, "product": string|null, "quantity": string|null, "message": string|null}
Use only facts written in the email. Country as an English country name. Phone with country code if shown. message = the buyer's own words, max 600 characters. Use null when unknown.`

interface Extracted {
  is_enquiry?: boolean
  name?: string | null
  company?: string | null
  country?: string | null
  phone?: string | null
  email?: string | null
  product?: string | null
  quantity?: string | null
  message?: string | null
}

export function parseExtraction(raw: string): Extracted | null {
  const m = raw.match(/\{[\s\S]*\}/)
  if (!m) return null
  try {
    return JSON.parse(m[0]) as Extracted
  } catch {
    return null
  }
}

const str = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null)

/** A real, unmasked email address (marketplaces often hide it as xxx.xxxx@gmail.com). */
export function usableEmail(v: unknown): string | null {
  const e = str(v, 200)?.toLowerCase() ?? null
  if (!e || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) return null
  const local = e.split('@')[0]
  if (/x{3,}|\*/.test(local) && /^[x.*_-]+$/.test(local)) return null
  return e
}

/** Turn the AI's answer (or nothing, without AI) into a lead. Null = not an enquiry. */
export function toLead(email: RawEnquiryEmail, x: Extracted | null): FeedLead | null {
  if (x && x.is_enquiry === false) return null
  // Without AI there is no phone or email to read: skip.
  if (!x) return null
  // A 10-digit number from a US / Canadian buyer is missing its +1.
  const country0 = str(x?.country, 60)
  const rawPhone = str(x?.phone, 40)
  const nanp = !!country0 && /united states|^usa?$|canada/i.test(country0) && !!rawPhone && !rawPhone.trim().startsWith('+')
  const phone = normalizePhone(x?.phone, nanp ? '1' : '')
  // Owner's rule: a lead needs a way to reach the buyer.
  const mail = usableEmail(x?.email)
  if (!phone && !mail) return null
  const product = str(x?.product, 200)
  const qty = str(x?.quantity, 60)
  const message = str(x?.message, 1200)
  const interest = [product, qty && `Qty ${qty}`, message].filter(Boolean).join(' — ').slice(0, 500) || str(email.subject, 300)
  return {
    external_id: email.messageId.slice(0, 200),
    name: str(x?.name, 120),
    phone,
    email: mail,
    company: str(x?.company, 200),
    country: str(x?.country, 60) ?? countryFromPhone(phone),
    interest,
    notes: `Email: ${email.subject}`.slice(0, 4000),
    received_at: email.date,
  }
}

// ---------------- One run ----------------

export interface EmailFeedRow {
  id: string
  account_id: string
  kind: 'email'
  name: string
  credentials_enc: string
  settings: MailSettings
  synced_until: string | null
  leads_total: number
}

export async function runEmailFeed(db: Db, feed: EmailFeedRow, opts: { sinceDays?: number } = {}) {
  const now = new Date()
  const stamp = { last_run_at: now.toISOString(), updated_at: now.toISOString() }
  try {
    const password = readFeedCredentials(feed.credentials_enc).password ?? ''
    const { emails, lastUid, uidValidity } = await readEnquiryEmails(feed.settings, password, { sinceDays: opts.sinceDays ?? 7 })
    const ai = await loadAiConfig(db, feed.account_id, { requireActive: false }).catch(() => null)

    // Already saved? (re-reads after a failed run)
    const ids = emails.map((e) => e.messageId.slice(0, 200))
    const { data: existing } = ids.length
      ? await db.from('leads').select('external_id').eq('account_id', feed.account_id).in('external_id', ids)
      : { data: [] as { external_id: string }[] }
    const seen = new Set((existing ?? []).map((e) => e.external_id))

    let saved = 0
    const alerts: string[] = []
    for (const email of emails) {
      if (seen.has(email.messageId.slice(0, 200))) continue
      const sender = sourceForSender(email.from)
      if (!sender) continue
      let x: Extracted | null = null
      if (ai) {
        try {
          const r = await generateReply({
            config: ai,
            systemPrompt: EXTRACT_PROMPT,
            messages: [{ role: 'user', content: `From: ${email.from}\nSubject: ${email.subject}\n\n${email.text.slice(0, 6000)}` }],
          })
          x = parseExtraction(r.text)
        } catch (err) {
          console.warn('[email leads] AI read failed', err)
        }
      }
      const lead = toLead(email, x)
      if (!lead) continue
      const { error } = await db.from('leads').insert({
        account_id: feed.account_id,
        source: sender.source,
        external_id: lead.external_id,
        name: lead.name,
        phone: lead.phone,
        email: lead.email,
        company: lead.company,
        country: lead.country,
        interest: lead.interest,
        notes: lead.notes,
        score: scoreLeadText(lead.interest),
        ...(lead.received_at ? { created_at: lead.received_at, last_activity_at: lead.received_at } : {}),
      })
      if (error && error.code !== '23505') throw new Error(`Could not save leads: ${error.message}`)
      if (!error) {
        saved++
        alerts.push(`${sender.label}: ${lead.name ?? 'Buyer'}${lead.country ? ` (${lead.country})` : ''} — ${lead.interest ?? ''}`.slice(0, 200))
      }
    }

    await db
      .from('lead_feeds')
      .update({
        ...stamp,
        status: 'ok',
        last_error: null,
        synced_until: now.toISOString(),
        leads_total: feed.leads_total + saved,
        settings: { ...feed.settings, last_uid: lastUid, uid_validity: uidValidity },
      })
      .eq('id', feed.id)
    if (alerts.length && feed.synced_until) {
      await alertOwner({
        accountId: feed.account_id,
        kind: 'lead',
        click: '/leads',
        title: `${alerts.length} new enquir${alerts.length > 1 ? 'ies' : 'y'} by email`,
        message: alerts.slice(0, 5).join('\n') + (alerts.length > 5 ? `\n…and ${alerts.length - 5} more` : ''),
      })
    }
    return { ok: true as const, fetched: emails.length, saved, ai: !!ai }
  } catch (err) {
    const e = err instanceof MailError ? err : explainMailError(err)
    if (e.retryLater) await db.from('lead_feeds').update({ ...stamp, status: 'ok', last_error: e.message.slice(0, 500) }).eq('id', feed.id)
    else await markBroken(db, { table: 'lead_feeds', id: feed.id, accountId: feed.account_id, name: 'Enquiry emails', message: e.message, link: '/leads', extra: stamp })
    return { ok: false as const, error: e.message, retryLater: e.retryLater }
  }
}

export const encryptMailPassword = (password: string) => encrypt(JSON.stringify({ password }))
