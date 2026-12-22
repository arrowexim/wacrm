// Website checkout: turn the storefront basket into a priced order.
// The browser only sends keys and quantities; every price comes from the
// server (the fixed price list or the CRM catalog), never from the page.

import { CATALOG_CODE, SAMPLE_KIT, PRICE_LIST, cleanEmail, type OrderInput, type QuoteLine, type ShippingMethod } from '@/lib/sales/pricing'
import type { ShipTo } from './paypal'

export const COUNTRY_CODES = (
  'AD AE AF AG AI AL AM AO AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CV CW CX CY CZ ' +
  'DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GT GU GW GY HK HN HR HT HU ID IE IL IM IN IO IQ IS IT ' +
  'JE JM JO JP KE KG KH KI KM KN KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE ' +
  'NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SZ TC TD ' +
  'TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG US UY UZ VA VC VE VG VI VN VU WF WS XK YE YT ZA ZM ZW'
).split(' ')

export interface BasketLineIn {
  key: string
  qty: number
}

export class CheckoutError extends Error {}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Basket keys ("straight_1b:16", "cat:<variant id>", "sample_kit") to order items. */
export function basketToOrder(raw: unknown, shipping: unknown, opts: { hair?: boolean } = { hair: true }): OrderInput {
  if (!Array.isArray(raw) || raw.length === 0) throw new CheckoutError('Your basket is empty.')
  if (raw.length > 50) throw new CheckoutError('Too many lines in one order.')
  if (shipping !== 'standard' && shipping !== 'express') throw new CheckoutError('Pick a shipping method.')
  const merged = new Map<string, number>()
  for (const l of raw as BasketLineIn[]) {
    const key = typeof l?.key === 'string' ? l.key.trim() : ''
    const qty = Number(l?.qty)
    if (!key || key.length > 80 || !Number.isInteger(qty) || qty < 1 || qty > 999) throw new CheckoutError('A line in your basket is not valid.')
    merged.set(key, Math.min(999, (merged.get(key) ?? 0) + qty))
  }
  const items: OrderInput['items'] = []
  for (const [key, qty] of merged) {
    // Price-list and sample-kit lines are ARROW EXIM's own; other stores sell catalog items only.
    if (!key.startsWith('cat:') && !opts.hair) throw new CheckoutError('A product in your basket is no longer for sale.')
    if (key === SAMPLE_KIT.code) {
      items.push({ product: SAMPLE_KIT.code, qty })
      continue
    }
    if (key.startsWith('cat:')) {
      const id = key.slice(4)
      if (!UUID.test(id)) throw new CheckoutError('A product in your basket is no longer for sale.')
      items.push({ product: CATALOG_CODE, variant_id: id, qty })
      continue
    }
    const [code, len] = key.split(':')
    const length = Number(len)
    if (!PRICE_LIST[code] || !PRICE_LIST[code].prices[length]) throw new CheckoutError('A product in your basket is no longer for sale.')
    items.push({ product: code, length, qty })
  }
  return { items, shipping: shipping as ShippingMethod }
}

/**
 * The priced lines with the product option each one sells, saved on the order
 * so the database can lower and restore that option's stock. A quote has one
 * line per item, in the same order.
 */
export function withVariants(lines: QuoteLine[], items: OrderInput['items']): (QuoteLine & { variantId?: string })[] {
  if (lines.length !== items.length) throw new Error('Quote lines and order items do not match')
  return lines.map((l, i) => (items[i].variant_id ? { ...l, variantId: String(items[i].variant_id).toLowerCase() } : l))
}

export interface Buyer {
  name: string
  email: string
  phone: string | null
  shipTo: ShipTo
  note: string | null
}

const text = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '')

export function cleanBuyer(b: Record<string, unknown> | null): Buyer {
  const name = text(b?.name, 120)
  const email = cleanEmail(b?.email)
  const phone = text(b?.phone, 40).replace(/[^\d+()\-\s]/g, '') || null
  const country = text(b?.country, 2).toUpperCase()
  const line1 = text(b?.line1, 200)
  const city = text(b?.city, 120)
  if (name.length < 2) throw new CheckoutError('Please enter your full name.')
  if (!email) throw new CheckoutError('Please enter a valid email address.')
  if (!COUNTRY_CODES.includes(country)) throw new CheckoutError('Please pick your country.')
  if (line1.length < 3) throw new CheckoutError('Please enter your street address.')
  if (city.length < 2) throw new CheckoutError('Please enter your city.')
  return {
    name,
    email,
    phone,
    note: text(b?.note, 1000) || null,
    shipTo: {
      name,
      line1,
      line2: text(b?.line2, 200) || undefined,
      city,
      state: text(b?.state, 120) || undefined,
      postcode: text(b?.postcode, 30) || undefined,
      country,
    },
  }
}

/** Short order number shoppers can quote: W2612-4KX9. */
export function orderNumber(now = new Date()): string {
  const yymm = `${String(now.getUTCFullYear()).slice(2)}${String(now.getUTCMonth() + 1).padStart(2, '0')}`
  const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'
  const bytes = crypto.getRandomValues(new Uint8Array(4))
  return `W${yymm}-${Array.from(bytes, (x) => alphabet[x % alphabet.length]).join('')}`
}
