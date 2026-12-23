// Name.com Core API (reseller): search, register and DNS for domains sold
// through OrchidBird. Docs: https://docs.name.com (HTTP Basic: username + token;
// the test API at api.dev.name.com uses the username with "-test" added).

export interface NamecomCreds {
  username: string
  token: string
  mode: 'test' | 'live'
}

export interface SearchHit {
  domainName: string
  sld?: string
  tld?: string
  purchasable: boolean
  premium?: boolean
  purchasePrice?: number
  purchaseType?: string
  renewalPrice?: number
  reason?: string
}

export interface Contact {
  firstName: string
  lastName: string
  companyName?: string
  address1: string
  address2?: string
  city: string
  state: string
  zip: string
  country: string
  email: string
  phone: string
}

export const namecomBase = (mode: 'test' | 'live') => (mode === 'live' ? 'https://api.name.com' : 'https://api.dev.name.com')
export const namecomUser = (c: NamecomCreds) => (c.mode === 'test' && !c.username.endsWith('-test') ? `${c.username}-test` : c.username)

export class NamecomError extends Error {
  status: number
  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

async function call<T>(c: NamecomCreds, method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<T> {
  const auth = Buffer.from(`${namecomUser(c)}:${c.token}`).toString('base64')
  const res = await fetch(`${namecomBase(c.mode)}${path}`, {
    method,
    headers: { Authorization: `Basic ${auth}`, Accept: 'application/json', ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...headers },
    body: body !== undefined ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(30_000),
    redirect: 'error',
  }).catch(() => null)
  if (!res) throw new NamecomError('Could not reach Name.com.', 502)
  const data = (await res.json().catch(() => null)) as (T & { message?: string; details?: string }) | null
  if (!res.ok) {
    const why = data?.message || data?.details || ''
    if (res.status === 429) throw new NamecomError('Name.com is pausing requests after several tries. Wait about 30 minutes, then test once.', 429)
    if (res.status === 401 || res.status === 403) {
      const hint = /wrong env/i.test(why)
        ? ' The token is for the other mode: a Production token needs Live, a Development token needs Test.'
        : /bad token/i.test(why)
          ? ' The token is wrong or was deleted: make a new one.'
          : ''
      throw new NamecomError(`Name.com did not accept the username and token${why ? ` (${String(why).slice(0, 120)})` : ''}.${hint}`, res.status)
    }
    throw new NamecomError(`Name.com answered ${res.status}${why ? `: ${String(why).slice(0, 200)}` : ''}`, res.status)
  }
  return (data ?? {}) as T
}

export async function searchDomains(c: NamecomCreds, keyword: string, tlds?: string[]): Promise<SearchHit[]> {
  const j = await call<{ results?: SearchHit[] }>(c, 'POST', '/core/v1/domains:search', {
    keyword,
    timeout: 6000,
    purchaseType: 'registration',
    ...(tlds?.length ? { tldFilter: tlds.slice(0, 50) } : {}),
  })
  return j.results ?? []
}

/** What Name.com will charge in total for this many years. The first year is
 *  often a promotion, so years must never be multiplied from it. */
export async function priceForYears(c: NamecomCreds, domain: string, years: number): Promise<number> {
  const j = await call<{ purchasePrice?: number }>(c, 'GET', `/core/v1/domains/${encodeURIComponent(domain)}:getPricing?years=${years}`)
  if (typeof j.purchasePrice !== 'number' || !(j.purchasePrice > 0)) throw new NamecomError('Name.com gave no price for that many years.', 502)
  return j.purchasePrice
}

/** One exact domain: available, and at what price. */
export async function lookupDomain(c: NamecomCreds, domain: string): Promise<SearchHit | null> {
  const hits = await searchDomains(c, domain)
  return hits.find((h) => h.domainName.toLowerCase() === domain.toLowerCase()) ?? null
}

export async function registerDomain(
  c: NamecomCreds,
  o: { domain: string; years: number; contact: Contact; premiumPrice?: number; idempotencyKey: string },
): Promise<{ order: number | null; expireDate: string | null; totalPaid: number | null }> {
  const contacts = { registrant: o.contact, admin: o.contact, tech: o.contact, billing: o.contact }
  const j = await call<{ order?: number; totalPaid?: number; domain?: { expireDate?: string } }>(
    c,
    'POST',
    '/core/v1/domains',
    {
      domain: { domainName: o.domain, contacts, privacyEnabled: true },
      years: o.years,
      ...(o.premiumPrice ? { purchasePrice: o.premiumPrice, purchaseType: 'registration' } : {}),
    },
    { 'X-Idempotency-Key': o.idempotencyKey },
  )
  return { order: j.order ?? null, expireDate: j.domain?.expireDate ?? null, totalPaid: j.totalPaid ?? null }
}

export interface DnsRecord { type: 'A' | 'AAAA' | 'ANAME' | 'CNAME' | 'MX' | 'TXT'; host: string; answer: string; ttl?: number; priority?: number }

export async function createRecord(c: NamecomCreds, domain: string, r: DnsRecord): Promise<void> {
  await call(c, 'POST', `/core/v1/domains/${encodeURIComponent(domain)}/records`, { ttl: 300, ...r })
}

export interface ZoneRecord extends DnsRecord { id: number; fqdn?: string }

/** Every record in the domain's zone at Name.com. */
export async function listRecords(c: NamecomCreds, domain: string): Promise<ZoneRecord[]> {
  const out: ZoneRecord[] = []
  for (let page = 1; page <= 20; page++) {
    const j = await call<{ records?: ZoneRecord[]; nextPage?: number; lastPage?: number }>(c, 'GET', `/core/v1/domains/${encodeURIComponent(domain)}/records?page=${page}&perPage=1000`)
    out.push(...(j.records ?? []))
    if (!j.nextPage || j.nextPage <= page) break
  }
  return out
}

export async function updateRecord(c: NamecomCreds, domain: string, id: number, r: DnsRecord): Promise<void> {
  await call(c, 'PUT', `/core/v1/domains/${encodeURIComponent(domain)}/records/${id}`, { ttl: 300, ...r })
}

export async function deleteRecord(c: NamecomCreds, domain: string, id: number): Promise<void> {
  await call(c, 'DELETE', `/core/v1/domains/${encodeURIComponent(domain)}/records/${id}`)
}

export async function setAutorenew(c: NamecomCreds, domain: string, on: boolean): Promise<void> {
  await call(c, 'PATCH', `/core/v1/domains/${encodeURIComponent(domain)}`, { autorenewEnabled: on })
}

/** Checks only that the username and token work. */
export async function hello(c: NamecomCreds): Promise<void> {
  await call(c, 'GET', '/core/v1/hello')
}

export async function accountBalance(c: NamecomCreds): Promise<number | null> {
  const j = await call<{ balance?: number; credit?: number }>(c, 'GET', '/core/v1/accountinfo/balance')
  const v = j.balance ?? j.credit
  return typeof v === 'number' ? v : null
}

/** Retail price: cost plus the markup, at least the minimum margin, ending in .99. */
export function retailPrice(cost: number, markupPct: number, minMargin: number): number {
  const target = Math.max(cost * (1 + markupPct / 100), cost + minMargin)
  return Math.ceil(target) - 0.01
}

/** Retail total for several years: the markup on the real total, at least the minimum margin for each year. */
export function retailTotal(totalCost: number, years: number, markupPct: number, minMargin: number): number {
  return Math.round(retailPrice(totalCost, markupPct, minMargin * years) * 100) / 100
}

/** An error a customer may read: OrchidBird sells the domain, so account and registrar details stay with the owner. */
export function customerError(message: string | null | undefined): string | null {
  if (!message) return null
  return /name\.com|token|username|balance|credit|fund/i.test(message) ? 'We could not finish this automatically. Write to hello@orchidbird.com and we will sort it out.' : message
}

const NAME = /^[A-Za-z][A-Za-z .'-]{0,59}$/
/** Check the registrant contact before paying; returns the cleaned contact or a reason. */
export function cleanContact(raw: unknown): { ok: true; contact: Contact } | { ok: false; error: string } {
  const b = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const s = (k: string, max = 120) => (typeof b[k] === 'string' ? (b[k] as string).trim().slice(0, max) : '')
  const contact: Contact = {
    firstName: s('firstName', 60),
    lastName: s('lastName', 60),
    companyName: s('companyName', 120) || undefined,
    address1: s('address1', 200),
    address2: s('address2', 200) || undefined,
    city: s('city', 80),
    state: s('state', 80),
    zip: s('zip', 20),
    country: s('country', 2).toUpperCase(),
    email: s('email', 200),
    phone: s('phone', 30).replace(/[^\d+]/g, ''),
  }
  if (!NAME.test(contact.firstName) || !NAME.test(contact.lastName)) return { ok: false, error: 'Enter a first and last name in English letters.' }
  if (!contact.address1 || !contact.city || !contact.state || !contact.zip) return { ok: false, error: 'Enter the full address: street, city, state and postcode.' }
  if (!/^[A-Z]{2}$/.test(contact.country)) return { ok: false, error: 'Choose a country.' }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact.email)) return { ok: false, error: 'Enter a valid email. The registry sends a verification email to it.' }
  if (!/^\+\d{8,15}$/.test(contact.phone)) return { ok: false, error: 'Enter the phone with country code, like +919876543210.' }
  return { ok: true, contact }
}
