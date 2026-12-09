// ============================================================
// TikTok for the Social app (Content Posting API v2).
//
// Sign-in: Login Kit with user.info.basic, video.publish and
// video.upload. Access tokens last 24 hours and refresh tokens a
// year, so posting always refreshes first.
//
// Two ways to post, chosen per business in Settings:
//  - inbox  (default): the video/photos land in the TikTok app's
//            inbox and the owner taps Post. Works before TikTok
//            audits the app.
//  - direct: posted straight to the profile. Until TikTok audits
//            the app, direct posts only work for a private account
//            and are visible to the owner only.
//
// Videos are sent as a file upload (no domain check needed).
// Photos must be pulled by TikTok from a verified URL prefix, so
// they are served through this CRM's own /api/social/tiktok/m/.
// ============================================================

import { createHmac, timingSafeEqual } from 'node:crypto'
import type { Media, NetworkResult } from './meta-publish'
import { siteUrl } from './threads'

const API = 'https://open.tiktokapis.com/v2'
type Fetch = typeof fetch

export const TIKTOK_SCOPES = ['user.info.basic', 'video.publish', 'video.upload']
export const tiktokRedirectUri = () => `${siteUrl()}/api/social/tiktok/callback`
export const tiktokMediaPrefix = () => `${siteUrl()}/api/social/tiktok/m/`
export type TiktokMode = 'inbox' | 'direct'
export const PRIVACY = ['PUBLIC_TO_EVERYONE', 'MUTUAL_FOLLOW_FRIENDS', 'FOLLOWER_OF_CREATOR', 'SELF_ONLY'] as const

/* ------------------------------------------------------------ signing */

function key(kind: string): Buffer {
  const k = process.env.ENCRYPTION_KEY
  if (!k) throw new Error('ENCRYPTION_KEY is not set')
  return Buffer.from(`tiktok-${kind}:${k}`, 'utf8')
}
const sign = (kind: string, body: string) => createHmac('sha256', key(kind)).update(body).digest('base64url').slice(0, 32)
const same = (a: string, b: string) => {
  const x = Buffer.from(a)
  const y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}

export function makeTiktokState(accountId: string, now = Date.now()): string {
  const body = `${accountId}.${now + 15 * 60_000}`
  return `${body}.${sign('state', body)}`
}

export function readTiktokState(state: string, now = Date.now()): string | null {
  const parts = state.split('.')
  if (parts.length !== 3) return null
  const [accountId, exp, sig] = parts
  if (!same(sig, sign('state', `${accountId}.${exp}`))) return null
  if (!(Number(exp) > now) || !/^[0-9a-f-]{36}$/i.test(accountId)) return null
  return accountId
}

/** A public link on this CRM that serves one photo to TikTok for 2 days. */
export function tiktokMediaUrl(url: string, now = Date.now()): string {
  const body = `${Buffer.from(url).toString('base64url')}.${now + 2 * 864e5}`
  return `${tiktokMediaPrefix()}${body}.${sign('media', body)}.jpg`
}

export function readTiktokMediaToken(token: string, now = Date.now()): string | null {
  const parts = token.replace(/\.jpg$/, '').split('.')
  if (parts.length !== 3) return null
  const [b, exp, sig] = parts
  if (!same(sig, sign('media', `${b}.${exp}`)) || !(Number(exp) > now)) return null
  const url = Buffer.from(b, 'base64url').toString('utf8')
  return /^https:\/\//.test(url) ? url : null
}

export function tiktokAuthUrl(clientKey: string, state: string): string {
  const u = new URL('https://www.tiktok.com/v2/auth/authorize/')
  u.searchParams.set('client_key', clientKey)
  u.searchParams.set('scope', TIKTOK_SCOPES.join(','))
  u.searchParams.set('response_type', 'code')
  u.searchParams.set('redirect_uri', tiktokRedirectUri())
  u.searchParams.set('state', state)
  return u.toString()
}

/* ------------------------------------------------------------ tokens */

export interface TiktokToken {
  token: string
  refresh: string | null
  openId: string | null
  expiresAt: string
  refreshExpiresAt: string | null
}

