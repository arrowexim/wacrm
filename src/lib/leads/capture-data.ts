import type { SupabaseClient } from '@supabase/supabase-js'
import { fetchAllPages } from '@/lib/supabase/paged-query'
import { isShareToken } from '@/lib/share'

export interface PublicCapture {
  account_id: string
  enabled: boolean
  title: string | null
  intro: string | null
  thank_you: string | null
  ask_company: boolean
  ask_country: boolean
  quote_enabled: boolean
  quote_currency: string
  reply_enabled: boolean
  reply_template: string | null
  reply_language: string | null
  booking_enabled: boolean
  booking_kinds: string[]
  booking_minutes: number
  booking_days: number[]
  booking_start: number
  booking_end: number
  booking_timezone: string
  booking_ahead_days: number
  booking_notice_hours: number
  referral_reward: string | null
  business: string
}

/** The capture settings behind a public token, or null when off / unknown. */
export async function captureByToken(db: SupabaseClient, token: string): Promise<PublicCapture | null> {
  if (!isShareToken(token)) return null
  const { data } = await db
    .from('lead_capture')
    .select(
      'account_id, enabled, title, intro, thank_you, ask_company, ask_country, quote_enabled, quote_currency, reply_enabled, reply_template, reply_language, booking_enabled, booking_kinds, booking_minutes, booking_days, booking_start, booking_end, booking_timezone, booking_ahead_days, booking_notice_hours, referral_reward',
    )
    .eq('token', token)
    .maybeSingle()
  if (!data?.enabled) return null
  const { data: acc } = await db.from('accounts').select('name').eq('id', data.account_id).maybeSingle()
  return { ...(data as Omit<PublicCapture, 'business'>), business: (acc?.name as string | undefined) || 'Us' }
}

export interface CatalogueProduct {
  id: string
  name: string
  image: string | null
  options: { id: string; name: string; price: number | null }[]
}

/** Products a buyer can pick on the quote page: active, with at least one priced option. */
export async function quoteCatalogue(db: SupabaseClient, accountId: string): Promise<CatalogueProduct[]> {
  type P = { id: string; name: string; image_url: string | null; price: number | null; active: boolean; feed_hidden: boolean }
  type V = { id: string; product_id: string; name: string; price: number | null; position: number | null }
  const [products, variants] = await Promise.all([
    fetchAllPages<P>((f, t) => db.from('products').select('id, name, image_url, price, active, feed_hidden').eq('account_id', accountId).eq('active', true).order('name').range(f, t)),
    fetchAllPages<V>((f, t) => db.from('product_variants').select('id, product_id, name, price, position').eq('account_id', accountId).order('id').range(f, t)),
  ])
  const byProduct = new Map<string, V[]>()
  for (const v of variants) byProduct.set(v.product_id, [...(byProduct.get(v.product_id) ?? []), v])
  const out: CatalogueProduct[] = []
  for (const p of products) {
    if (p.feed_hidden) continue
    const opts = (byProduct.get(p.id) ?? [])
      .sort((a, b) => Number(a.position ?? 0) - Number(b.position ?? 0))
      .map((v) => ({ id: v.id, name: v.name, price: v.price != null ? Number(v.price) : p.price != null ? Number(p.price) : null }))
      .filter((o) => o.price != null && o.price > 0)
    if (opts.length) out.push({ id: p.id, name: p.name, image: p.image_url, options: opts })
  }
  return out
}

/**
 * The order form link for one WhatsApp chat: the get-a-quote page with
 * the chat attached, so the order comes back into that chat. Null when
 * the business hasn't turned its quote page on.
 */
export async function orderFormLink(db: SupabaseClient, accountId: string, conversationId: string): Promise<string | null> {
  const { data } = await db.from('lead_capture').select('token, enabled, quote_enabled').eq('account_id', accountId).maybeSingle()
  if (!data?.enabled || !data.quote_enabled) return null
  const { buyerOrigin } = await import('@/lib/store/domains')
  return `${await buyerOrigin(db, accountId)}/q/${data.token}?c=${conversationId}`
}

/** The shop link the WhatsApp bot sends buyers, when the business set one (migration 115). */
export async function botShopLink(db: SupabaseClient, accountId: string): Promise<string | null> {
  const { data, error } = await db.from('lead_capture').select('shop_url').eq('account_id', accountId).maybeSingle()
  if (error) return null
  const u = (data?.shop_url as string | null | undefined) ?? null
  // An email address typed as the shop link (https://me@shop.com) opens the wrong page: send nothing instead.
  return u && /^https:\/\/[^@/]+(\/.*)?$/.test(u) ? u : null
}

/** Name and WhatsApp number to prefill when the page was opened from a chat. */
export async function chatPrefill(db: SupabaseClient, accountId: string, conversationId: string | null): Promise<{ name: string; phone: string } | null> {
  if (!conversationId || !/^[0-9a-f-]{36}$/i.test(conversationId)) return null
  const { data } = await db.from('conversations').select('contact:contacts(name, phone)').eq('id', conversationId).eq('account_id', accountId).maybeSingle()
  const c = (data as { contact?: { name?: string | null; phone?: string | null } | null } | null)?.contact
  if (!c?.phone) return null
  return { name: c.name && c.name !== c.phone ? c.name : '', phone: c.phone.startsWith('+') ? c.phone : `+${c.phone}` }
}
