// ============================================================
// Pinterest for the Social app (API v5): sign-in, boards, and
// creating Pins from a photo (or 2–5 photos as a carousel).
//
// Access tokens last 30 days and refresh tokens a year; the cron
// renews access tokens before they run out.
// ============================================================

import { createHmac, timingSafeEqual } from 'node:crypto'
import type { Media, NetworkResult } from './meta-publish'
import { siteUrl } from './threads'

const API = 'https://api.pinterest.com/v5'
type Fetch = typeof fetch

export const PINTEREST_SCOPES = ['boards:read', 'boards:write', 'pins:read', 'pins:write', 'user_accounts:read']
export const pinterestRedirectUri = () => `${siteUrl()}/api/social/pinterest/callback`

/* ------------------------------------------------------------ OAuth state */

function key(): Buffer {
  const k = process.env.ENCRYPTION_KEY
  if (!k) throw new Error('ENCRYPTION_KEY is not set')
  return Buffer.from(`pinterest-state:${k}`, 'utf8')
}

export function makePinterestState(accountId: string, now = Date.now()): string {
  const body = `${accountId}.${now + 15 * 60_000}`
  return `${body}.${createHmac('sha256', key()).update(body).digest('base64url').slice(0, 32)}`
}

export function readPinterestState(state: string, now = Date.now()): string | null {
  const parts = state.split('.')
  if (parts.length !== 3) return null
  const [accountId, exp, sig] = parts
  const want = createHmac('sha256', key()).update(`${accountId}.${exp}`).digest('base64url').slice(0, 32)
  const a = Buffer.from(sig)
  const b = Buffer.from(want)
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null
  if (!(Number(exp) > now) || !/^[0-9a-f-]{36}$/i.test(accountId)) return null
  return accountId
}

export function pinterestAuthUrl(appId: string, state: string): string {
  const u = new URL('https://www.pinterest.com/oauth/')
  u.searchParams.set('client_id', appId)
  u.searchParams.set('redirect_uri', pinterestRedirectUri())
  u.searchParams.set('response_type', 'code')
  u.searchParams.set('scope', PINTEREST_SCOPES.join(','))
  u.searchParams.set('state', state)
  return u.toString()
}

/* ------------------------------------------------------------ API calls */

function errorText(j: unknown, status: number): string {
  const o = (j ?? {}) as { message?: string; error_description?: string; error?: string }
  return o.message || o.error_description || o.error || `Pinterest returned ${status}`
}

async function api<T>(path: string, token: string, init: { method?: string; body?: unknown; f?: Fetch } = {}): Promise<T> {
  const f = init.f ?? fetch
  const res = await f(`${API}${path}`, {
    method: init.method ?? 'GET',
    headers: { Authorization: `Bearer ${token}`, ...(init.body ? { 'Content-Type': 'application/json' } : {}) },
    body: init.body ? JSON.stringify(init.body) : undefined,
    signal: AbortSignal.timeout(60_000),
  })
  const j = (await res.json().catch(() => ({}))) as T
  if (!res.ok) throw new Error(errorText(j, res.status))
  return j
}

export interface PinterestToken {
  token: string
  refresh: string | null
  expiresAt: string
  refreshExpiresAt: string | null
}

async function tokenCall(appId: string, secret: string, params: Record<string, string>, f?: Fetch): Promise<PinterestToken> {
  const ff = f ?? fetch
  const res = await ff(`${API}/oauth/token`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${Buffer.from(`${appId}:${secret}`).toString('base64')}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams(params),
    signal: AbortSignal.timeout(30_000),
  })
  const j = (await res.json().catch(() => ({}))) as {
    access_token?: string
    refresh_token?: string
    expires_in?: number
    refresh_token_expires_in?: number
  }
  if (!res.ok || !j.access_token) throw new Error(errorText(j, res.status))
  const now = Date.now()
  return {
    token: j.access_token,
    refresh: j.refresh_token ?? null,
    expiresAt: new Date(now + (j.expires_in ?? 30 * 864e2) * 1000).toISOString(),
    refreshExpiresAt: j.refresh_token_expires_in ? new Date(now + j.refresh_token_expires_in * 1000).toISOString() : null,
  }
}

export function exchangePinterestCode(appId: string, secret: string, code: string, f?: Fetch): Promise<PinterestToken> {
  return tokenCall(appId, secret, { grant_type: 'authorization_code', code, redirect_uri: pinterestRedirectUri() }, f)
}

export function refreshPinterestToken(appId: string, secret: string, refresh: string, f?: Fetch): Promise<PinterestToken> {
  return tokenCall(appId, secret, { grant_type: 'refresh_token', refresh_token: refresh }, f)
}

export async function pinterestUser(token: string, f?: Fetch): Promise<{ username: string }> {
  const j = await api<{ username?: string }>('/user_account', token, { f })
  return { username: j.username ?? 'pinterest' }
}

export async function pinterestBoards(token: string, f?: Fetch): Promise<{ id: string; name: string }[]> {
  const j = await api<{ items?: { id: string; name: string }[] }>('/boards?page_size=100', token, { f })
  return (j.items ?? []).map((b) => ({ id: b.id, name: b.name }))
}

export async function createPinterestBoard(token: string, name: string, f?: Fetch): Promise<{ id: string; name: string }> {
  const j = await api<{ id: string; name: string }>('/boards', token, { method: 'POST', body: { name: name.slice(0, 50), privacy: 'PUBLIC' }, f })
  return { id: j.id, name: j.name }
}

/** Title = first line (100 chars); description = the rest (800 chars); link = first https URL. */
export function pinText(caption: string, defaultLink?: string | null): { title: string; description: string; link: string | null } {
  const lines = caption.trim().split('\n').map((l) => l.trim())
  const first = lines.find(Boolean) ?? ''
  const title = first.replace(/#\S+/g, '').trim().slice(0, 100)
  const description = caption.trim().slice(0, 800)
  const link = caption.match(/https:\/\/[^\s)]+/)?.[0] ?? defaultLink ?? null
  return { title, description, link }
}

/** One photo → a Pin; 2–5 photos → a carousel Pin. Pinterest needs a photo. */
export async function publishPinterest(
  token: string,
  boardId: string,
  caption: string,
  media: Media[],
  defaultLink?: string | null,
  f?: Fetch,
): Promise<NetworkResult> {
  try {
    const photos = media.filter((m) => m.type === 'image').slice(0, 5)
    if (!photos.length) return { error: 'Pinterest needs a photo' }
    const { title, description, link } = pinText(caption, defaultLink)
    const media_source =
      photos.length === 1
        ? { source_type: 'image_url', url: photos[0].url }
        : { source_type: 'multiple_image_urls', items: photos.map((p) => ({ url: p.url, title: title.slice(0, 100) })) }
    const pin = await api<{ id: string }>('/pins', token, {
      method: 'POST',
      body: { board_id: boardId, title, description, alt_text: title.slice(0, 500), ...(link ? { link } : {}), media_source },
      f,
    })
    return { id: pin.id, url: `https://www.pinterest.com/pin/${pin.id}/` }
  } catch (err) {
    return { error: err instanceof Error ? err.message : 'Pinterest post failed' }
  }
}