function errText(j: unknown, status: number): string {
  const o = (j ?? {}) as { error?: { code?: string; message?: string } | string; error_description?: string; message?: string }
  if (o.error && typeof o.error === 'object') return o.error.message || o.error.code || `TikTok returned ${status}`
  return o.error_description || (typeof o.error === 'string' ? o.error : '') || o.message || `TikTok returned ${status}`
}

async function tokenCall(clientKey: string, secret: string, params: Record<string, string>, f?: Fetch): Promise<TiktokToken> {
  const res = await (f ?? fetch)(`${API}/oauth/token/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_key: clientKey, client_secret: secret, ...params }),
    signal: AbortSignal.timeout(30_000),
  })
  const j = (await res.json().catch(() => ({}))) as {
    access_token?: string
    refresh_token?: string
    open_id?: string
    expires_in?: number
    refresh_expires_in?: number
  }
  if (!res.ok || !j.access_token) throw new Error(errText(j, res.status))
  const now = Date.now()
  return {
    token: j.access_token,
    refresh: j.refresh_token ?? null,
    openId: j.open_id ?? null,
    expiresAt: new Date(now + (j.expires_in ?? 86400) * 1000).toISOString(),
    refreshExpiresAt: j.refresh_expires_in ? new Date(now + j.refresh_expires_in * 1000).toISOString() : null,
  }
}

export const exchangeTiktokCode = (clientKey: string, secret: string, code: string, f?: Fetch) =>
  tokenCall(clientKey, secret, { code, grant_type: 'authorization_code', redirect_uri: tiktokRedirectUri() }, f)

export const refreshTiktokToken = (clientKey: string, secret: string, refresh: string, f?: Fetch) =>
  tokenCall(clientKey, secret, { grant_type: 'refresh_token', refresh_token: refresh }, f)

/* ------------------------------------------------------------ API */

async function api<T>(path: string, token: string, body?: unknown, f?: Fetch, method = 'POST'): Promise<T> {
  const res = await (f ?? fetch)(`${API}${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json; charset=UTF-8' },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(60_000),
  })
  const j = (await res.json().catch(() => ({}))) as { data?: T; error?: { code?: string; message?: string } }
  if (!res.ok || (j.error?.code && j.error.code !== 'ok')) throw new Error(friendly(j.error?.code, j.error?.message, res.status))
  return (j.data ?? {}) as T
}

function friendly(code?: string, message?: string, status?: number): string {
  switch (code) {
    case 'unaudited_client_can_only_post_to_private_accounts':
      return 'TikTok has not reviewed this app yet: direct posts need a private TikTok account. Switch TikTok to "Send to inbox" in Settings, or set your account to private.'
    case 'url_ownership_unverified':
      return 'TikTok has not verified this CRM’s photo link yet (see Social → Settings → TikTok).'
    case 'privacy_level_option_mismatch':
      return 'That TikTok audience is not allowed for this account — pick another in Settings.'
    case 'spam_risk_too_many_posts':
      return 'TikTok says this account posted too much today. Try again tomorrow.'
    case 'rate_limit_exceeded':
      return 'TikTok rate limit — the CRM will retry.'
    case 'access_token_invalid':
    case 'scope_not_authorized':
      return 'TikTok sign-in expired or is missing a permission — click Reconnect in Settings.'
  }
  if (message && /latest version/i.test(message))
    return 'TikTok says the TikTok app on your phone is too old to receive posts in its inbox. Update the TikTok app, or switch TikTok to "Post directly" in Settings.'
  return message || code || `TikTok returned ${status}`
}

export async function tiktokUser(token: string, f?: Fetch): Promise<{ openId: string | null; name: string }> {
  const res = await (f ?? fetch)(`${API}/user/info/?fields=open_id,display_name`, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(30_000),
  })
  const j = (await res.json().catch(() => ({}))) as { data?: { user?: { open_id?: string; display_name?: string } } }
  return { openId: j.data?.user?.open_id ?? null, name: j.data?.user?.display_name || 'TikTok' }
}

export interface CreatorInfo {
  creator_username?: string
  creator_nickname?: string
  privacy_level_options?: string[]
  comment_disabled?: boolean
  duet_disabled?: boolean
  stitch_disabled?: boolean
  max_video_post_duration_sec?: number
}

