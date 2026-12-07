// ============================================================
// Lead feeds: IndiaMART and TradeIndia enquiries → Leads.
//
// IndiaMART Lead Manager "Pull API": one key (seller.indiamart.com →
// Lead Manager → Import/Export Leads → Pull API). At most one call per
// 5 minutes, windows of up to 7 days, times in IST. The key expires
// after 7 days without use, so the 30-minute schedule keeps it alive.
//
// TradeIndia "My Inquiry API": user id + profile id + key (My Account →
// Leads and Inquiries → My Inquiry API), dates as YYYY-MM-DD.
// ============================================================

import type { supabaseAdmin } from '@/lib/automations/admin-client'
import { decrypt } from '@/lib/whatsapp/encryption'
import { alertOwner, markBroken } from '@/lib/sales/owner-alert'
import { countryFromPhone, scoreLeadText, type LeadScore } from './index'

type Db = ReturnType<typeof supabaseAdmin>
type FetchLike = typeof fetch

export type FeedKind = 'indiamart' | 'tradeindia'

export interface FeedLead {
  external_id: string
  name: string | null
  phone: string | null
  email: string | null
  company: string | null
  country: string | null
  interest: string | null
  notes: string | null
  received_at: string | null
}

export class FeedError extends Error {
  constructor(
    message: string,
    public retryLater = false,
  ) {
    super(message)
  }
}

// ---------------- Small helpers ----------------

const clean = (v: unknown, max = 300): string | null => {
  if (v === null || v === undefined) return null
  const s = String(v).replace(/\s+/g, ' ').trim()
  return s ? s.slice(0, max) : null
}

/** "+91-9876543210", "9876543210" (+ country code) → "+919876543210". */
export function normalizePhone(raw: unknown, defaultCc = '91'): string | null {
  const s = clean(raw, 40)
  if (!s) return null
  const plus = s.trim().startsWith('+') || s.trim().startsWith('00')
  let d = s.replace(/\D/g, '')
  if (d.startsWith('00')) d = d.slice(2)
  if (d.length < 7) return null
  if (!plus && d.length === 10 && defaultCc) d = defaultCc + d
  return `+${d}`
}

const COUNTRY_NAMES: Record<string, string> = {
  IN: 'India', US: 'United States', GB: 'United Kingdom', AE: 'United Arab Emirates', NG: 'Nigeria', GH: 'Ghana',
  ZA: 'South Africa', KE: 'Kenya', CA: 'Canada', AU: 'Australia', FR: 'France', DE: 'Germany', IT: 'Italy',
  ES: 'Spain', NL: 'Netherlands', SA: 'Saudi Arabia', BR: 'Brazil', MX: 'Mexico', CN: 'China', BD: 'Bangladesh',
  NP: 'Nepal', LK: 'Sri Lanka', PK: 'Pakistan', SG: 'Singapore', MY: 'Malaysia', TR: 'Turkey', RU: 'Russia',
}
const countryName = (v: unknown) => {
  const s = clean(v, 60)
  if (!s) return null
  return s.length === 2 ? (COUNTRY_NAMES[s.toUpperCase()] ?? s.toUpperCase()) : s
}

