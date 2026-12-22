// Checks a DNS record a business wants on a domain it bought through
// OrchidBird before it goes to Name.com, and the ready-made sets of records
// (connect the store, Google Workspace email).

import type { DnsRecord } from './namecom'

export const DNS_TYPES = ['A', 'AAAA', 'ANAME', 'CNAME', 'MX', 'TXT'] as const
export type DnsType = (typeof DNS_TYPES)[number]

const IPV4 = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/
const IPV6 = /^[0-9a-f:]+$/i
const HOSTNAME = /^(?=.{1,253}$)([a-z0-9_]([a-z0-9_-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}\.?$/i
const LABELS = /^(@|\*|(\*\.)?[a-z0-9_]([a-z0-9_-]{0,61}[a-z0-9])?(\.[a-z0-9_]([a-z0-9_-]{0,61}[a-z0-9])?)*)$/i

/** "@" or empty means the domain itself; "www.brand.com" on brand.com becomes "www". */
export function cleanHost(raw: unknown, domain: string): string | null {
  let h = String(raw ?? '').trim().toLowerCase().replace(/\.$/, '')
  if (!h || h === '@' || h === domain) return ''
  if (h.endsWith(`.${domain}`)) h = h.slice(0, -(domain.length + 1))
  return LABELS.test(h) && h !== '@' ? h : null
}

export function checkRecord(raw: unknown, domain: string): { ok: true; record: DnsRecord } | { ok: false; error: string } {
  const b = (raw ?? {}) as Record<string, unknown>
  const type = String(b.type ?? '').toUpperCase() as DnsType
  if (!(DNS_TYPES as readonly string[]).includes(type)) return { ok: false, error: `Choose a record type: ${DNS_TYPES.join(', ')}.` }
  const host = cleanHost(b.host, domain)
  if (host === null) return { ok: false, error: 'The host name can use letters, numbers, dots and hyphens (or @ for the domain itself).' }
  let answer = String(b.answer ?? '').trim()
  if (!answer) return { ok: false, error: 'Fill in the value.' }
  const ttl = Math.round(Number(b.ttl ?? 3600))
  if (!Number.isFinite(ttl) || ttl < 300 || ttl > 86400) return { ok: false, error: 'TTL is between 300 seconds (5 minutes) and 86400 (1 day).' }
  const rec: DnsRecord = { type, host, answer, ttl }
  if (type === 'A' && !IPV4.test(answer)) return { ok: false, error: 'An A record points at an IPv4 address, like 217.21.90.126.' }
  if (type === 'AAAA' && !(IPV6.test(answer) && answer.includes(':'))) return { ok: false, error: 'An AAAA record points at an IPv6 address.' }
  if (type === 'CNAME' || type === 'ANAME' || type === 'MX') {
    answer = answer.toLowerCase().replace(/\.$/, '')
    if (!HOSTNAME.test(answer)) return { ok: false, error: `A${type === 'ANAME' ? 'n' : ''} ${type} record points at a host name, like orchidbird.com.` }
    rec.answer = answer
  }
  if (type === 'CNAME' && host === '') return { ok: false, error: 'The domain itself can not take a CNAME. Use an ANAME (or A) record for it instead.' }
  if (type === 'MX') {
    const pr = Math.round(Number(b.priority ?? 10))
    if (!Number.isFinite(pr) || pr < 0 || pr > 65535) return { ok: false, error: 'MX priority is a number from 0 to 65535 (lower is tried first).' }
    rec.priority = pr
  }
  if (type === 'TXT') {
    answer = answer.replace(/^"([\s\S]*)"$/, '$1')
    if (answer.length > 2000) return { ok: false, error: 'That TXT value is too long.' }
    rec.answer = answer
  }
  return { ok: true, record: rec }
}

/** True when this record is one of the two that open the store on the domain. */
export const isStoreRecord = (r: { type: string; host: string; answer: string }, target: string) =>
  (r.type === 'ANAME' || r.type === 'CNAME' || r.type === 'A') &&
  (r.host === '' || r.host === 'www') &&
  (r.answer.replace(/\.$/, '').toLowerCase() === target.toLowerCase() || r.type === 'A')

/** Ready-made sets: what each adds. */
export const PRESETS: Record<string, { name: string; text: string; records: (target: string) => DnsRecord[] }> = {
  store: {
    name: 'Connect to my OrchidBird store',
    text: 'Opens your store on the domain and on www.',
    records: (target) => [
      { type: 'ANAME', host: '', answer: target, ttl: 300 },
      { type: 'CNAME', host: 'www', answer: target, ttl: 300 },
    ],
  },
  google: {
    name: 'Google Workspace email',
    text: "Delivers email for this domain to Google Workspace (Gmail) and adds Google's SPF line so your mail is trusted.",
    records: () => [
      { type: 'MX', host: '', answer: 'smtp.google.com', priority: 1, ttl: 3600 },
      { type: 'TXT', host: '', answer: 'v=spf1 include:_spf.google.com ~all', ttl: 3600 },
    ],
  },
}
