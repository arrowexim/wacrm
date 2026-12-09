// ============================================================
// Threads (Meta) for the Social app: sign-in, long-lived tokens and
// publishing text, photo, video and carousel posts.
//
// Threads has its own login and its own app ID/secret (shown in the
// Meta app under Use cases → Threads → Settings). Tokens last 60 days
// and are refreshed by the cron before they expire.
// ============================================================

import { createHmac, timingSafeEqual } from 'node:crypto'
import type { Media, NetworkResult } from './meta-publish'

const GRAPH = 'https://graph.threads.net'
export const THREADS_SCOPES = ['threads_basic', 'threads_content_publish', 'threads_manage_replies', 'threads_read_replies', 'threads_manage_insights']
export const THREADS_TEXT_LIMIT = 500

type Fetch = typeof fetch

export function siteUrl(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL || 'https://crm.arrowexim.com').replace(/\/$/, '')
}
export const threadsRedirectUri = () => `${siteUrl()}/api/social/threads/callback`
export const threadsMetaCallbackUrl = () => `${siteUrl()}/api/social/threads/meta-callback`

/* ------------------------------------------------------------ OAuth state */

function key(): Buffer {
  const k = process.env.ENCRYPTION_KEY
  if (!k) throw new Error('ENCRYPTION_KEY is not set')
  return Buffer.from(`threads-state:${k}`, 'utf8')
}

/** Signed state for the Threads sign-in: account + expiry (15 min). */
export function makeState(accountId: string, now = Date.now()): string {
  const body = `${accountId}.${now + 15 * 60_000}`
  return `${body}.${createHmac('sha256', key()).update(body).digest('base64url').slice(0, 32)}`
}

export function readState(state: string, now = Date.now()): string | null {
  const parts = state.split('.')
  if (parts.length !== 3) return null
  const [accountId, exp, sig] = parts
  const want = createHmac('sha256', key()).update(`${accountId}.${exp}`).digest('base64url').slice(0, 32)
  const a = Buffer.from(sig)
  const b = Buffer.from(want)
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null
  if (!(Number(exp) > now)) return null
  return /^[0-9a-f-]{36}$/i.test(accountId) ? accountId : null
}

export function threadsAuthUrl(appId: string, state: string): string {
  const u = new URL('https://threads.net/oauth/authorize')
  u.searchParams.set('client_id', appId)
  u.searchParams.set('redirect_uri', threadsRedirectUri())
  u.searchParams.set('scope', THREADS_SCOPES.join(','))
  u.searchParams.set('response_type', 'code')
  u.searchParams.set('state', state)
  return u.toString()
}

/* ------------------------------------------------------------ API calls */

async function call<T>(path: string, token: string | null, opts: { method?: 'GET' | 'POST'; params?: Record<string, string>; f?: Fetch } = {}): Promise<T> {
  const f = opts.f ?? fetch
  const method = opts.method ?? 'GET'
  const url = new URL(`${GRAPH}/${path.replace(/^\//, '')}`)
  const params = { ...(opts.params ?? {}), ...(token ? { access_token: token } : {}) }
  let body: URLSearchParams | undefined
  if (method === 'GET') for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v)
  else body = new URLSearchParams(params)
  const res = await f(url, { method, body, signal: AbortSignal.timeout(60_000) })
  const j = (await res.json().catch(() => ({}))) as T & { error?: { message?: string; error_user_msg?: string } | string; error_message?: string }
  if (!res.ok || j.error) {
    const e = j.error
    throw new Error((typeof e === 'string' ? j.error_message || e : e?.error_user_msg || e?.message) || `Threads returned ${res.status}`)
  }
  return j
}

export interface ThreadsToken {
  token: string
  userId: string
  expiresAt: string
}

/** Code from the sign-in → long-lived (60-day) token + profile. */
export async function exchangeCode(appId: string, secret: string, code: string, f?: Fetch): Promise<ThreadsToken & { username: string | null }> {
  const short = await call<{ access_token: string; user_id: string | number }>('oauth/access_token', null, {
    method: 'POST',
    params: { client_id: appId, client_secret: secret, grant_type: 'authorization_code', redirect_uri: threadsRedirectUri(), code },
    f,
  })
  const long = await call<{ access_token: string; expires_in?: number }>('access_token', null, {
    params: { grant_type: 'th_exchange_token', client_secret: secret, access_token: short.access_token },
    f,
  })
  const me = await call<{ id: string; username?: string }>('v1.0/me', long.access_token, { params: { fields: 'id,username' }, f })
  return {
    token: long.access_token,
    userId: String(me.id ?? short.user_id),
    username: me.username ?? null,
    expiresAt: new Date(Date.now() + (long.expires_in ?? 60 * 864e2) * 1000).toISOString(),
  }
}

