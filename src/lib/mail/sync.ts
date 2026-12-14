// Copy new mail from a connected mailbox into OrchidBird, and send mail.
import type { SupabaseClient } from '@supabase/supabase-js'
import { simpleParser, type AddressObject } from 'mailparser'
import { decrypt } from '@/lib/whatsapp/encryption'
import { imapClient, plainMailError, publicHost, smtpTransport, type MailConn } from './client'

export interface MailAccountRow {
  id: string
  account_id: string
  address: string
  display_name: string | null
  imap_host: string
  imap_port: number
  imap_secure: boolean
  smtp_host: string
  smtp_port: number
  smtp_secure: boolean
  username: string
  password_enc: string
  signature: string | null
  inbox_uid_validity: number | string | null
  inbox_last_uid: number | string
}

export const MAIL_ACCOUNT_COLS = 'id, account_id, address, display_name, imap_host, imap_port, imap_secure, smtp_host, smtp_port, smtp_secure, username, password_enc, signature, inbox_uid_validity, inbox_last_uid'

export function connFor(r: MailAccountRow): MailConn {
  return {
    address: r.address,
    displayName: r.display_name,
    username: r.username,
    password: decrypt(r.password_enc),
    imap: { host: r.imap_host, port: r.imap_port, secure: r.imap_secure },
    smtp: { host: r.smtp_host, port: r.smtp_port, secure: r.smtp_secure },
  }
}

const FIRST_SYNC = 150
const PER_RUN = 200
const MAX_SOURCE = 8 * 1024 * 1024
const clip = (s: string | null | undefined, n: number) => (s ? s.slice(0, n) : null)

function addrs(a: AddressObject | AddressObject[] | undefined): { name: string; address: string }[] {
  const list = Array.isArray(a) ? a : a ? [a] : []
  return list.flatMap((x) => x.value).filter((v) => v.address).map((v) => ({ name: (v.name ?? '').slice(0, 120), address: (v.address ?? '').toLowerCase().slice(0, 254) })).slice(0, 50)
}

function threadKey(subject: string | null, refs: string[], messageId: string | null): string {
  if (refs.length) return refs[0].slice(0, 300)
  if (messageId) return messageId.slice(0, 300)
  return (subject ?? '').replace(/^\s*((re|fwd?|aw|sv)\s*:\s*)+/i, '').trim().toLowerCase().slice(0, 300)
}

async function contactFor(db: SupabaseClient, accountId: string, email: string | null): Promise<string | null> {
  if (!email) return null
  const { data } = await db.from('contacts').select('id').eq('account_id', accountId).ilike('email', email).limit(1)
  return (data?.[0]?.id as string | undefined) ?? null
}

