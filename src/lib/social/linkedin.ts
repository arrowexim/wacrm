// ============================================================
// LinkedIn for the Social app: sign-in (OAuth 2.0, 3-legged),
// posting text and photos as the member or as a company Page,
// and token renewal.
//
//   Member posts need the "Share on LinkedIn" and "Sign In with
//   LinkedIn using OpenID Connect" products on the LinkedIn app.
//   Company Page posts need the "Community Management API" product,
//   which LinkedIn approves separately.
// ============================================================

import { createHmac, timingSafeEqual } from 'node:crypto'
import type { Media, NetworkResult } from './meta-publish'
import { siteUrl } from './threads'

const API = 'https://api.linkedin.com'
type Fetch = typeof fetch

export const LINKEDIN_MEMBER_SCOPES = ['openid', 'profile', 'w_member_social']
export const LINKEDIN_ORG_SCOPES = ['w_organization_social', 'r_organization_social', 'rw_organization_admin']
export const LINKEDIN_TEXT_LIMIT = 3000

/** LinkedIn's REST API is versioned by month (YYYYMM); each lasts about a year. */
export function linkedinVersion(): string {
  return process.env.LINKEDIN_API_VERSION?.trim() || '202610'
}

export const linkedinRedirectUri = () => `${siteUrl()}/api/social/linkedin/callback`

/* ------------------------------------------------------------ OAuth state */

function key(): Buffer {
  const k = process.env.ENCRYPTION_KEY
  if (!k) throw new Error('ENCRYPTION_KEY is not set')
  return Buffer.from(`linkedin-state:${k}`, 'utf8')
}

/** Signed state: account, whether company scopes were asked for, expiry. */
export function makeLinkedinState(accountId: string, org: boolean, now = Date.now()): string {
  const body = `${accountId}.${org ? 1 : 0}.${now + 15 * 60_000}`
  return `${body}.${createHmac('sha256', key()).update(body).digest('base64url').slice(0, 32)}`
}

export function readLinkedinState(state: string, now = Date.now()): { accountId: string; org: boolean } | null {
  const parts = state.split('.')
  if (parts.length !== 4) return null
  const [accountId, org, exp, sig] = parts
  const want = createHmac('sha256', key()).update(`${accountId}.${org}.${exp}`).digest('base64url').slice(0, 32)
  const a = Buffer.from(sig)
  const b = Buffer.from(want)
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null
  if (!(Number(exp) > now) || !/^[0-9a-f-]{36}$/i.test(accountId)) return null
  return { accountId, org: org === '1' }
}

export function linkedinAuthUrl(clientId: string, state: string, org: boolean): string {
  const u = new URL('https://www.linkedin.com/oauth/v2/authorization')
  u.searchParams.set('response_type', 'code')
  u.searchParams.set('client_id', clientId)
  u.searchParams.set('redirect_uri', linkedinRedirectUri())
  u.searchParams.set('state', state)
  u.searchParams.set('scope', [...LINKEDIN_MEMBER_SCOPES, ...(org ? LINKEDIN_ORG_SCOPES : [])].join(' '))
  return u.toString()
}

/* ------------------------------------------------------------ API calls */

function errorText(j: unknown, status: number): string {
  const o = (j ?? {}) as { message?: string; error_description?: string; error?: string }
  return o.message || o.error_description || o.error || `LinkedIn returned ${status}`
}

async function rest<T>(path: string, token: string, init: { method?: string; body?: unknown; f?: Fetch } = {}): Promise<{ data: T; headers: Headers }> {
  const f = init.f ?? fetch
  const res = await f(`${API}${path}`, {
    method: init.method ?? 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
      'LinkedIn-Version': linkedinVersion(),
      'X-Restli-Protocol-Version': '2.0.0',
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: init.body ? JSON.stringify(init.body) : undefined,
    signal: AbortSignal.timeout(60_000),
  })
  const text = await res.text()
  let data: unknown = {}
  try {
    data = text ? JSON.parse(text) : {}
  } catch {
    /* empty or non-JSON body */
  }
  if (!res.ok) throw new Error(errorText(data, res.status))
  return { data: data as T, headers: res.headers }
}

export interface LinkedinToken {
  token: string
  refresh: string | null
  expiresAt: string
  scopes: string
}

async function tokenCall(params: Record<string, string>, f?: Fetch): Promise<LinkedinToken> {
  const ff = f ?? fetch
  const res = await ff('https://www.linkedin.com/oauth/v2/accessToken', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(params),
    signal: AbortSignal.timeout(30_000),
  })
  const j = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; refresh_token?: string; scope?: string }
  if (!res.ok || !j.access_token) throw new Error(errorText(j, res.status))
  return {
    token: j.access_token,
    refresh: j.refresh_token ?? null,
    expiresAt: new Date(Date.now() + (j.expires_in ?? 60 * 864e2) * 1000).toISOString(),
    scopes: j.scope ?? '',
  }
}

export function exchangeLinkedinCode(clientId: string, secret: string, code: string, f?: Fetch): Promise<LinkedinToken> {
  return tokenCall({ grant_type: 'authorization_code', code, redirect_uri: linkedinRedirectUri(), client_id: clientId, client_secret: secret }, f)
}

