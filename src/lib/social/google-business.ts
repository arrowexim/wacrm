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

/* ------------------------------------------------------------ manage the profile */

export const STARS: Record<string, number> = { ONE: 1, TWO: 2, THREE: 3, FOUR: 4, FIVE: 5 }

export interface GbpReview {
  name: string // accounts/1/locations/2/reviews/3
  reviewer: string
  photo: string | null
  stars: number
  comment: string
  createTime: string
  reply: { comment: string; updateTime: string } | null
}

const locPath = (account: string, location: string) => `${account}/locations/${location.split('/').pop()}`

/** Newest reviews first, with the rating summary. */
export async function gbpReviews(token: string, account: string, location: string, pageToken?: string | null, f?: Fetch) {
  const q = new URLSearchParams({ pageSize: '50', orderBy: 'updateTime desc' })
  if (pageToken) q.set('pageToken', pageToken)
  const r = await gapi<{
    reviews?: { name: string; reviewer?: { displayName?: string; profilePhotoUrl?: string; isAnonymous?: boolean }; starRating?: string; comment?: string; createTime: string; reviewReply?: { comment: string; updateTime: string } }[]
    averageRating?: number
    totalReviewCount?: number
    nextPageToken?: string
  }>(`https://mybusiness.googleapis.com/v4/${locPath(account, location)}/reviews?${q}`, token, { f })
  return {
    average: r.averageRating ?? null,
    total: r.totalReviewCount ?? 0,
    next: r.nextPageToken ?? null,
    reviews: (r.reviews ?? []).map<GbpReview>((v) => ({
      name: v.name,
      reviewer: v.reviewer?.isAnonymous ? 'A Google user' : v.reviewer?.displayName ?? 'A Google user',
      photo: v.reviewer?.profilePhotoUrl ?? null,
      stars: STARS[v.starRating ?? ''] ?? 0,
      comment: v.comment ?? '',
      createTime: v.createTime,
      reply: v.reviewReply ?? null,
    })),
  }
}

/** A review name must belong to the connected location (stops replies to other businesses). */
export function reviewBelongs(review: string, account: string, location: string): boolean {
  return review.startsWith(`${locPath(account, location)}/reviews/`) && /^[\w/-]+$/.test(review)
}

export async function gbpReply(token: string, review: string, comment: string, f?: Fetch) {
  return gapi<{ comment: string; updateTime: string }>(`https://mybusiness.googleapis.com/v4/${review}/reply`, token, { method: 'PUT', body: { comment: comment.slice(0, 4096) }, f })
}

export async function gbpDeleteReply(token: string, review: string, f?: Fetch) {
  const res = await (f ?? fetch)(`https://mybusiness.googleapis.com/v4/${review}/reply`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(30_000) })
  if (!res.ok) throw new Error(errorText(await res.json().catch(() => ({})), res.status))
}

export interface GbpHours { day: string; open: string; close: string }
export interface GbpInfo {
  title: string
  phone: string | null
  website: string | null
  description: string | null
  category: string | null
  address: string | null
  hours: GbpHours[]
}

const INFO_MASK = 'title,phoneNumbers,websiteUri,profile,categories,storefrontAddress,regularHours'
const hhmm = (t?: { hours?: number; minutes?: number }) => `${String(t?.hours ?? 0).padStart(2, '0')}:${String(t?.minutes ?? 0).padStart(2, '0')}`

export async function gbpInfo(token: string, location: string, f?: Fetch): Promise<GbpInfo> {
  const l = await gapi<{
    title?: string
    phoneNumbers?: { primaryPhone?: string }
    websiteUri?: string
    profile?: { description?: string }
    categories?: { primaryCategory?: { displayName?: string } }
    storefrontAddress?: { addressLines?: string[]; locality?: string; administrativeArea?: string; postalCode?: string }
    regularHours?: { periods?: { openDay: string; openTime?: { hours?: number; minutes?: number }; closeTime?: { hours?: number; minutes?: number } }[] }
  }>(`https://mybusinessbusinessinformation.googleapis.com/v1/${location}?readMask=${INFO_MASK}`, token, { f })
  const a = l.storefrontAddress
  return {
    title: l.title ?? '',
    phone: l.phoneNumbers?.primaryPhone ?? null,
    website: l.websiteUri ?? null,
    description: l.profile?.description ?? null,
    category: l.categories?.primaryCategory?.displayName ?? null,
    address: a ? [...(a.addressLines ?? []), a.locality, a.administrativeArea, a.postalCode].filter(Boolean).join(', ') : null,
    hours: (l.regularHours?.periods ?? []).map((p) => ({ day: p.openDay, open: hhmm(p.openTime), close: hhmm(p.closeTime) })),
  }
}

