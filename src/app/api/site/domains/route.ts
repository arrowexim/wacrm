import { NextResponse } from 'next/server'
import { resolveTxt, resolveCname, resolve4 } from 'node:dns/promises'
import { randomBytes } from 'node:crypto'
import { getCurrentAccount, requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { appHosts, cleanDomain, isRootDomain, verifyName } from '@/lib/store/domains'
import { ensureOnHosting, hostingConfig } from '@/lib/hosting/hostinger'

// Custom domains for the online store.
//   GET                      list, with the DNS records to add
//   POST { domain }          add one
//   POST { id, action:'verify' }   check its TXT record (and where it points)
//   POST { id, action:'primary' }  make it the domain links use
//   DELETE ?id=              remove

const target = () => appHosts()[0]
/** The address a root domain's A record points at: the app's own. */
const targetIp = async () => (await resolve4(target()).catch(() => [] as string[]))[0] ?? null
const pointText = async (domain: string) => {
  if (!isRootDomain(domain)) return `point ${domain} at ${target()} (CNAME)`
  const ip = await targetIp()
  return ip ? `add an A record for ${domain} with the value ${ip} (and remove its other A records)` : `point ${domain} at the same address as ${target()} (A record)`
}

export async function GET() {
  try {
    const { supabase, accountId } = await getCurrentAccount()
    const { data, error } = await supabase.from('store_domains').select('id, domain, verify_token, verified_at, is_primary, last_check_at, last_error, created_at').eq('account_id', accountId).order('created_at')
    if (error) return NextResponse.json({ domains: [], missing: true, target: target() })
    return NextResponse.json({ domains: data ?? [], target: target(), targetIp: await targetIp() })
  } catch (err) {
    return toErrorResponse(err)
  }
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

export async function POST(request: Request) {
  let ctx
  try {
    ctx = await requireRole('admin')
  } catch (err) {
    return toErrorResponse(err)
  }
  const db = supabaseAdmin()
  const b = (await request.json().catch(() => null)) as Record<string, unknown> | null

  if (typeof b?.id === 'string') {
    const { data: row } = await db.from('store_domains').select('id, domain, verify_token').eq('id', b.id).eq('account_id', ctx.accountId).maybeSingle()
    if (!row) return NextResponse.json({ error: 'Domain not found' }, { status: 404 })
    if (b.action === 'primary') {
      await db.from('store_domains').update({ is_primary: false }).eq('account_id', ctx.accountId)
      await db.from('store_domains').update({ is_primary: true }).eq('id', row.id)
      return NextResponse.json({ ok: true })
    }
    // verify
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
            ? `DNS is right. OrchidBird is now setting up the secure certificate (HTTPS) for ${row.domain}. This usually takes 5 to 15 minutes: check again then.`
            : hosting && !hosting.ok
              ? `DNS is right, but the secure certificate could not be started (${hosting.error}). Please write to hello@orchidbird.com.`
              : `DNS is right. The secure certificate (HTTPS) for ${row.domain} isn't ready yet. Please write to hello@orchidbird.com.`
    await db.from('store_domains').update({ verified_at: owned && pointed && secure ? now : null, last_check_at: now, last_error }).eq('id', row.id)
    return NextResponse.json({ verified: owned && pointed && secure, owned, pointed, secure, message: last_error })
  }

  const domain = cleanDomain(b?.domain)
  if (!domain) return NextResponse.json({ error: 'Type a domain like shop.yourbrand.com' }, { status: 400 })
  const { count } = await db.from('store_domains').select('id', { count: 'exact', head: true }).eq('account_id', ctx.accountId)
  if ((count ?? 0) >= 5) return NextResponse.json({ error: 'You can add up to 5 domains.' }, { status: 400 })
  const { error } = await db.from('store_domains').insert({
    account_id: ctx.accountId,
    domain,
    verify_token: `orchidra-${randomBytes(12).toString('hex')}`,
    is_primary: (count ?? 0) === 0,
  })
  if (error) {
    if (/duplicate|unique/i.test(error.message)) return NextResponse.json({ error: 'That domain is already connected to a store.' }, { status: 409 })
    return NextResponse.json({ error: /store_domains/.test(error.message) ? 'Run migration 106 first.' : 'Could not save.' }, { status: 500 })
  }
  return NextResponse.json({ ok: true })
}

export async function DELETE(request: Request) {
  try {
    const { accountId } = await requireRole('admin')
    const id = new URL(request.url).searchParams.get('id') ?? ''
    await supabaseAdmin().from('store_domains').delete().eq('id', id).eq('account_id', accountId)
    return NextResponse.json({ ok: true })
  } catch (err) {
    return toErrorResponse(err)
  }
}