/** IST wall-clock "DD-MM-YYYYHH:MM:SS" for IndiaMART. */
export function istStamp(d: Date): string {
  const ist = new Date(d.getTime() + 5.5 * 3600_000)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${p(ist.getUTCDate())}-${p(ist.getUTCMonth() + 1)}-${ist.getUTCFullYear()}${p(ist.getUTCHours())}:${p(ist.getUTCMinutes())}:${p(ist.getUTCSeconds())}`
}

/** IndiaMART QUERY_TIME "2026-12-06 14:30:00" (IST) → ISO. */
function istToIso(v: unknown): string | null {
  const s = clean(v, 40)
  if (!s) return null
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/)
  if (!m) return null
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] ?? 0)) - 5.5 * 3600_000).toISOString()
}

const ymd = (d: Date) => new Date(d.getTime() + 5.5 * 3600_000).toISOString().slice(0, 10)

async function getJson(url: string, f: FetchLike): Promise<{ status: number; body: unknown; text: string }> {
  const ctrl = new AbortController()
  const t = setTimeout(() => ctrl.abort(), 30_000)
  try {
    const res = await f(url, {
      signal: ctrl.signal,
      // Some sites refuse requests with no browser-style user agent.
      headers: { Accept: 'application/json, text/plain, */*', 'User-Agent': 'Mozilla/5.0 (compatible; SelloraCRM/1.0; +https://crm.arrowexim.com)' },
    })
    const text = await res.text()
    let body: unknown = null
    try {
      body = text ? JSON.parse(text) : null
    } catch {
      /* not JSON */
    }
    return { status: res.status, body, text }
  } catch (err) {
    throw new FeedError(`Could not reach the site (${err instanceof Error ? err.message : 'network error'}).`, true)
  } finally {
    clearTimeout(t)
  }
}

// ---------------- IndiaMART ----------------

export function mapIndiamart(r: Record<string, unknown>): FeedLead | null {
  const id = clean(r.UNIQUE_QUERY_ID, 80)
  if (!id) return null
  const country = clean(r.SENDER_COUNTRY_ISO, 4)
  const phone = normalizePhone(r.SENDER_MOBILE, country && country !== 'IN' ? '' : '91')
  const product = clean(r.QUERY_PRODUCT_NAME, 200) ?? clean(r.QUERY_MCAT_NAME, 200)
  const message = clean(r.QUERY_MESSAGE, 2000)
  const place = [clean(r.SENDER_CITY, 80), clean(r.SENDER_STATE, 80)].filter(Boolean).join(', ')
  return {
    external_id: id,
    name: clean(r.SENDER_NAME, 120),
    phone,
    email: clean(r.SENDER_EMAIL, 200),
    company: clean(r.SENDER_COMPANY, 200),
    country: countryName(country) ?? countryFromPhone(phone),
    interest: [product, message].filter(Boolean).join(' — ').slice(0, 500) || null,
    notes: [message, place && `From ${place}`, clean(r.QUERY_TYPE, 10) && `IndiaMART enquiry type ${clean(r.QUERY_TYPE, 10)}`]
      .filter(Boolean)
      .join('\n')
      .slice(0, 4000) || null,
    received_at: istToIso(r.QUERY_TIME),
  }
}

export async function fetchIndiamart(
  key: string,
  from: Date,
  to: Date,
  f: FetchLike = fetch,
): Promise<FeedLead[]> {
  const url =
    `https://mapi.indiamart.com/wservce/crm/crmListing/v2/?glusr_crm_key=${encodeURIComponent(key)}` +
    `&start_time=${encodeURIComponent(istStamp(from))}&end_time=${encodeURIComponent(istStamp(to))}`
  const { status, body } = await getJson(url, f)
  const b = (body ?? {}) as { CODE?: number; MESSAGE?: string; RESPONSE?: Record<string, unknown>[] }
  const code = Number(b.CODE ?? status)
  if (code === 204) return []
  if (code === 429) throw new FeedError('IndiaMART allows one check every 5 minutes. It will try again on the next run.', true)
  if (code === 401) throw new FeedError('IndiaMART did not accept the key. Keys stop working after 7 days unused, or when a new one is made: generate a new key and paste it here.')
  if (code !== 200) throw new FeedError(`IndiaMART error ${code}${b.MESSAGE ? `: ${b.MESSAGE}` : ''}`, code >= 500)
  return (b.RESPONSE ?? []).map(mapIndiamart).filter((x): x is FeedLead => !!x)
}

// ---------------- TradeIndia ----------------

const pick = (r: Record<string, unknown>, ...keys: string[]) => {
  for (const k of keys) if (r[k] !== undefined && r[k] !== null && String(r[k]).trim()) return r[k]
  return null
}

export function mapTradeindia(r: Record<string, unknown>): FeedLead | null {
  const id = clean(pick(r, 'rfi_id', 'inquiry_id', 'id', 'enquiry_id'), 80)
  if (!id) return null
  const country = clean(pick(r, 'sender_country', 'country'), 60)
  const phone = normalizePhone(pick(r, 'sender_mobile', 'mobile', 'sender_phone'), !country || /india/i.test(country) ? '91' : '')
  const product = clean(pick(r, 'product_name', 'subject'), 200)
  const message = clean(pick(r, 'message', 'requirement', 'inquiry_message'), 2000)
  const date = clean(pick(r, 'generated_date', 'inquiry_date', 'date'), 20)
  const time = clean(pick(r, 'generated_time', 'inquiry_time', 'time'), 20)
  const place = [clean(pick(r, 'sender_city', 'city'), 80), clean(pick(r, 'sender_state', 'state'), 80)].filter(Boolean).join(', ')
  return {
    external_id: id,
    name: clean(pick(r, 'sender_name', 'name'), 120),
    phone,
    email: clean(pick(r, 'sender_email', 'email'), 200),
    company: clean(pick(r, 'sender_co', 'sender_company', 'company'), 200),
    country: country ?? countryFromPhone(phone),
    interest: [product, message].filter(Boolean).join(' — ').slice(0, 500) || null,
    notes: [message, place && `From ${place}`].filter(Boolean).join('\n').slice(0, 4000) || null,
    received_at: date ? (istToIso(`${date} ${time ?? '00:00:00'}`) ?? null) : null,
  }
}