/** Fetch new INBOX mail. Returns how many messages were added. */
export async function syncMailAccount(db: SupabaseClient, row: MailAccountRow, deadlineMs = 50_000): Promise<{ added: number; error: string | null }> {
  const started = Date.now()
  let conn: MailConn
  try {
    conn = connFor(row)
  } catch {
    await db.from('mail_accounts').update({ status: 'error', last_error: 'Saved password could not be read. Connect the mailbox again.' }).eq('id', row.id)
    return { added: 0, error: 'Saved password could not be read.' }
  }
  if (!(await publicHost(conn.imap.host))) return { added: 0, error: 'Mail server is not public.' }
  const imap = imapClient(conn)
  let added = 0
  try {
    await imap.connect()
    const box = await imap.mailboxOpen('INBOX', { readOnly: true })
    const validity = Number(box.uidValidity)
    let last = Number(row.inbox_last_uid) || 0
    if (row.inbox_uid_validity !== null && Number(row.inbox_uid_validity) !== validity) last = 0
    let range: string
    if (last === 0) {
      const from = Math.max(1, box.exists - FIRST_SYNC + 1)
      range = box.exists ? `${from}:*` : ''
    } else range = `${last + 1}:*`
    let maxUid = last
    if (range) {
      const byUid = last !== 0
      const items: { uid: number; size: number; flags: Set<string> }[] = []
      for await (const m of imap.fetch(range, { uid: true, size: true, flags: true }, { uid: byUid })) {
        if (m.uid > last) items.push({ uid: m.uid, size: m.size ?? 0, flags: m.flags ?? new Set() })
      }
      items.sort((a, b) => a.uid - b.uid)
      for (const it of items.slice(0, PER_RUN)) {
        if (Date.now() - started > deadlineMs) break
        let parsed
        try {
          if (it.size > MAX_SOURCE) {
            const env = await imap.fetchOne(String(it.uid), { envelope: true }, { uid: true })
            parsed = { subject: env ? env.envelope?.subject : undefined, from: undefined, to: undefined, cc: undefined, text: '(This message is too large to show here. Open it in your mail app.)', html: false as const, messageId: env ? env.envelope?.messageId : undefined, inReplyTo: undefined, references: undefined, date: env ? env.envelope?.date : undefined, attachments: [] }
          } else {
            const msg = await imap.fetchOne(String(it.uid), { source: true }, { uid: true })
            if (!msg || !msg.source) { maxUid = Math.max(maxUid, it.uid); continue }
            parsed = await simpleParser(msg.source, { skipImageLinks: true, skipTextToHtml: true })
          }
        } catch {
          maxUid = Math.max(maxUid, it.uid)
          continue
        }
        const from = addrs(parsed.from)[0] ?? null
        const refs = Array.isArray(parsed.references) ? parsed.references : parsed.references ? [parsed.references] : []
        const text = typeof parsed.text === 'string' ? parsed.text : ''
        const html = typeof parsed.html === 'string' ? parsed.html : ''
        const atts = (parsed.attachments ?? []).filter((a) => a.contentDisposition !== 'inline').map((a) => ({ filename: (a.filename ?? 'file').slice(0, 200), size: a.size ?? 0, type: (a.contentType ?? '').slice(0, 100) })).slice(0, 20)
        const { error } = await db.from('mail_messages').upsert({
          account_id: row.account_id,
          mail_account_id: row.id,
          folder: 'INBOX',
          uid: it.uid,
          message_id: clip(parsed.messageId, 300),
          in_reply_to: clip(typeof parsed.inReplyTo === 'string' ? parsed.inReplyTo : null, 300),
          thread_key: threadKey(parsed.subject ?? null, refs, parsed.messageId ?? null),
          direction: from && from.address === conn.address.toLowerCase() ? 'out' : 'in',
          from_addr: from?.address ?? null,
          from_name: from?.name || null,
          to_addrs: addrs(parsed.to),
          cc_addrs: addrs(parsed.cc),
          subject: clip(parsed.subject ?? '(no subject)', 500),
          snippet: clip(text.replace(/\s+/g, ' ').trim(), 240),
          body_text: clip(text, 200_000),
          body_html: clip(html, 600_000),
          attachments: atts,
          sent_at: (parsed.date instanceof Date && !Number.isNaN(parsed.date.getTime()) ? parsed.date : new Date()).toISOString(),
          seen: it.flags.has('\\Seen'),
          contact_id: await contactFor(db, row.account_id, from?.address ?? null),
        }, { onConflict: 'mail_account_id,folder,uid', ignoreDuplicates: true })
        if (!error) added++
        maxUid = Math.max(maxUid, it.uid)
      }
    }
    await imap.logout().catch(() => {})
    await db.from('mail_accounts').update({ status: 'ok', last_error: null, last_sync_at: new Date().toISOString(), inbox_uid_validity: validity, inbox_last_uid: maxUid }).eq('id', row.id)
    return { added, error: null }
  } catch (e) {
    imap.close()
    const msg = plainMailError(e)
    await db.from('mail_accounts').update({ status: 'error', last_error: msg, last_sync_at: new Date().toISOString() }).eq('id', row.id)
    return { added, error: msg }
  }
}

export interface Outgoing { to: string[]; cc: string[]; subject: string; text: string; inReplyTo?: string | null; references?: string[] }

