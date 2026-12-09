// ============================================================
// Google Business Profile for the Social app: Google sign-in
// (offline access → refresh token), the business's locations, and
// "What's new" posts with a photo and a Learn more button.
//
// Needs a Google Cloud project with the My Business Account
// Management, My Business Business Information and Google My
// Business APIs enabled, and Business Profile API access granted
// by Google (request form).
// ============================================================

import { createHmac, timingSafeEqual } from 'node:crypto'
import type { Media, NetworkResult } from './meta-publish'
import { siteUrl } from './threads'

type Fetch = typeof fetch
export const GOOGLE_SCOPE = 'https://www.googleapis.com/auth/business.manage'
export const googleRedirectUri = () => `${siteUrl()}/api/social/google/callback`

/* ------------------------------------------------------------ OAuth state */

function key(): Buffer {
  const k = process.env.ENCRYPTION_KEY
  if (!k) throw new Error('ENCRYPTION_KEY is not set')
  return Buffer.from(`google-gbp-state:${k}`, 'utf8')
}

export function makeGoogleState(accountId: string, now = Date.now()): string {
  const body = `${accountId}.${now + 15 * 60_000}`
  return `${body}.${createHmac('sha256', key()).update(body).digest('base64url').slice(0, 32)}`
}

export function readGoogleState(state: string, now = Date.now()): string | null {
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

export function googleAuthUrl(clientId: string, state: string): string {
  const u = new URL('https://accounts.google.com/o/oauth2/v2/auth')
  u.searchParams.set('client_id', clientId)
  u.searchParams.set('redirect_uri', googleRedirectUri())
  u.searchParams.set('response_type', 'code')
  u.searchParams.set('scope', `openid email ${GOOGLE_SCOPE}`)
  u.searchParams.set('access_type', 'offline')
  u.searchParams.set('prompt', 'consent')
  u.searchParams.set('include_granted_scopes', 'true')
  u.searchParams.set('state', state)
  return u.toString()
}

/* ------------------------------------------------------------ API calls */

function errorText(j: unknown, status: number): string {
  const o = (j ?? {}) as { error?: { message?: string } | string; error_description?: string }
  if (typeof o.error === 'object' && o.error?.message) return o.error.message
  return o.error_description || (typeof o.error === 'string' ? o.error : '') || `Google returned ${status}`
}

async function tokenCall(params: Record<string, string>, f?: Fetch): Promise<{ access: string; refresh: string | null; idToken: string | null }> {
  const ff = f ?? fetch
  const res = await ff('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(params),
    signal: AbortSignal.timeout(30_000),
  })
  const j = (await res.json().catch(() => ({}))) as { access_token?: string; refresh_token?: string; id_token?: string }
  if (!res.ok || !j.access_token) throw new Error(errorText(j, res.status))
  return { access: j.access_token, refresh: j.refresh_token ?? null, idToken: j.id_token ?? null }
}

export async function exchangeGoogleCode(clientId: string, secret: string, code: string, f?: Fetch) {
  const t = await tokenCall({ grant_type: 'authorization_code', code, redirect_uri: googleRedirectUri(), client_id: clientId, client_secret: secret }, f)
  let email: string | null = null
  if (t.idToken) {
    try {
      email = (JSON.parse(Buffer.from(t.idToken.split('.')[1], 'base64url').toString()) as { email?: string }).email ?? null
    } catch {
      /* the e-mail is only shown in Settings */
    }
  }
  return { ...t, email }
}

/** A fresh 1-hour access token from the stored refresh token. */
export async function googleAccessToken(clientId: string, secret: string, refresh: string, f?: Fetch): Promise<string> {
  return (await tokenCall({ grant_type: 'refresh_token', refresh_token: refresh, client_id: clientId, client_secret: secret }, f)).access
}

async function gapi<T>(url: string, token: string, init: { method?: string; body?: unknown; f?: Fetch } = {}): Promise<T> {
  const f = init.f ?? fetch
  const res = await f(url, {
    method: init.method ?? 'GET',
    headers: { Authorization: `Bearer ${token}`, ...(init.body ? { 'Content-Type': 'application/json' } : {}) },
    body: init.body ? JSON.stringify(init.body) : undefined,
    signal: AbortSignal.timeout(60_000),
  })
  const j = (await res.json().catch(() => ({}))) as T
  if (!res.ok) throw new Error(errorText(j, res.status))
  return j
}

export interface GbpLocation {
  account: string // accounts/123
  name: string // locations/456
  title: string
}

/** Every location the signed-in Google account manages. */
export async function googleLocations(token: string, f?: Fetch): Promise<GbpLocation[]> {
  const acc = await gapi<{ accounts?: { name: string }[] }>('https://mybusinessaccountmanagement.googleapis.com/v1/accounts', token, { f })
  const out: GbpLocation[] = []
  for (const a of acc.accounts ?? []) {
    const locs = await gapi<{ locations?: { name: string; title?: string }[] }>(
      `https://mybusinessbusinessinformation.googleapis.com/v1/${a.name}/locations?readMask=name,title&pageSize=100`,
      token,
      { f },
    )
    for (const l of locs.locations ?? []) out.push({ account: a.name, name: l.name, title: l.title ?? l.name })
  }
  return out
}

/**
 * Google posts allow 1,500 characters and reject phone numbers in the
 * text; hashtags do nothing there, so both are taken out.
 */
export function googlePostText(caption: string): string {
  return caption
    .replace(/(?:\+?\d[\d\s().-]{7,}\d)/g, '')
    .replace(/(^|\s)#[\p{L}\p{N}_]+/gu, '')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, 1500)
}

export async function publishGoogle(
  token: string,
  account: string,
  location: string,
  caption: string,
  media: Media[],
  defaultLink?: string | null,
  f?: Fetch,
): Promise<NetworkResult> {
  try {
    const summary = googlePostText(caption)
    const photo = media.find((m) => m.type === 'image')
    if (!summary && !photo) return { error: 'Write something or add a photo' }
    const link = caption.match(/https:\/\/[^\s)]+/)?.[0] ?? defaultLink ?? null
    const locId = location.split('/').pop()
    const r = await gapi<{ name?: string; searchUrl?: string }>(`https://mybusiness.googleapis.com/v4/${account}/locations/${locId}/localPosts`, token, {
      method: 'POST',
      body: {
        languageCode: 'en',
        topicType: 'STANDARD',
        summary,
        ...(photo ? { media: [{ mediaFormat: 'PHOTO', sourceUrl: photo.url }] } : {}),
        ...(link ? { callToAction: { actionType: 'LEARN_MORE', url: link } } : {}),
      },
      f,
    })
    return { id: r.name ?? 'posted', url: r.searchUrl }
  } catch (err) {
    return { error: err instanceof Error ? err.message : 'Google Business post failed' }
  }
}