export interface TradeindiaCreds {
  userId: string
  profileId: string
  key: string
}

const TI_PAGE = 100

/** One page of TradeIndia inquiries (the API pages with limit + page_no). */
async function tradeindiaPage(creds: TradeindiaCreds, from: Date, to: Date, page: number, f: FetchLike): Promise<FeedLead[]> {
  const url =
    `https://www.tradeindia.com/utils/my_inquiry.html?userid=${encodeURIComponent(creds.userId)}` +
    `&profile_id=${encodeURIComponent(creds.profileId)}&key=${encodeURIComponent(creds.key)}` +
    `&from_date=${ymd(from)}&to_date=${ymd(to)}&limit=${TI_PAGE}&page_no=${page}`
  const { status, body, text } = await getJson(url, f)
  if (status === 429) throw new FeedError('TradeIndia asked to slow down. It will try again on the next run.', true)
  if (status >= 500) throw new FeedError(`TradeIndia error ${status}.`, true)
  const snippet = () => (creds.key ? text.split(creds.key).join('***') : text).replace(/\s+/g, ' ').slice(0, 160)
  if (status === 401 || status === 403) {
    if (/maintenance|temporarily|try again later/i.test(text))
      throw new FeedError('TradeIndia says its service is under maintenance. Sellora will keep trying every 30 minutes.', true)
    if (/<html|cloudflare|access denied|captcha/i.test(text))
      throw new FeedError(`TradeIndia's website refused the request from the CRM server (${status}). It will try again on the next run.`, true)
    throw new FeedError(`TradeIndia did not accept the userid, profile_id and key (${status}: ${snippet()}).`)
  }
  const read = (list: unknown[]) => list.map((r) => mapTradeindia(r as Record<string, unknown>)).filter((x): x is FeedLead => !!x)
  if (Array.isArray(body)) return read(body)
  const obj = (body ?? {}) as Record<string, unknown>
  const list = (obj.data ?? obj.inquiries ?? obj.result) as unknown
  if (Array.isArray(list)) return read(list)
  if (!text.trim() || /no (inquir|record|data|lead)|not found/i.test(text)) return []
  if (/invalid|unauthori|wrong|incorrect/i.test(text)) throw new FeedError(`TradeIndia did not accept the userid, profile_id and key (${status}: ${snippet()}).`)
  throw new FeedError(`TradeIndia sent an answer Sellora could not read (${status}: ${snippet()}).`)
}

export async function fetchTradeindia(creds: TradeindiaCreds, from: Date, to: Date, f: FetchLike = fetch): Promise<FeedLead[]> {
  const out: FeedLead[] = []
  for (let page = 1; page <= 20; page++) {
    const rows = await tradeindiaPage(creds, from, to, page, f)
    out.push(...rows)
    if (rows.length < TI_PAGE) break
  }
  return out
}

// ---------------- Saving ----------------

export interface FeedRow {
  id: string
  account_id: string
  kind: FeedKind
  name: string
  external_id: string
  credentials_enc: string
  enabled: boolean
  synced_until: string | null
  leads_total: number
}

export const FEED_PUBLIC_COLUMNS = 'id, kind, name, external_id, enabled, status, last_error, synced_until, last_run_at, leads_total, created_at'

const SOURCE_LABEL: Record<FeedKind, string> = { indiamart: 'IndiaMART', tradeindia: 'TradeIndia' }

