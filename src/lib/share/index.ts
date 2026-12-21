// ============================================================
// Shareable pages: the catalogue link and each buyer's private page.
// Tokens are long random strings; a page shows nothing unless its
// token matches a link that is turned on.
// ============================================================

import { randomBytes } from 'node:crypto'
import { CARRIERS, isCarrier, trackingUrl } from '@/lib/export/tracking'
import { PRICE_LIST, SAMPLE_KIT } from '@/lib/sales/pricing'
import { PRODUCT_PHOTOS, type ProductPhoto } from '@/lib/sales/product-photos'

export function newShareToken(): string {
  return randomBytes(18).toString('base64url')
}

export function isShareToken(t: unknown): t is string {
  return typeof t === 'string' && /^[A-Za-z0-9_-]{16,64}$/.test(t)
}

export interface BotPhotoRow {
  key: string
  image_url: string
  caption: string | null
  page_url: string | null
}

/**
 * Built-in photos with the account's own replacements laid over them.
 * The built-in set is ARROW EXIM's hair catalogue: other businesses
 * (builtin false) get none of it.
 */
export function mergeBotPhotos(rows: BotPhotoRow[] | null | undefined, builtin = true): Record<string, ProductPhoto> {
  if (!builtin) return {}
  const out: Record<string, ProductPhoto> = { ...PRODUCT_PHOTOS }
  for (const r of rows ?? []) {
    const base = PRODUCT_PHOTOS[r.key]
    if (!base || !/^https:\/\//.test(r.image_url)) continue
    out[r.key] = { image: r.image_url, caption: r.caption?.trim() || base.caption, url: r.page_url?.trim() || base.url }
  }
  return out
}

/** Which photo goes with each price-list row. */
export const PRICE_PHOTO_KEY: Record<string, string> = {
  straight_1b: 'straight',
  wavy_1b: 'wavy',
  curly_1b: 'curly',
  grey_wavy: 'grey_wavy',
  grey_curly: 'grey_curly',
  straight_613: 'straight_613',
  wavy_613: 'wavy_613',
  curly_613: 'curly_613',
  tip_1b: 'k_tip',
}

/** Digits only, 6-15 long, for a wa.me link. */
export function cleanWhatsApp(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const d = raw.replace(/\D/g, '')
  return d.length >= 6 && d.length <= 15 ? d : null
}

export interface PortalQuoteRow {
  id: string
  status: string
  items: unknown
  total_usd: number | string
  payment_url: string | null
  carrier: string | null
  tracking_number: string | null
  shipped_at: string | null
  delivered_at: string | null
  created_at: string
  paid_at: string | null
}

export interface PortalOrder {
  id: string
  date: string
  items: string
  total_usd: number
  stage: 'awaiting_payment' | 'paid' | 'shipped' | 'delivered' | 'cancelled'
  pay_url: string | null
  carrier: string | null
  tracking_number: string | null
  tracking_url: string | null
}

function itemsText(items: unknown): string {
  if (!Array.isArray(items)) return ''
  return items
    .map((it) => {
      const o = it as { product?: string; length?: number; qty?: number }
      if (!o?.product) return null
      const name = o.product === SAMPLE_KIT.code ? 'Sample kit' : PRICE_LIST[o.product]?.label ?? o.product.replace(/_/g, ' ')
      return `${Number(o.qty) || 1} x ${name}${o.length ? ` ${o.length}"` : ''}`
    })
    .filter(Boolean)
    .join(', ')
}

/** What a buyer may see about their orders: no costs, profit or notes. */
export function portalOrders(rows: PortalQuoteRow[]): PortalOrder[] {
  return rows
    .filter((q) => q.status !== 'draft')
    .map((q) => {
      const stage: PortalOrder['stage'] =
        q.status === 'cancelled' ? 'cancelled' : q.delivered_at ? 'delivered' : q.shipped_at || q.tracking_number ? 'shipped' : q.status === 'paid' ? 'paid' : 'awaiting_payment'
      const payUrl = stage === 'awaiting_payment' && q.payment_url && /^https:\/\//.test(q.payment_url) ? q.payment_url : null
      return {
        id: q.id,
        date: (q.paid_at ?? q.created_at).slice(0, 10),
        items: itemsText(q.items),
        total_usd: Math.round(Number(q.total_usd) * 100) / 100,
        stage,
        pay_url: payUrl,
        carrier: q.carrier && isCarrier(q.carrier) ? CARRIERS[q.carrier].label : null,
        tracking_number: q.tracking_number,
        tracking_url: trackingUrl(q.carrier, q.tracking_number),
      }
    })
}
