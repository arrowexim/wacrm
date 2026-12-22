// Checks a business's own domain end to end: the TXT ownership record, that
// it points at OrchidBird, and that it opens over HTTPS, setting up the
// domain on OrchidBird's hosting with its certificate when that is missing.
// Used by Check connection and by the hourly check. Server only.
import { resolveTxt, resolveCname, resolve4 } from 'node:dns/promises'
import type { SupabaseClient } from '@supabase/supabase-js'
import { appHosts, isRootDomain, verifyName } from '@/lib/store/domains'
import { ensureOnHosting, hostingConfig } from '@/lib/hosting/hostinger'

export const target = () => appHosts()[0]
/** The address a root domain's A record points at: the app's own. */
export const targetIp = async () => (await resolve4(target()).catch(() => [] as string[]))[0] ?? null
const pointText = async (domain: string) => {
  if (!isRootDomain(domain)) return `point ${domain} at ${target()} (CNAME)`
  const ip = await targetIp()
  return ip ? `add an A record for ${domain} with the value ${ip} (and remove its other A records)` : `point ${domain} at the same address as ${target()} (A record)`
}

async function pointsHere(domain: string): Promise<boolean> {
  const t = target()
  try {
    const c = await resolveCname(domain)
    if (c.some((x) => x.replace(/\.$/, '').toLowerCase() === t)) return true
  } catch {
    /* no CNAME: try addresses */
  }
  try {
    const [mine, theirs] = await Promise.all([resolve4(t), resolve4(domain)])
    return theirs.some((ip) => mine.includes(ip))
  } catch {
    return false
  }
}

/** True when https://domain answers with a valid certificate (any HTTP status). */
async function opensSecurely(domain: string): Promise<boolean> {
  try {
    await fetch(`https://${domain}/`, { method: 'HEAD', redirect: 'manual', cache: 'no-store', signal: AbortSignal.timeout(8000) })
    return true
  } catch {
    return false
  }
}

export interface DomainCheck { verified: boolean; owned: boolean; pointed: boolean; secure: boolean; message: string | null }

export async function checkDomain(db: SupabaseClient, row: { id: string; domain: string; verify_token: string }): Promise<DomainCheck> {
  let owned = false
  try {
    const txt = (await resolveTxt(verifyName(row.domain))).map((r) => r.join(''))
    owned = txt.some((v) => v.trim() === row.verify_token)
  } catch {
    owned = false
  }
  const pointed = await pointsHere(row.domain)
  // DNS can be right while the hosting has no certificate for the name yet.
  let secure = owned && pointed ? await opensSecurely(row.domain) : false
  // DNS is right but no certificate yet: put the domain on OrchidBird's
  // hosting and start its certificate, then look once more.
  let hosting: Awaited<ReturnType<typeof ensureOnHosting>> | null = null
  const hc = owned && pointed && !secure ? hostingConfig() : null
  if (hc) {
    hosting = await ensureOnHosting(hc, row.domain)
    // The www name of a root domain gets its certificate too, so www.brand.com opens and moves to brand.com.
    if (hosting.ok && isRootDomain(row.domain)) await ensureOnHosting(hc, `www.${row.domain}`).catch(() => null)
    if (hosting.ok && hosting.state === 'active') secure = await opensSecurely(row.domain)
  }
  const now = new Date().toISOString()
  const last_error = !owned
    ? `The TXT record ${verifyName(row.domain)} was not found yet. DNS changes can take up to a few hours.`
    : !pointed
      ? `Ownership checked. Now ${await pointText(row.domain)}, then check again.`
      : secure
        ? null
        : hosting?.ok
          ? `DNS is right. OrchidBird is now setting up the secure certificate (HTTPS) for ${row.domain}. This usually takes 5 to 15 minutes. OrchidBird checks again by itself every hour, or press Check connection.`
          : hosting && !hosting.ok
            ? `DNS is right, but the secure certificate could not be started (${hosting.error}). Please write to hello@orchidbird.com.`
            : `DNS is right. The secure certificate (HTTPS) for ${row.domain} isn't ready yet. Please write to hello@orchidbird.com.`
  await db.from('store_domains').update({ verified_at: owned && pointed && secure ? now : null, last_check_at: now, last_error }).eq('id', row.id)
  return { verified: owned && pointed && secure, owned, pointed, secure, message: last_error }
}