export const tiktokCreatorInfo = (token: string, f?: Fetch) => api<CreatorInfo>('/post/publish/creator_info/query/', token, {}, f)

/** Caption for TikTok: videos take 2,200 characters; photos take a 90-char title + 4,000-char description. */
export function tiktokText(caption: string): { video: string; title: string; description: string } {
  const c = caption.trim()
  const first = (c.split('\n').find((l) => l.trim()) ?? '').replace(/#\S+/g, '').trim()
  return { video: [...c].slice(0, 2200).join(''), title: [...first].slice(0, 90).join(''), description: [...c].slice(0, 4000).join('') }
}

/** Chunks for a file upload: one chunk up to 64 MB, else 10 MB chunks with the remainder on the last one. */
export function tiktokChunks(size: number): { chunkSize: number; count: number } {
  if (size <= 64 * 1024 * 1024) return { chunkSize: size, count: 1 }
  const chunkSize = 10 * 1024 * 1024
  return { chunkSize, count: Math.floor(size / chunkSize) }
}

export function pickPrivacy(wanted: string | null | undefined, options: string[] | undefined): string {
  const opts = options?.length ? options : ['SELF_ONLY']
  if (wanted && opts.includes(wanted)) return wanted
  return opts.includes('PUBLIC_TO_EVERYONE') ? 'PUBLIC_TO_EVERYONE' : opts[0]
}

export interface TiktokPostOptions {
  mode: TiktokMode
  privacy?: string | null
  allowComment?: boolean
  allowDuet?: boolean
  allowStitch?: boolean
  /** Promotes the creator's own business ("Your brand"). */
  brandOrganic?: boolean
  /** Paid partnership ("Branded content"). */
  brandContent?: boolean
  /** Override for tests. */
  mediaUrl?: (url: string) => string
}

/** What the person chose for TikTok when writing the post (stored in social_posts.options.tiktok). */
export interface TiktokChoice {
  mode?: TiktokMode
  privacy?: string
  allow_comment?: boolean
  allow_duet?: boolean
  allow_stitch?: boolean
  commercial?: boolean
  brand_organic?: boolean
  brand_content?: boolean
}

export function cleanTiktokChoice(v: unknown): TiktokChoice | null {
  if (!v || typeof v !== 'object') return null
  const o = v as Record<string, unknown>
  const c: TiktokChoice = {}
  if (o.mode === 'inbox' || o.mode === 'direct') c.mode = o.mode
  if (typeof o.privacy === 'string' && (PRIVACY as readonly string[]).includes(o.privacy)) c.privacy = o.privacy
  for (const k of ['allow_comment', 'allow_duet', 'allow_stitch', 'commercial', 'brand_organic', 'brand_content'] as const) c[k] = o[k] === true
  if (!c.commercial) {
    c.brand_organic = false
    c.brand_content = false
  }
  return c
}

/** Problems TikTok's posting rules would reject, in TikTok's own wording where it has one. */
export function tiktokChoiceProblems(c: TiktokChoice | null | undefined): string[] {
  if (!c || c.mode !== 'direct') return []
  const out: string[] = []
  if (!c.privacy) out.push('Choose who can see the TikTok post')
  if (c.commercial && !c.brand_organic && !c.brand_content) out.push('You need to indicate if your content promotes yourself, a third party, or both.')
  if (c.brand_content && c.privacy === 'SELF_ONLY') out.push('Branded content visibility cannot be set to private.')
  return out
}

/**
 * Starts a TikTok post. TikTok finishes it in the background, so the
 * result is `{ pending: publish_id }` and `resumeTiktok` checks it later.
 */
export async function publishTiktok(token: string, caption: string, media: Media[], opts: TiktokPostOptions, f?: Fetch): Promise<NetworkResult> {
  try {
    const video = media.find((m) => m.type === 'video')
    const photos = media.filter((m) => m.type === 'image').slice(0, 35)
    if (!video && !photos.length) return { error: 'TikTok needs a video or photos' }
    const text = tiktokText(caption)

    let privacy: string | undefined
    let info: CreatorInfo = {}
    if (opts.mode === 'direct') {
      info = await tiktokCreatorInfo(token, f)
      if (!opts.privacy) return { error: 'Choose who can see the TikTok post, then publish again' }
      if (!(info.privacy_level_options ?? []).includes(opts.privacy)) return { error: 'That TikTok audience is no longer allowed for this account — choose it again' }
      privacy = opts.privacy
    }
    const interactions = {
      disable_comment: !!info.comment_disabled || !opts.allowComment,
      brand_organic_toggle: !!opts.brandOrganic,
      brand_content_toggle: !!opts.brandContent,
    }

    if (video) {
      const file = await (f ?? fetch)(video.url, { signal: AbortSignal.timeout(120_000) })
      if (!file.ok) return { error: `Could not read the video (${file.status})` }
      const bytes = Buffer.from(await file.arrayBuffer())
      const { chunkSize, count } = tiktokChunks(bytes.length)
      const source_info = { source: 'FILE_UPLOAD', video_size: bytes.length, chunk_size: chunkSize, total_chunk_count: count }
      const init =
        opts.mode === 'direct'
          ? await api<{ publish_id: string; upload_url: string }>('/post/publish/video/init/', token, {
              post_info: {
                title: text.video,
                privacy_level: privacy,
                ...interactions,
                disable_duet: !!info.duet_disabled || !opts.allowDuet,
                disable_stitch: !!info.stitch_disabled || !opts.allowStitch,
              },
              source_info,
            }, f)
          : await api<{ publish_id: string; upload_url: string }>('/post/publish/inbox/video/init/', token, { source_info }, f)
      const type = /\.webm(\?|$)/i.test(video.url) ? 'video/webm' : /\.mov(\?|$)/i.test(video.url) ? 'video/quicktime' : 'video/mp4'
      for (let i = 0; i < count; i++) {
        const start = i * chunkSize
        const end = i === count - 1 ? bytes.length : start + chunkSize
        const put = await (f ?? fetch)(init.upload_url, {
          method: 'PUT',
          headers: { 'Content-Type': type, 'Content-Length': String(end - start), 'Content-Range': `bytes ${start}-${end - 1}/${bytes.length}` },
          body: bytes.subarray(start, end),
          signal: AbortSignal.timeout(300_000),
        })
        if (!put.ok && put.status !== 206 && put.status !== 201) return { error: `TikTok upload failed (${put.status})` }
      }
      return { pending: init.publish_id }
    }

    const wrap = opts.mediaUrl ?? tiktokMediaUrl
    const init = await api<{ publish_id: string }>('/post/publish/content/init/', token, {
      media_type: 'PHOTO',
      post_mode: opts.mode === 'direct' ? 'DIRECT_POST' : 'MEDIA_UPLOAD',
      post_info: {
        title: text.title,
        description: text.description,
        ...(opts.mode === 'direct' ? { privacy_level: privacy, ...interactions } : {}),
        auto_add_music: true,
      },
      source_info: { source: 'PULL_FROM_URL', photo_cover_index: 0, photo_images: photos.map((p) => wrap(p.url)) },
    }, f)
    return { pending: init.publish_id }
  } catch (err) {
    return { error: err instanceof Error ? err.message : 'TikTok post failed' }
  }
}

/** Checks a post TikTok is still processing. */
export async function resumeTiktok(token: string, publishId: string, f?: Fetch): Promise<NetworkResult> {
  try {
    const s = await api<{ status?: string; fail_reason?: string; publicaly_available_post_id?: (string | number)[] }>(
      '/post/publish/status/fetch/', token, { publish_id: publishId }, f,
    )
    switch (s.status) {
      case 'PUBLISH_COMPLETE': {
        const id = s.publicaly_available_post_id?.[0]
        return id ? { id: String(id), url: `https://www.tiktok.com/video/${id}` } : { id: publishId }
      }
      case 'SEND_TO_USER_INBOX':
        return { id: publishId, url: 'https://www.tiktok.com/' }
      case 'FAILED':
        return { error: `TikTok: ${(s.fail_reason ?? 'failed').replace(/_/g, ' ')}` }
      default:
        return { pending: publishId }
    }
  } catch (err) {
    return { error: err instanceof Error ? err.message : 'TikTok status check failed' }
  }
}