/** Send through the business's own SMTP, keep a copy in OrchidBird and, when possible, in the mailbox's Sent folder. */
export async function sendMail(db: SupabaseClient, row: MailAccountRow, m: Outgoing, contactId: string | null): Promise<{ id: string | null; messageId: string | null }> {
  const conn = connFor(row)
  if (!(await publicHost(conn.smtp.host))) throw new Error('Mail server is not public.')
  const body = row.signature ? `${m.text}\n\n--\n${row.signature}` : m.text
  const from = conn.displayName ? { name: conn.displayName, address: conn.address } : conn.address
  const mail = {
    from,
    to: m.to,
    cc: m.cc.length ? m.cc : undefined,
    subject: m.subject,
    text: body,
    inReplyTo: m.inReplyTo ?? undefined,
    references: m.references?.length ? m.references : undefined,
  }
  const info = await smtpTransport(conn).sendMail(mail)
  // Best effort: put a copy in the mailbox's Sent folder (Gmail does this itself).
  if (!/gmail\.com$/i.test(conn.smtp.host)) {
    const imap = imapClient(conn)
    try {
      const raw = await new Promise<Buffer>((resolve, reject) => {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const MailComposer = require('nodemailer/lib/mail-composer')
        new MailComposer({ ...mail, messageId: info.messageId, date: new Date() }).compile().build((err: Error | null, buf: Buffer) => (err ? reject(err) : resolve(buf)))
      })
      await imap.connect()
      const boxes = await imap.list()
      const sent = boxes.find((b) => b.specialUse === '\\Sent') ?? boxes.find((b) => /^(sent|sent items|sent mail|inbox\.sent)$/i.test(b.path))
      if (sent) await imap.append(sent.path, raw, ['\\Seen'])
      await imap.logout()
    } catch {
      imap.close()
    }
  }
  const { data } = await db.from('mail_messages').insert({
    account_id: row.account_id,
    mail_account_id: row.id,
    folder: 'SENT',
    uid: null,
    message_id: clip(info.messageId, 300),
    in_reply_to: clip(m.inReplyTo ?? null, 300),
    thread_key: threadKey(m.subject, m.references ?? [], m.inReplyTo ?? info.messageId ?? null),
    direction: 'out',
    from_addr: conn.address.toLowerCase(),
    from_name: conn.displayName,
    to_addrs: m.to.map((a) => ({ name: '', address: a })),
    cc_addrs: m.cc.map((a) => ({ name: '', address: a })),
    subject: m.subject.slice(0, 500),
    snippet: body.replace(/\s+/g, ' ').trim().slice(0, 240),
    body_text: body.slice(0, 200_000),
    sent_at: new Date().toISOString(),
    seen: true,
    contact_id: contactId,
  }).select('id').single()
  return { id: (data?.id as string | undefined) ?? null, messageId: info.messageId ?? null }
}

/**
 * Move one INBOX message in the real mailbox: to Trash or out of the inbox
 * (archive). Returns null when done, or a plain-words problem.
 */
export async function moveInMailbox(row: MailAccountRow, uid: number, to: 'trash' | 'archive'): Promise<string | null> {
  const conn = connFor(row)
  if (!(await publicHost(conn.imap.host))) return 'Mail server is not public.'
  const imap = imapClient(conn)
  try {
    await imap.connect()
    const boxes = await imap.list()
    const lock = await imap.getMailboxLock('INBOX')
    try {
      if (to === 'trash') {
        const trash = boxes.find((b) => b.specialUse === '\\Trash') ?? boxes.find((b) => /^(trash|deleted items|deleted messages|bin|inbox\.trash)$/i.test(b.path))
        if (trash) await imap.messageMove(String(uid), trash.path, { uid: true })
        else await imap.messageDelete(String(uid), { uid: true })
      } else {
        const archive = boxes.find((b) => b.specialUse === '\\Archive') ?? boxes.find((b) => b.specialUse === '\\All') ?? boxes.find((b) => /^(archive|archives|inbox\.archive)$/i.test(b.path))
        if (archive?.specialUse === '\\All') {
          // Gmail: archiving means taking the Inbox label off.
          await imap.messageDelete(String(uid), { uid: true })
        } else if (archive) await imap.messageMove(String(uid), archive.path, { uid: true })
        else {
          await imap.mailboxCreate('Archive').catch(() => null)
          await imap.messageMove(String(uid), 'Archive', { uid: true })
        }
      }
    } finally {
      lock.release()
    }
    await imap.logout()
    return null
  } catch (e) {
    imap.close()
    return plainMailError(e)
  }
}

/** Mark read or unread in the real mailbox too (best effort). */
export async function flagSeen(row: MailAccountRow, uid: number, seen: boolean): Promise<void> {
  const conn = connFor(row)
  if (!(await publicHost(conn.imap.host))) return
  const imap = imapClient(conn)
  try {
    await imap.connect()
    const lock = await imap.getMailboxLock('INBOX')
    try {
      if (seen) await imap.messageFlagsAdd(String(uid), ['\\Seen'], { uid: true })
      else await imap.messageFlagsRemove(String(uid), ['\\Seen'], { uid: true })
    } finally {
      lock.release()
    }
    await imap.logout()
  } catch {
    imap.close()
  }
}
