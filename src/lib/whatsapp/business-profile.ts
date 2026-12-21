// The WhatsApp Business profile buyers see (photo, about, description,
// address, email, websites, category) and the number's standing with
// Meta: display name review, quality rating, messaging limit and the
// green tick (Official Business Account).

import { META_API_BASE, uploadResumableMedia } from './meta-api'

export const VERTICALS = [
  ['OTHER', 'Other'], ['APPAREL', 'Clothing and apparel'], ['BEAUTY', 'Beauty, spa and salon'], ['RETAIL', 'Shopping and retail'], ['EDU', 'Education'],
  ['ENTERTAIN', 'Entertainment'], ['EVENT_PLAN', 'Event planning'], ['FINANCE', 'Finance and banking'], ['GROCERY', 'Food and grocery'], ['GOVT', 'Public service'],
  ['HOTEL', 'Hotel and lodging'], ['HEALTH', 'Medical and health'], ['NONPROFIT', 'Non-profit'], ['PROF_SERVICES', 'Professional services'],
  ['TRAVEL', 'Travel and transportation'], ['RESTAURANT', 'Restaurant'], ['AUTO', 'Automotive'],
] as const

export const PROFILE_LIMITS = { about: 139, description: 512, address: 256, email: 128, website: 256, websites: 2 } as const

export interface BusinessProfile {
  about: string
  description: string
  address: string
  email: string
  websites: string[]
  vertical: string
  photo: string | null
}

export interface NumberStanding {
  displayPhone: string | null
  verifiedName: string | null
  nameStatus: string | null
  quality: string | null
  limitTier: string | null
  official: boolean | null
  verification: string | null
}

export class ProfileError extends Error {}

async function graph<T>(token: string, path: string, init: { method?: string; body?: unknown; query?: Record<string, string> } = {}): Promise<T> {
  const q = init.query ? `?${new URLSearchParams(init.query)}` : ''
  const r = await fetch(`${META_API_BASE}/${path}${q}`, {
    method: init.method ?? (init.body ? 'POST' : 'GET'),
    headers: { Authorization: `Bearer ${token}`, ...(init.body ? { 'Content-Type': 'application/json' } : {}) },
    body: init.body ? JSON.stringify(init.body) : undefined,
    cache: 'no-store',
  })
  const j = (await r.json().catch(() => ({}))) as T & { error?: { message?: string; error_user_msg?: string } }
  if (!r.ok || j.error) throw new ProfileError(`Meta says: ${j.error?.error_user_msg || j.error?.message || `error ${r.status}`}`)
  return j
}

export async function getProfile(token: string, phoneNumberId: string): Promise<BusinessProfile> {
  const j = await graph<{ data?: Record<string, unknown>[] }>(token, `${phoneNumberId}/whatsapp_business_profile`, { query: { fields: 'about,address,description,email,profile_picture_url,websites,vertical' } })
  const d = j.data?.[0] ?? {}
  return {
    about: (d.about as string) ?? '',
    description: (d.description as string) ?? '',
    address: (d.address as string) ?? '',
    email: (d.email as string) ?? '',
    websites: Array.isArray(d.websites) ? (d.websites as string[]) : [],
    vertical: (d.vertical as string) ?? 'OTHER',
    photo: (d.profile_picture_url as string) ?? null,
  }
}

/** Check and tidy what the owner typed, before it goes to Meta. Returns the problems found. */
export function cleanProfile(b: Partial<BusinessProfile>): { profile: Partial<BusinessProfile>; problems: string[] } {
  const problems: string[] = []
  const out: Partial<BusinessProfile> = {}
  const txt = (k: 'about' | 'description' | 'address' | 'email', max: number, label: string) => {
    if (typeof b[k] !== 'string') return
    const v = (b[k] as string).replace(/\u0000/g, '').trim()
    if (v.length > max) problems.push(`${label} can be at most ${max} characters.`)
    out[k] = v.slice(0, max)
  }
  txt('about', PROFILE_LIMITS.about, 'About')
  txt('description', PROFILE_LIMITS.description, 'Description')
  txt('address', PROFILE_LIMITS.address, 'Address')
  txt('email', PROFILE_LIMITS.email, 'Email')
  if (out.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(out.email)) problems.push('That email does not look right.')
  if (out.about !== undefined && out.about === '') problems.push('About cannot be empty.')
  if (Array.isArray(b.websites)) {
    const w = b.websites.map((x) => String(x).trim()).filter(Boolean).slice(0, PROFILE_LIMITS.websites)
    for (const u of w) if (!/^https?:\/\/[^\s.]+\.[^\s]+$/i.test(u)) problems.push(`"${u}" is not a full web address (start with https://).`)
    out.websites = w
  }
  if (typeof b.vertical === 'string') {
    if (!VERTICALS.some(([v]) => v === b.vertical)) problems.push('Pick a category from the list.')
    out.vertical = b.vertical
  }
  return { profile: out, problems }
}

export async function updateProfile(token: string, phoneNumberId: string, p: Partial<BusinessProfile>, photoHandle?: string): Promise<void> {
  const body: Record<string, unknown> = { messaging_product: 'whatsapp' }
  for (const k of ['about', 'description', 'address', 'email', 'websites', 'vertical'] as const) if (p[k] !== undefined) body[k] = p[k]
  if (photoHandle) body.profile_picture_handle = photoHandle
  await graph(token, `${phoneNumberId}/whatsapp_business_profile`, { method: 'POST', body })
}

/** Upload a square photo for the profile; Meta returns a handle to set. */
export async function uploadProfilePhoto(token: string, bytes: Uint8Array, mimeType: string): Promise<string> {
  const appId = process.env.META_APP_ID
  if (!appId) throw new ProfileError('Photo upload needs META_APP_ID on the server.')
  if (!/^image\/(jpeg|png)$/.test(mimeType)) throw new ProfileError('Use a JPG or PNG photo.')
  if (bytes.byteLength > 5 * 1024 * 1024) throw new ProfileError('The photo must be under 5 MB.')
  const { handle } = await uploadResumableMedia({ appId, accessToken: token, fileName: `profile.${mimeType.endsWith('png') ? 'png' : 'jpg'}`, mimeType, bytes })
  return handle
}

export async function getStanding(token: string, phoneNumberId: string): Promise<NumberStanding> {
  const j = await graph<Record<string, unknown>>(token, phoneNumberId, {
    query: { fields: 'display_phone_number,verified_name,name_status,quality_rating,messaging_limit_tier,is_official_business_account,code_verification_status' },
  }).catch(() => ({}) as Record<string, unknown>)
  return {
    displayPhone: (j.display_phone_number as string) ?? null,
    verifiedName: (j.verified_name as string) ?? null,
    nameStatus: (j.name_status as string) ?? null,
    quality: (j.quality_rating as string) ?? null,
    limitTier: (j.messaging_limit_tier as string) ?? null,
    official: typeof j.is_official_business_account === 'boolean' ? (j.is_official_business_account as boolean) : null,
    verification: (j.code_verification_status as string) ?? null,
  }
}

/** A wa.me chat link: digits only, with an optional first message. */
export function chatLink(phone: string, text?: string): string {
  const digits = phone.replace(/[^\d]/g, '')
  const t = text?.trim()
  return `https://wa.me/${digits}${t ? `?text=${encodeURIComponent(t)}` : ''}`
}
