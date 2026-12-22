// Custom store domains: cleaning what merchants type, and which hosts are
// OrchidBird's own (never treated as a store domain).

/** The app's own hosts. Requests to any other host may be a store domain. */
export function appHosts(): string[] {
  const own = (process.env.APP_HOSTS ?? '').split(',').map((h) => h.trim().toLowerCase()).filter(Boolean)
  const site = (() => {
    try {
      return new URL(process.env.NEXT_PUBLIC_SITE_URL || 'https://orchidbird.com').host.toLowerCase()
    } catch {
      return 'crm.arrowexim.com'
    }
  })()
  return Array.from(new Set([site, 'crm.arrowexim.com', ...own]))
}

/** Is this Host header one of ours (or a dev/preview host)? */
export function isAppHost(host: string): boolean {
  const h = host.toLowerCase().replace(/:\d+$/, '')
  if (!h || h === 'localhost' || /^[\d.]+$/.test(h) || h.endsWith('.localhost')) return true
  if (h.endsWith('.hostingersite.com') || h.endsWith('.vercel.app')) return true
  return appHosts().some((a) => a.replace(/:\d+$/, '') === h)
}

const DOMAIN = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/

/** "https://Shop.Example.com/" → "shop.example.com"; null when it isn't a domain we can use. */
export function cleanDomain(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  let d = raw.trim().toLowerCase()
  d = d.replace(/^[a-z]+:\/\//, '').split('/')[0].split('?')[0].replace(/:\d+$/, '').replace(/\.$/, '')
  if (d.length > 253 || !DOMAIN.test(d)) return null
  if (!/\.[a-z]{2,}$/.test(d)) return null
  if (isAppHost(d)) return null
  return d
}

/** The DNS name that holds the ownership TXT record. */
export const verifyName = (domain: string) => `_orchidra.${domain}`

/** Buyer-facing pages served on any of the business's own domains, as they are (no store rewrite). */
export const BUYER_PATH = /^\/(q|f|b|r|p)\/[^/]/

/**
 * The address to put in links sent to buyers (order form, booking, referral,
 * buyer portal, cart): the business's own verified domain when it has one,
 * so buyers never see the app's address.
 */
export async function buyerOrigin(
  db: { from: (t: string) => unknown },
  accountId: string,
): Promise<string> {
  const site = (process.env.NEXT_PUBLIC_SITE_URL || 'https://orchidbird.com').replace(/\/+$/, '')
  try {
    const q = (db.from('store_domains') as {
      select: (c: string) => { eq: (k: string, v: string) => { not: (k: string, op: string, v: null) => Promise<{ data: { domain: string; is_primary: boolean }[] | null }> } }
    })
      .select('domain, is_primary')
      .eq('account_id', accountId)
      .not('verified_at', 'is', null)
    const { data } = await q
    const rows = data ?? []
    const pick = rows.find((r) => r.is_primary) ?? rows[0]
    return pick ? `https://${pick.domain}` : site
  } catch {
    return site
  }
}

/** Two-part endings where the domain itself has three labels (brand.co.uk). */
const TWO_PART = /\.(co|com|org|net|ac|gov|ltd|plc)\.[a-z]{2}$/i
/** A root domain (brand.com, brand.co.uk), which takes an A record, not a CNAME. */
export const isRootDomain = (domain: string) => domain.split('.').length === (TWO_PART.test(domain) ? 3 : 2)