export const DAYS = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'] as const

/** Updates only the fields given (phone, website, description, hours). */
export async function gbpUpdateInfo(token: string, location: string, p: { phone?: string; website?: string; description?: string; hours?: GbpHours[] }, f?: Fetch) {
  const body: Record<string, unknown> = {}
  const mask: string[] = []
  if (p.phone !== undefined) { body.phoneNumbers = { primaryPhone: p.phone }; mask.push('phoneNumbers') }
  if (p.website !== undefined) { body.websiteUri = p.website; mask.push('websiteUri') }
  if (p.description !== undefined) { body.profile = { description: p.description.slice(0, 750) }; mask.push('profile.description') }
  if (p.hours !== undefined) {
    const t = (s: string) => { const [h, m] = s.split(':').map(Number); return { hours: h, minutes: m } }
    body.regularHours = { periods: p.hours.map((h) => ({ openDay: h.day, closeDay: h.day, openTime: t(h.open), closeTime: t(h.close) })) }
    mask.push('regularHours')
  }
  if (!mask.length) return
  await gapi(`https://mybusinessbusinessinformation.googleapis.com/v1/${location}?updateMask=${mask.join(',')}`, token, { method: 'PATCH', body, f })
}

export const METRICS = {
  views_search: ['BUSINESS_IMPRESSIONS_DESKTOP_SEARCH', 'BUSINESS_IMPRESSIONS_MOBILE_SEARCH'],
  views_maps: ['BUSINESS_IMPRESSIONS_DESKTOP_MAPS', 'BUSINESS_IMPRESSIONS_MOBILE_MAPS'],
  calls: ['CALL_CLICKS'],
  website: ['WEBSITE_CLICKS'],
  directions: ['BUSINESS_DIRECTION_REQUESTS'],
  messages: ['BUSINESS_CONVERSATIONS'],
} as const

/** Daily totals for the last `days` days (Google's data lags 2–3 days). */
export async function gbpPerformance(token: string, location: string, days = 30, now = new Date(), f?: Fetch) {
  const end = new Date(now.getTime() - 864e5)
  const start = new Date(end.getTime() - (days - 1) * 864e5)
  const q = new URLSearchParams()
  for (const m of Object.values(METRICS).flat()) q.append('dailyMetrics', m)
  const d = (k: string, x: Date) => {
    q.set(`dailyRange.${k}.year`, String(x.getUTCFullYear()))
    q.set(`dailyRange.${k}.month`, String(x.getUTCMonth() + 1))
    q.set(`dailyRange.${k}.day`, String(x.getUTCDate()))
  }
  d('start_date', start)
  d('end_date', end)
  const r = await gapi<{
    multiDailyMetricTimeSeries?: { dailyMetricTimeSeries?: { dailyMetric: string; timeSeries?: { datedValues?: { date: { year: number; month: number; day: number }; value?: string }[] } }[] }[]
  }>(`https://businessprofileperformance.googleapis.com/v1/${location}:fetchMultiDailyMetricsTimeSeries?${q}`, token, { f })
  const byMetric: Record<string, Record<string, number>> = {}
  for (const group of r.multiDailyMetricTimeSeries ?? [])
    for (const s of group.dailyMetricTimeSeries ?? []) {
      const m = (byMetric[s.dailyMetric] ??= {})
      for (const v of s.timeSeries?.datedValues ?? []) {
        const key = `${v.date.year}-${String(v.date.month).padStart(2, '0')}-${String(v.date.day).padStart(2, '0')}`
        m[key] = (m[key] ?? 0) + Number(v.value ?? 0)
      }
    }
  const totals: Record<string, number> = {}
  const daily: Record<string, number> = {}
  for (const [k, list] of Object.entries(METRICS)) {
    totals[k] = 0
    for (const m of list) for (const [day, n] of Object.entries(byMetric[m] ?? {})) {
      totals[k] += n
      if (k === 'views_search' || k === 'views_maps') daily[day] = (daily[day] ?? 0) + n
    }
  }
  return { from: start.toISOString().slice(0, 10), to: end.toISOString().slice(0, 10), totals, daily: Object.entries(daily).sort(([a], [b]) => a.localeCompare(b)).map(([day, views]) => ({ day, views })) }
}
