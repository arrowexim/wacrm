// ============================================================
// YouTube for the Social app: Google sign-in with the
// youtube.upload scope (offline → refresh token), the channel's
// name, and video uploads (Shorts when the video is vertical and
// under 3 minutes).
//
// Uses the same Google Cloud OAuth client as Google Business by
// default (one login key, two redirect URIs). Until the Cloud
// project passes YouTube's API audit, YouTube locks uploads from
// it as private.
// ============================================================

import { createHmac, timingSafeEqual } from 'node:crypto'
import type { Media, NetworkResult } from './meta-publish'
import { siteUrl } from './threads'

type Fetch = typeof fetch
export const YOUTUBE_SCOPES = ['openid', 'email', 'https://www.googleapis.com/auth/youtube.upload', 'https://www.googleapis.com/auth/youtube.readonly']
export const youtubeRedirectUri = () => `${siteUrl()}/api/social/youtube/callback`
export const YT_PRIVACY = ['public', 'unlisted', 'private'] as const
export type YtPrivacy = (typeof YT_PRIVACY)[number]

function key(): Buffer {
  const k = process.env.ENCRYPTION_KEY
  if (!k) throw new Error('ENCRYPTION_KEY is not set')
  return Buffer.from(`youtube-state:${k}`, 'utf8')
}

export function makeYoutubeState(accountId: string, now = Date.now()): string {
  const body = `${accountId}.${now + 15 * 60_000}`
  return `${body}.${createHmac('sha256', key()).update(body).digest('base64url').slice(0, 32)}`
}

export function readYoutubeState(state: string, now = Date.now()): string | null {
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

export function youtubeAuthUrl(clientId: string, state: string): string {
  const u = new URL('https://accounts.google.com/o/oauth2/v2/auth')
  u.searchParams.set('client_id', clientId)
  u.searchParams.set('redirect_uri', youtubeRedirectUri())
  u.searchParams.set('response_type', 'code')
  u.searchParams.set('scope', YOUTUBE_SCOPES.join(' '))
  u.searchParams.set('access_type', 'offline')
  u.searchParams.set('prompt', 'consent select_account')
  u.searchParams.set('state', state)
  return u.toString()
}

function errorText(j: unknown, status: number): string {
  const o = (j ?? {}) as { error?: { message?: string; errors?: { reason?: string }[] } | string; error_description?: string }
  if (typeof o.error === 'object') {
    const reason = o.error.errors?.[0]?.reason
    if (reason === 'quotaExceeded' || reason === 'uploadLimitExceeded') return 'YouTube daily upload limit reached — the CRM will try again tomorrow.'
    if (reason === 'youtubeSignupRequired') return 'This Google account has no YouTube channel yet. Create one at youtube.com, then reconnect.'
    if (o.error.message) return o.error.message
  }
  return o.error_description || (typeof o.error === 'string' ? o.error : '') || `YouTube returned ${status}`
}

export async function exchangeYoutubeCode(clientId: string, secret: string, code: string, f?: Fetch) {
  const res = await (f ?? fetch)('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: youtubeRedirectUri(), client_id: clientId, client_secret: secret }),
    signal: AbortSignal.timeout(30_000),
  })
  const j = (await res.json().catch(() => ({}))) as { access_token?: string; refresh_token?: string; id_token?: string }
  if (!res.ok || !j.access_token) throw new Error(errorText(j, res.status))
  let email: string | null = null
  try {
    email = j.id_token ? ((JSON.parse(Buffer.from(j.id_token.split('.')[1], 'base64url').toString()) as { email?: string }).email ?? null) : null
  } catch {
    /* shown in Settings only */
  }
  return { access: j.access_token, refresh: j.refresh_token ?? null, email }
}

export async function youtubeChannel(token: string, f?: Fetch): Promise<{ id: string; title: string } | null> {
  const res = await (f ?? fetch)('https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true', {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(30_000),
  })
  const j = (await res.json().catch(() => ({}))) as { items?: { id: string; snippet?: { title?: string } }[] }
  if (!res.ok) throw new Error(errorText(j, res.status))
  const c = j.items?.[0]
  return c ? { id: c.id, title: c.snippet?.title ?? 'YouTube' } : null
}