/** Insert leads not seen before; returns the new ones. */
export async function saveFeedLeads(db: Db, accountId: string, source: FeedKind, leads: FeedLead[]): Promise<FeedLead[]> {
  if (!leads.length) return []
  // Owner's rule: a lead needs a phone number or an email.
  const reachable = leads.filter((l) => l.phone || l.email)
  const unique = [...new Map(reachable.map((l) => [l.external_id, l])).values()]
  const { data: existing } = await db
    .from('leads')
    .select('external_id')
    .eq('account_id', accountId)
    .eq('source', source)
    .in('external_id', unique.map((l) => l.external_id))
  const seen = new Set((existing ?? []).map((e) => e.external_id as string))
  const fresh = unique.filter((l) => !seen.has(l.external_id))
  const row = (l: FeedLead) => ({
    account_id: accountId,
    source,
    external_id: l.external_id,
    name: l.name,
    phone: l.phone,
    email: l.email,
    company: l.company,
    country: l.country,
    interest: l.interest,
    notes: l.notes,
    score: scoreLeadText(l.interest) as LeadScore,
    ...(l.received_at ? { created_at: l.received_at, last_activity_at: l.received_at } : {}),
  })
  const saved: FeedLead[] = []
  for (let i = 0; i < fresh.length; i += 200) {
    const part = fresh.slice(i, i + 200)
    const { error } = await db.from('leads').insert(part.map(row))
    if (!error) {
      saved.push(...part)
      continue
    }
    // Another run saved some of them: insert one by one, skipping duplicates.
    for (const l of part) {
      const r = await db.from('leads').insert(row(l))
      if (!r.error) saved.push(l)
      else if (r.error.code !== '23505') throw new Error(`Could not save leads: ${r.error.message}`)
    }
  }
  return saved
}

export function readFeedCredentials(enc: string): Record<string, string> {
  try {
    return JSON.parse(decrypt(enc)) as Record<string, string>
  } catch {
    return {}
  }
}

export async function fetchFeed(kind: FeedKind, creds: Record<string, string>, from: Date, to: Date, f?: FetchLike) {
  if (kind === 'indiamart') return fetchIndiamart(creds.key ?? '', from, to, f)
  return fetchTradeindia({ userId: creds.userId ?? '', profileId: creds.profileId ?? '', key: creds.key ?? '' }, from, to, f)
}

const DAY = 24 * 3600_000

/** Fetch new enquiries for one feed and save them as leads. */
export async function runFeed(db: Db, feed: FeedRow, opts: { now?: Date; f?: FetchLike } = {}) {
  const now = opts.now ?? new Date()
  const creds = readFeedCredentials(feed.credentials_enc)
  // First run looks back 7 days; IndiaMART windows are at most 7 days.
  let from = feed.synced_until ? new Date(new Date(feed.synced_until).getTime() - 10 * 60_000) : new Date(now.getTime() - 7 * DAY)
  if (now.getTime() - from.getTime() > 7 * DAY) from = new Date(now.getTime() - 7 * DAY + 60_000)
  const stamp = { last_run_at: now.toISOString(), updated_at: now.toISOString() }
  try {
    const leads = await fetchFeed(feed.kind, creds, from, now, opts.f)
    const saved = await saveFeedLeads(db, feed.account_id, feed.kind, leads)
    await db
      .from('lead_feeds')
      .update({ ...stamp, status: 'ok', last_error: null, synced_until: now.toISOString(), leads_total: feed.leads_total + saved.length })
      .eq('id', feed.id)
    if (saved.length && feed.synced_until) {
      await alertOwner({
        accountId: feed.account_id,
        kind: 'lead',
        click: '/leads',
        title: `${saved.length} new ${SOURCE_LABEL[feed.kind]} lead${saved.length > 1 ? 's' : ''}`,
        message: saved
          .slice(0, 5)
          .map((l) => `${l.name ?? 'Buyer'}${l.country ? ` (${l.country})` : ''}: ${l.interest ?? ''}`.slice(0, 200))
          .join('\n') + (saved.length > 5 ? `\n…and ${saved.length - 5} more` : ''),
      })
    }
    return { ok: true as const, fetched: leads.length, saved: saved.length }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Lead check failed'
    const retry = err instanceof FeedError && err.retryLater
    if (retry) await db.from('lead_feeds').update({ ...stamp, status: 'ok', last_error: message.slice(0, 500) }).eq('id', feed.id)
    else await markBroken(db, { table: 'lead_feeds', id: feed.id, accountId: feed.account_id, name: `${SOURCE_LABEL[feed.kind]} leads`, message, link: '/leads', extra: stamp })
    return { ok: false as const, error: message, retryLater: retry }
  }
}