export function refreshLinkedinToken(clientId: string, secret: string, refresh: string, f?: Fetch): Promise<LinkedinToken> {
  return tokenCall({ grant_type: 'refresh_token', refresh_token: refresh, client_id: clientId, client_secret: secret }, f)
}

/** The signed-in member: urn:li:person:<sub> and name. */
export async function linkedinMember(token: string, f?: Fetch): Promise<{ urn: string; name: string }> {
  const ff = f ?? fetch
  const res = await ff(`${API}/v2/userinfo`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(30_000) })
  const j = (await res.json().catch(() => ({}))) as { sub?: string; name?: string }
  if (!res.ok || !j.sub) throw new Error(errorText(j, res.status))
  return { urn: `urn:li:person:${j.sub}`, name: j.name ?? 'LinkedIn member' }
}

/** Company Pages this member administers (needs rw_organization_admin). */
export async function linkedinOrganizations(token: string, f?: Fetch): Promise<{ urn: string; name: string }[]> {
  const acl = await rest<{ elements?: { organization: string }[] }>(
    '/rest/organizationAcls?q=roleAssignee&role=ADMINISTRATOR&state=APPROVED&count=50',
    token,
    { f },
  )
  const out: { urn: string; name: string }[] = []
  for (const e of acl.data.elements ?? []) {
    const id = e.organization.split(':').pop()
    let name = e.organization
    try {
      name = (await rest<{ localizedName?: string }>(`/rest/organizations/${id}`, token, { f })).data.localizedName ?? name
    } catch {
      /* name is a nice-to-have */
    }
    out.push({ urn: e.organization, name })
  }
  return out
}

/** Upload one photo by URL; returns its urn:li:image. */
async function uploadImage(token: string, owner: string, url: string, f?: Fetch): Promise<string> {
  const ff = f ?? fetch
  const init = await rest<{ value: { uploadUrl: string; image: string } }>('/rest/images?action=initializeUpload', token, {
    method: 'POST',
    body: { initializeUploadRequest: { owner } },
    f,
  })
  const img = await ff(url, { signal: AbortSignal.timeout(30_000) })
  if (!img.ok) throw new Error(`Could not download the photo (${img.status})`)
  const bytes = await img.arrayBuffer()
  const put = await ff(init.data.value.uploadUrl, { method: 'PUT', headers: { Authorization: `Bearer ${token}` }, body: bytes, signal: AbortSignal.timeout(60_000) })
  if (!put.ok) throw new Error(`LinkedIn did not accept the photo (${put.status})`)
  return init.data.value.image
}

/**
 * LinkedIn's "little text" format: reserved characters must be escaped
 * or the post fails; #tags become real hashtags.
 */
export function linkedinText(caption: string): string {
  let t = caption.trim()
  if (t.length > LINKEDIN_TEXT_LIMIT - 200) t = `${t.slice(0, LINKEDIN_TEXT_LIMIT - 201).trimEnd()}…`
  const tags: string[] = []
  t = t.replace(/#([\p{L}\p{N}_]+)/gu, (_m, w: string) => `\u0000${tags.push(w) - 1}\u0000`)
  t = t.replace(/[\\|{}@\[\]()<>#*_~]/g, (c) => `\\${c}`)
  return t.replace(/\u0000(\d+)\u0000/g, (_m, i: string) => `{hashtag|\\#|${tags[Number(i)].replace(/_/g, '\\_')}}`)
}

/** Post text with up to 20 photos, as a member or a company Page. */
export async function publishLinkedin(author: string, token: string, caption: string, media: Media[], f?: Fetch): Promise<NetworkResult> {
  try {
    const photos = media.filter((m) => m.type === 'image').slice(0, 20)
    if (media.some((m) => m.type === 'video') && !photos.length) return { error: 'LinkedIn video posts are not supported yet — add a photo' }
    const commentary = linkedinText(caption)
    if (!commentary && !photos.length) return { error: 'Write something or add a photo' }
    const ids: string[] = []
    for (const p of photos) ids.push(await uploadImage(token, author, p.url, f))
    const content = ids.length === 1 ? { media: { id: ids[0] } } : ids.length > 1 ? { multiImage: { images: ids.map((id) => ({ id })) } } : undefined
    const r = await rest('/rest/posts', token, {
      method: 'POST',
      body: {
        author,
        commentary,
        visibility: 'PUBLIC',
        distribution: { feedDistribution: 'MAIN_FEED', targetEntities: [], thirdPartyDistributionChannels: [] },
        lifecycleState: 'PUBLISHED',
        isReshareDisabledByAuthor: false,
        ...(content ? { content } : {}),
      },
      f,
    })
    const id = r.headers.get('x-restli-id') ?? r.headers.get('x-linkedin-id') ?? ''
    return { id: id || 'posted', url: id ? `https://www.linkedin.com/feed/update/${id}/` : undefined }
  } catch (err) {
    return { error: err instanceof Error ? err.message : 'LinkedIn post failed' }
  }
}