/** Extend a long-lived token for another 60 days. */
export async function refreshToken(token: string, f?: Fetch): Promise<{ token: string; expiresAt: string }> {
  const r = await call<{ access_token: string; expires_in?: number }>('refresh_access_token', null, {
    params: { grant_type: 'th_refresh_token', access_token: token },
    f,
  })
  return { token: r.access_token, expiresAt: new Date(Date.now() + (r.expires_in ?? 60 * 864e2) * 1000).toISOString() }
}

/** Threads allows 500 characters: drop the hashtag block, then trim. */
export function threadsText(caption: string): string {
  let t = caption.trim()
  if (t.length <= THREADS_TEXT_LIMIT) return t
  const lines = t.split('\n')
  while (lines.length > 1 && /^\s*(#\S+\s*)+$/.test(lines[lines.length - 1])) lines.pop()
  t = lines.join('\n').trim()
  // Threads turns only one hashtag into a topic: keep the first one.
  const firstTag = caption.match(/#[\p{L}\p{N}_]+/u)?.[0]
  if (firstTag && !t.includes(firstTag) && t.length + firstTag.length + 1 <= THREADS_TEXT_LIMIT) t = `${t}\n${firstTag}`
  if (t.length <= THREADS_TEXT_LIMIT) return t
  const cut = t.slice(0, THREADS_TEXT_LIMIT - 1)
  const at = Math.max(cut.lastIndexOf('\n'), cut.lastIndexOf('. '), cut.lastIndexOf(' '))
  return `${cut.slice(0, at > 300 ? at : cut.length).trimEnd()}…`
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

async function waitReady(container: string, token: string, f?: Fetch, tries = 10): Promise<'FINISHED' | 'ERROR' | 'WAIT'> {
  for (let i = 0; i < tries; i++) {
    const s = await call<{ status?: string }>(`v1.0/${container}`, token, { params: { fields: 'status,error_message' }, f })
    if (s.status === 'FINISHED' || s.status === 'PUBLISHED') return 'FINISHED'
    if (s.status === 'ERROR' || s.status === 'EXPIRED') return 'ERROR'
    if (i < tries - 1) await sleep(4000)
  }
  return 'WAIT'
}

async function finish(userId: string, token: string, container: string, f?: Fetch): Promise<NetworkResult> {
  const r = await call<{ id: string }>(`v1.0/${userId}/threads_publish`, token, { method: 'POST', params: { creation_id: container }, f })
  let url: string | undefined
  try {
    url = (await call<{ permalink?: string }>(`v1.0/${r.id}`, token, { params: { fields: 'permalink' }, f })).permalink
  } catch {
    /* the link is a nice-to-have */
  }
  return { id: r.id, url }
}

export async function publishThreads(userId: string, token: string, caption: string, media: Media[], f?: Fetch, waitTries = 10): Promise<NetworkResult> {
  try {
    const text = threadsText(caption)
    if (!text && !media.length) return { error: 'Write something or add a photo' }
    const create = (params: Record<string, string>) => call<{ id: string }>(`v1.0/${userId}/threads`, token, { method: 'POST', params, f }).then((r) => r.id)
    const item = (m: Media): Record<string, string> => (m.type === 'video' ? { media_type: 'VIDEO', video_url: m.url } : { media_type: 'IMAGE', image_url: m.url })
    let container: string
    if (!media.length) container = await create({ media_type: 'TEXT', text })
    else if (media.length === 1) container = await create({ ...item(media[0]), ...(text ? { text } : {}) })
    else {
      const children: string[] = []
      for (const m of media.slice(0, 20)) children.push(await create({ ...item(m), is_carousel_item: 'true' }))
      for (const c of children) if ((await waitReady(c, token, f, waitTries)) === 'ERROR') return { error: 'Threads could not process a photo or video' }
      container = await create({ media_type: 'CAROUSEL', children: children.join(','), ...(text ? { text } : {}) })
    }
    const state = await waitReady(container, token, f, media.some((m) => m.type === 'video') ? waitTries : 5)
    if (state === 'ERROR') return { error: 'Threads could not process this media (check size and format)' }
    if (state === 'WAIT') return { pending: container }
    return await finish(userId, token, container, f)
  } catch (err) {
    return { error: err instanceof Error ? err.message : 'Threads post failed' }
  }
}

/** Continue a Threads post whose video was still processing. */
export async function resumeThreads(userId: string, token: string, container: string, f?: Fetch): Promise<NetworkResult> {
  try {
    const state = await waitReady(container, token, f, 3)
    if (state === 'ERROR') return { error: 'Threads could not process this video' }
    if (state === 'WAIT') return { pending: container }
    return await finish(userId, token, container, f)
  } catch (err) {
    return { error: err instanceof Error ? err.message : 'Threads post failed' }
  }
}