/** YouTube rules: title ≤100 chars, description ≤5000 bytes, no < or >; tags from the hashtags (≤500 chars). */
export function youtubeMeta(caption: string, title?: string | null): { title: string; description: string; tags: string[] } {
  const clean = (s: string) => s.replace(/[<>]/g, '')
  const c = clean(caption.trim())
  const first = (c.split('\n').find((l) => l.trim()) ?? '').replace(/#\S+/g, '').replace(/\s{2,}/g, ' ').trim()
  const t = [...clean(title?.trim() || first || 'New video')].slice(0, 100).join('').trim()
  let description = c
  while (Buffer.byteLength(description) > 5000) description = description.slice(0, -50)
  const tags: string[] = []
  let len = 0
  for (const m of c.matchAll(/#([\p{L}\p{N}_]+)/gu)) {
    const tag = m[1]
    if (tags.includes(tag) || len + tag.length + 1 > 480) continue
    tags.push(tag)
    len += tag.length + 1
  }
  return { title: t, description, tags }
}

export interface YoutubePostOptions {
  privacy: YtPrivacy
  madeForKids: boolean
  title?: string | null
}

/** Uploads the post's video with a resumable upload (one request for the bytes). */
export async function publishYoutube(token: string, caption: string, media: Media[], opts: YoutubePostOptions, f?: Fetch): Promise<NetworkResult> {
  try {
    const video = media.find((m) => m.type === 'video')
    if (!video) return { error: 'YouTube needs a video' }
    const ff = f ?? fetch
    const file = await ff(video.url, { signal: AbortSignal.timeout(120_000) })
    if (!file.ok) return { error: `Could not read the video (${file.status})` }
    const bytes = Buffer.from(await file.arrayBuffer())
    const type = /\.webm(\?|$)/i.test(video.url) ? 'video/webm' : /\.mov(\?|$)/i.test(video.url) ? 'video/quicktime' : 'video/mp4'
    const meta = youtubeMeta(caption, opts.title)
    const init = await ff('https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Length': String(bytes.length),
        'X-Upload-Content-Type': type,
      },
      body: JSON.stringify({
        snippet: { title: meta.title, description: meta.description, tags: meta.tags, categoryId: '26' },
        status: { privacyStatus: opts.privacy, selfDeclaredMadeForKids: opts.madeForKids, embeddable: true },
      }),
      signal: AbortSignal.timeout(60_000),
    })
    if (!init.ok) return { error: errorText(await init.json().catch(() => ({})), init.status) }
    const location = init.headers.get('location')
    if (!location) return { error: 'YouTube did not start the upload' }
    const put = await ff(location, {
      method: 'PUT',
      headers: { 'Content-Type': type, 'Content-Length': String(bytes.length) },
      body: bytes,
      signal: AbortSignal.timeout(600_000),
    })
    const j = (await put.json().catch(() => ({}))) as { id?: string; status?: { privacyStatus?: string } }
    if (!put.ok || !j.id) return { error: errorText(j, put.status) }
    return { id: j.id, url: `https://youtu.be/${j.id}` }
  } catch (err) {
    return { error: err instanceof Error ? err.message : 'YouTube upload failed' }
  }
}

/** What the person chose for YouTube when writing the post (social_posts.options.youtube). */
export interface YoutubeChoice {
  privacy?: YtPrivacy
  made_for_kids?: boolean
  title?: string
}

export function cleanYoutubeChoice(v: unknown): YoutubeChoice | null {
  if (!v || typeof v !== 'object') return null
  const o = v as Record<string, unknown>
  const c: YoutubeChoice = {}
  if (typeof o.privacy === 'string' && (YT_PRIVACY as readonly string[]).includes(o.privacy)) c.privacy = o.privacy as YtPrivacy
  if (typeof o.made_for_kids === 'boolean') c.made_for_kids = o.made_for_kids
  if (typeof o.title === 'string' && o.title.trim()) c.title = o.title.trim().slice(0, 100)
  return c
}
