// Wholesale buyers on a store: a signed-in customer applies (company,
// country, business type, volume), the owner approves and sets the buyer's
// discount, and only then does that buyer see wholesale prices and get them
// at checkout. Nothing here is shown to other visitors.
import type { SupabaseClient } from '@supabase/supabase-js'
import { SAMPLE_KIT, unitDiscount, type Quote } from '@/lib/sales/pricing'

export const BUSINESS_TYPES = ['Salon', 'Stylist', 'Retail shop', 'Online store', 'Distributor', 'Own brand', 'Other'] as const

export interface WholesaleRow {
  id: string
  customer_id: string
  company: string
  business_type: string | null
  country: string | null
  website: string | null
  whatsapp: string | null
  volume: string | null
  note: string | null
  status: 'pending' | 'approved' | 'declined'
  discount_pct: number
  owner_note: string | null
  created_at: string
  decided_at: string | null
}

export interface WholesaleSettings {
  /** Show the wholesale page and let buyers apply. */
  on: boolean
  /** Discount filled in when the owner approves a buyer (they can change it per buyer). */
  discount: number
  /** A short line on the wholesale page (minimum order, samples, private label). */
  intro: string
}
export const DEFAULT_WHOLESALE: WholesaleSettings = {
  on: false,
  discount: 10,
  intro: 'Apply for a trade account to see wholesale prices, order samples and ask for private-label packing.',
}

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '')
const pct = (v: unknown, fallback: number) => {
  const n = Number(v)
  return Number.isFinite(n) ? Math.min(90, Math.max(0, Math.round(n * 100) / 100)) : fallback
}

export function cleanWholesaleSettings(raw: unknown): WholesaleSettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  return { on: r.on === true, discount: pct(r.discount, DEFAULT_WHOLESALE.discount), intro: str(r.intro, 300) || DEFAULT_WHOLESALE.intro }
}

export type Application = Pick<WholesaleRow, 'company' | 'business_type' | 'country' | 'website' | 'whatsapp' | 'volume' | 'note'>

/** A buyer's application form, checked. */
export function cleanApplication(body: unknown): { ok: true; value: Application } | { ok: false; error: string } {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>
  const company = str(b.company, 160)
  if (!company) return { ok: false, error: 'Please enter your business name.' }
  const country = str(b.country, 60)
  if (!country) return { ok: false, error: 'Please choose your country.' }
  const type = str(b.business_type, 60)
  const whatsapp = str(b.whatsapp, 40)
  if (whatsapp && !/^\+?[0-9][0-9 ()-]{6,}$/.test(whatsapp)) return { ok: false, error: 'Please enter your WhatsApp number with the country code, like +1 555 123 4567.' }
  let website = str(b.website, 300)
  if (website && !/^https?:\/\//i.test(website)) website = `https://${website}`
  if (website && !/^https?:\/\/[^\s/]+\.[^\s]+$/i.test(website)) return { ok: false, error: 'Please check your website or social link.' }
  return {
    ok: true,
    value: {
      company,
      country,
      business_type: (BUSINESS_TYPES as readonly string[]).includes(type) ? type : type ? 'Other' : null,
      website: website || null,
      whatsapp: whatsapp || null,
      volume: str(b.volume, 120) || null,
      note: str(b.note, 2000) || null,
    },
  }
}

/** What the buyer may see about their own application. */
export function publicStatus(row: WholesaleRow | null): { status: WholesaleRow['status'] | 'none'; discount: number; company: string | null } {
  if (!row) return { status: 'none', discount: 0, company: null }
  return { status: row.status, discount: row.status === 'approved' ? Number(row.discount_pct) : 0, company: row.company }
}

const round2 = (n: number) => Math.round(n * 100) / 100

/**
 * An approved buyer's wholesale price at checkout: their % off every item
 * (not the fixed-price sample kit), when it beats the store's own volume
 * discount. Worked out per unit so payment providers' lines add up.
 */
export function applyWholesale<Q extends Quote>(q: Q, discountPct: number): Q & { wholesale?: boolean } {
  const pctOff = Math.min(90, Math.max(0, Number(discountPct) || 0))
  if (pctOff <= q.discountPct) return q
  const discount = round2(q.lines.filter((l) => !l.description.startsWith(SAMPLE_KIT.label)).reduce((s, l) => s + unitDiscount(l.unitPrice, pctOff) * l.qty, 0))
  const fee = round2(((q.subtotal - discount + q.shipping) * q.feePct) / 100)
  const total = round2(q.subtotal - discount + q.shipping + fee)
  return { ...q, discountPct: pctOff, discount, fee, total, wholesale: true }
}

export async function loadWholesale(db: SupabaseClient, accountId: string, customerId: string | null | undefined): Promise<WholesaleRow | null> {
  if (!customerId) return null
  const { data, error } = await db.from('store_wholesale').select('*').eq('account_id', accountId).eq('customer_id', customerId).maybeSingle()
  if (error) return null
  return (data as WholesaleRow | null) ?? null
}

/** A quote request from the wholesale page: lines and extras, as the message the owner reads. */
export function quoteRequestMessage(r: { sample: boolean; privateLabel: boolean; packaging: string; note: string; lines: string[] }): string {
  return [
    'Wholesale quote request',
    ...r.lines.map((l) => `• ${l}`),
    r.sample ? 'Wants samples first' : '',
    r.privateLabel ? 'Wants private-label packing' : '',
    r.packaging ? `Packaging: ${r.packaging}` : '',
    r.note,
  ]
    .filter(Boolean)
    .join('\n')
    .slice(0, 3000)
}
