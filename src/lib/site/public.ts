// Server helpers for the public store pages under /c/[token].
import type { Metadata } from 'next'
import { loadPayments, loadStoreSettings } from '@/lib/store/orders'
import { buyerInfo } from './buyer-info'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { isShareToken } from '@/lib/share'
import { loadStore, type StoreData } from './data'
import { storeRates } from './markets'
import { cleanLibrary } from './library'
import { cookies, headers } from 'next/headers'
import { sameHex, unlockCookieName, unlockCookieValue } from './password'

type Link = { account_id: string; enabled: boolean; title: string | null; whatsapp: string | null; site?: unknown; site_library?: unknown; store_content?: unknown }

async function readLink(token: string): Promise<Link | null> {
  if (!isShareToken(token)) return null
  const db = supabaseAdmin()
  const all = await db.from('catalogue_links').select('account_id, enabled, title, whatsapp, site, site_library, store_content').eq('token', token).maybeSingle()
  if (!all.error) return (all.data as Link | null) ?? null
  const lib = await db.from('catalogue_links').select('account_id, enabled, title, whatsapp, site, site_library').eq('token', token).maybeSingle()
  if (!lib.error) return (lib.data as Link | null) ?? null
  const full = await db.from('catalogue_links').select('account_id, enabled, title, whatsapp, site').eq('token', token).maybeSingle()
  if (full.error) {
    // Before migration 101 there is no site column: show the default store.
    const { data } = await db.from('catalogue_links').select('account_id, enabled, title, whatsapp').eq('token', token).maybeSingle()
    return (data as Link | null) ?? null
  }
  return (full.data as Link | null) ?? null
}

const THEME_ID = /^t_[a-z0-9]{1,16}$/

/**
 * The store behind a link that is turned on, or null. With a draft
 * theme id (?theme=t_…), shows that draft instead of the live theme.
 */
export async function storeFor(token: string, theme?: string | null, lang?: string | null): Promise<StoreData | null> {
  const link = await readLink(token)
  if (!link?.enabled) return null
  let site = link.site
  let previewing: string | null = null
  if (theme && THEME_ID.test(theme)) {
    const draft = cleanLibrary(link.site_library).find((t) => t.id === theme)
    if (draft) {
      site = draft.doc
      previewing = draft.id
    }
  }
  const data = await loadStore(supabaseAdmin(), { ...link, site }, { lang: typeof lang === 'string' ? lang : null })
  // Password-protected store: needs the unlock cookie for this password.
  const hash = ((link.store_content ?? {}) as { prefs?: { password_hash?: string; password_on?: boolean } }).prefs
  let locked = false
  if (hash?.password_on && hash.password_hash) {
    const jar = await cookies()
    locked = !sameHex(jar.get(unlockCookieName(token))?.value ?? '', unlockCookieValue(token, hash.password_hash))
  }
  // Checkout shows when it is turned on and any payment method is ready
  // (PayPal, Stripe, Razorpay, a gateway, cash on delivery or bank transfer).
  const payments = await loadPayments(supabaseAdmin(), link.account_id).catch(() => null)
  const checkout = payments?.enabled === true
  const settings = await loadStoreSettings(supabaseAdmin(), link.account_id).catch(() => null)
  const buyer = settings ? buyerInfo(settings.shipping, checkout ? payments?.methods ?? [] : []) : undefined
  const base = await storeBase(token)
  return { ...data, previewTheme: previewing, locked, checkout, base, token, buyer, wholesale: settings?.customers.wholesale.on === true }
}

export function storeMeta(data: StoreData | null, title?: string, description?: string, image?: string): Metadata {
  if (!data) return { title: 'Store' }
  const p = data.content.prefs
  const site = p.title || data.title
  const desc = (description || p.description || '').slice(0, 160) || undefined
  const img = image || p.share_image
  return {
    title: { absolute: title ? `${title} | ${site}` : site },
    description: desc,
    // Store links stay out of search; a store on its own domain is indexed unless turned off.
    robots: { index: data.base === '' && data.content.seo.index },
    ...(data.content.seo.keywords.length ? { keywords: data.content.seo.keywords } : {}),
    manifest: `${data.base ?? ''}/manifest.webmanifest`,
    appleWebApp: { capable: true, title: site.slice(0, 30), statusBarStyle: 'default' },
    openGraph: { title: title || site, description: desc, siteName: site, ...(img ? { images: [{ url: img }] } : {}) },
    ...(p.google_verify || data.content.seo.bing_verify || data.content.seo.pinterest_verify
      ? {
          verification: {
            ...(p.google_verify ? { google: p.google_verify } : {}),
            other: {
              ...(data.content.seo.bing_verify ? { 'msvalidate.01': data.content.seo.bing_verify } : {}),
              ...(data.content.seo.pinterest_verify ? { 'p:domain_verify': data.content.seo.pinterest_verify } : {}),
            },
          },
        }
      : {}),
    other: geoMeta(data),
    ...(data.doc.theme.favicon ? { icons: { icon: [{ url: data.doc.theme.favicon }] } } : {}),
  }
}

/** The store behind a link for checkout: who sells, and whether this visitor may buy. */
export async function checkoutLink(token: string): Promise<{ accountId: string; title: string; locked: boolean; rates: { code: string; rate: number }[] } | null> {
  const link = await readLink(token)
  if (!link?.enabled) return null
  const prefs = ((link.store_content ?? {}) as { prefs?: { password_hash?: string; password_on?: boolean; title?: string } }).prefs
  let locked = false
  if (prefs?.password_on && prefs.password_hash) {
    const jar = await cookies()
    locked = !sameHex(jar.get(unlockCookieName(token))?.value ?? '', unlockCookieValue(token, prefs.password_hash))
  }
  let title = (prefs?.title || link.title || '').trim()
  if (!title) {
    const { data } = await supabaseAdmin().from('accounts').select('name').eq('id', link.account_id).maybeSingle()
    title = (data?.name as string | undefined) || 'Store'
  }
  // The store's own exchange rates (Markets), for providers that charge in another currency.
  const rates = storeRates(link.store_content)
  return { accountId: link.account_id, title: title.slice(0, 120), locked, rates }
}

/** Link prefix for a store's pages: "" when the buyer is on the store's own domain. */
export async function storeBase(token: string): Promise<string> {
  const h = await headers()
  return h.get('x-orchidra-domain') ? '' : `/c/${token}`
}

/** Geo meta tags from the business location (region, place and coordinates). */
function geoMeta(data: StoreData): Record<string, string> {
  const b = data.content.seo.business
  const out: Record<string, string> = {}
  if (b.country) out['geo.region'] = b.region ? `${b.country}-${b.region.slice(0, 3).toUpperCase()}` : b.country
  if (b.city) out['geo.placename'] = b.city
  if (b.lat && b.lng) {
    out['geo.position'] = `${b.lat};${b.lng}`
    out.ICBM = `${b.lat}, ${b.lng}`
  }
  return out
}

/** Where this request reached the store: its own domain, or the store link on the app. */
export async function storeOrigin(token: string): Promise<{ origin: string; base: string; ownDomain: boolean }> {
  const h = await headers()
  const own = h.get('x-orchidra-domain')
  if (own) return { origin: `https://${own}`, base: '', ownDomain: true }
  const app = (process.env.NEXT_PUBLIC_APP_URL || 'https://orchidbird.com').replace(/\/$/, '')
  return { origin: app, base: `/c/${token}`, ownDomain: false }
}
