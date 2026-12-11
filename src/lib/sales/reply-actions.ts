// ============================================================
// Action tags the sales bot may add to a reply.
//
//   [[PHOTO wavy]]                       send that product photo
//   [[ORDER {"items":[...],"shipping":"express","email":"a@b.com"}]]   create a payment link (and email the invoice)
//
// Tags are stripped from the text the customer sees.
// ============================================================

import { PRODUCT_PHOTOS } from './product-photos'
import { cleanEmail, type OrderInput } from './pricing'

export const MAX_PHOTOS_PER_REPLY = 2

export interface ReplyActions {
  text: string
  photos: string[]
  order: OrderInput | null
  /** An ORDER tag was present but could not be parsed. */
  orderInvalid: boolean
}

const PHOTO_RE = /\[\[\s*PHOTO\s+([a-z0-9_]+)\s*\]\]/gi
const ORDER_RE = /\[\[\s*ORDER\s+(\{[\s\S]*?\})\s*\]\]/i

export function parseReplyActions(raw: string): ReplyActions {
  let text = raw ?? ''
  const photos: string[] = []
  for (const m of text.matchAll(PHOTO_RE)) {
    const key = m[1].toLowerCase()
    if (PRODUCT_PHOTOS[key] && !photos.includes(key) && photos.length < MAX_PHOTOS_PER_REPLY) {
      photos.push(key)
    }
  }
  text = text.replace(PHOTO_RE, '')

  let order: OrderInput | null = null
  let orderInvalid = false
  const om = text.match(ORDER_RE)
  if (om) {
    try {
      const parsed = JSON.parse(om[1])
      if (parsed && Array.isArray(parsed.items)) {
        // Keep only the fields the bot may set: a price or "catalog"
        // block from the model is dropped and filled from the CRM later.
        const items = (parsed.items as Record<string, unknown>[]).map((i) => ({
          product: String(i?.product ?? ''),
          ...(i?.length !== undefined ? { length: Number(i.length) } : {}),
          qty: Number(i?.qty),
          ...(i?.variant_id ? { variant_id: String(i.variant_id) } : {}),
        }))
        order = { items, shipping: parsed.shipping, email: cleanEmail(parsed.email) }
      } else {
        orderInvalid = true
      }
    } catch {
      orderInvalid = true
    }
    text = text.replace(ORDER_RE, '')
  }
  // Any other stray [[...]] tag never reaches the customer.
  text = text.replace(/\[\[[^\]]*\]\]/g, '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim()
  return { text, photos, order, orderInvalid }
}
