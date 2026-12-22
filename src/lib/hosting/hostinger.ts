// Puts a business's own domain on OrchidBird's Hostinger website and asks
// Hostinger for its certificate, so the store opens on it over HTTPS with no
// one doing it by hand. Server only. Set up with three settings on the
// hosting (never in code):
//   HOSTINGER_API_TOKEN  an API token from hPanel → Account → API
//   HOSTINGER_ACCOUNT    the hosting username, like u123456789
//   HOSTINGER_WEBSITE    the website OrchidBird runs on, like crm.arrowexim.com

const API = 'https://developers.hostinger.com'

export interface HostingConfig { token: string; account: string; website: string }

export function hostingConfig(env: Record<string, string | undefined> = process.env): HostingConfig | null {
  const token = env.HOSTINGER_API_TOKEN?.trim()
  const account = env.HOSTINGER_ACCOUNT?.trim()
  const website = env.HOSTINGER_WEBSITE?.trim().toLowerCase()
  if (!token || !account || !website || !/^[a-z0-9_-]{3,40}$/i.test(account) || !/^[a-z0-9.-]{3,253}$/.test(website)) return null
  return { token, account, website }
}

async function call<T>(c: HostingConfig, method: string, path: string, body?: unknown): Promise<{ status: number; json: T }> {
  const r = await fetch(`${API}${path}`, {
    method,
    headers: { Authorization: `Bearer ${c.token}`, Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    cache: 'no-store',
    signal: AbortSignal.timeout(20_000),
  })
  const json = (await r.json().catch(() => ({}))) as T
  return { status: r.status, json }
}

const why = (j: unknown) => {
  const o = (j ?? {}) as { message?: string; error?: string; errors?: Record<string, string[]> }
  const first = o.errors ? Object.values(o.errors).flat()[0] : undefined
  return String(first || o.message || o.error || '').slice(0, 200)
}

export type HostingStep = { ok: true; state: 'active' | 'installing' | 'requested' } | { ok: false; error: string }

/**
 * Makes sure `domain` is parked on the OrchidBird website and has a
 * certificate, starting the certificate when it has none. Safe to call again:
 * it only adds what is missing.
 */
export async function ensureOnHosting(c: HostingConfig, domain: string): Promise<HostingStep> {
  const base = `/api/hosting/v1/accounts/${encodeURIComponent(c.account)}/websites`
  const site = `${base}/${encodeURIComponent(c.website)}`
  try {
    if (domain !== c.website) {
      const list = await call<unknown>(c, 'GET', `${site}/parked-domains`)
      if (list.status === 401 || list.status === 403) return { ok: false, error: 'Hostinger did not accept the API token.' }
      const rows = (Array.isArray(list.json) ? list.json : ((list.json as { data?: unknown[] }).data ?? [])) as { domain?: string }[]
      if (!rows.some((p) => (p.domain ?? '').toLowerCase() === domain)) {
        const add = await call<unknown>(c, 'POST', `${site}/parked-domains`, { parked_domain: domain })
        if (add.status >= 400) return { ok: false, error: `Hostinger could not add ${domain}${why(add.json) ? `: ${why(add.json)}` : '.'}` }
      }
    }
    const dom = `${base}/${encodeURIComponent(domain)}`
    const st = await call<{ status?: string; data?: { status?: string } }>(c, 'GET', `${dom}/ssl/status`)
    const now = String(st.json.status ?? st.json.data?.status ?? '').toLowerCase()
    if (st.status < 400 && now === 'active') return { ok: true, state: 'active' }
    if (st.status < 400 && (now === 'installing' || now === 'waiting_for_retry')) return { ok: true, state: 'installing' }
    const setup = await call<unknown>(c, 'POST', `${dom}/ssl/setup`)
    // 422 also covers "an installation is already running".
    if (setup.status < 400 || setup.status === 422) return { ok: true, state: 'requested' }
    return { ok: false, error: `Hostinger could not start the certificate${why(setup.json) ? `: ${why(setup.json)}` : '.'}` }
  } catch {
    return { ok: false, error: 'Could not reach Hostinger.' }
  }
}
