// Mail providers a business can connect, with their IMAP/SMTP settings.
export interface MailPreset {
  id: string
  name: string
  imap: { host: string; port: number; secure: boolean }
  smtp: { host: string; port: number; secure: boolean }
  /** What to type in the password box. */
  passwordHint: string
  helpUrl?: string
}

export const MAIL_PRESETS: MailPreset[] = [
  { id: 'titan', name: 'Titan Email', imap: { host: 'imap.titan.email', port: 993, secure: true }, smtp: { host: 'smtp.titan.email', port: 465, secure: true }, passwordHint: 'Your mailbox password.' },
  { id: 'google', name: 'Google Workspace / Gmail', imap: { host: 'imap.gmail.com', port: 993, secure: true }, smtp: { host: 'smtp.gmail.com', port: 465, secure: true }, passwordHint: 'An app password (Google Account → Security → 2-Step Verification → App passwords), not your normal password.', helpUrl: 'https://support.google.com/accounts/answer/185833' },
  { id: 'zoho', name: 'Zoho Mail (India)', imap: { host: 'imappro.zoho.in', port: 993, secure: true }, smtp: { host: 'smtppro.zoho.in', port: 465, secure: true }, passwordHint: 'An app-specific password if 2-factor login is on. Turn on IMAP in Zoho Mail settings first.' },
  { id: 'zoho-com', name: 'Zoho Mail (global)', imap: { host: 'imappro.zoho.com', port: 993, secure: true }, smtp: { host: 'smtppro.zoho.com', port: 465, secure: true }, passwordHint: 'An app-specific password if 2-factor login is on. Turn on IMAP in Zoho Mail settings first.' },
  { id: 'hostinger', name: 'Hostinger Email', imap: { host: 'imap.hostinger.com', port: 993, secure: true }, smtp: { host: 'smtp.hostinger.com', port: 465, secure: true }, passwordHint: 'Your mailbox password.' },
  { id: 'godaddy', name: 'GoDaddy Email', imap: { host: 'imap.secureserver.net', port: 993, secure: true }, smtp: { host: 'smtpout.secureserver.net', port: 465, secure: true }, passwordHint: 'Your mailbox password.' },
  { id: 'outlook', name: 'Microsoft 365 / Outlook', imap: { host: 'outlook.office365.com', port: 993, secure: true }, smtp: { host: 'smtp.office365.com', port: 587, secure: false }, passwordHint: 'An app password. Your Microsoft admin may need to allow IMAP and SMTP sign-in.' },
  { id: 'yahoo', name: 'Yahoo Mail', imap: { host: 'imap.mail.yahoo.com', port: 993, secure: true }, smtp: { host: 'smtp.mail.yahoo.com', port: 465, secure: true }, passwordHint: 'An app password from Yahoo account security.' },
  { id: 'custom', name: 'Other (IMAP/SMTP)', imap: { host: '', port: 993, secure: true }, smtp: { host: '', port: 465, secure: true }, passwordHint: 'The mailbox password your email host gave you.' },
]

export const presetById = (id: string) => MAIL_PRESETS.find((p) => p.id === id) ?? MAIL_PRESETS[MAIL_PRESETS.length - 1]

const IMAP_PORTS = new Set([993, 143])
const SMTP_PORTS = new Set([465, 587, 2525])
export const okImapPort = (p: number) => IMAP_PORTS.has(p)
export const okSmtpPort = (p: number) => SMTP_PORTS.has(p)
export const HOST = /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i
