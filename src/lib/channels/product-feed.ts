// ============================================================
// Product feed for Google free listings / Shopping and the Meta
// catalog (WhatsApp, Instagram and Facebook shops).
//
// One RSS 2.0 file in Google's product format; Meta reads the same
// format. Every product option is one item, grouped by product, with
// OrchidBird's own price and stock. Google and Meta fetch the private
// feed link on a schedule, so no keys are stored.
// ============================================================

export interface FeedProduct {
  id: string
  name: string
  description: string | null
  image_url: string | null
  page_url: string | null
  price: number | null
  price_currency: string
  category: string | null
  feed_hidden: boolean
  active: boolean
}

export interface FeedVariant {
  id: string
  product_id: string
  name: string
  sku: string | null
  price: number | null
  qty: number
}

export interface FeedItem {
  id: string
  groupId: string | null
  title: string
  description: string
  link: string
  image: string
  price: string
  availability: 'in_stock' | 'out_of_stock'
  brand: string
  option: string | null
}

export type SkipReason = 'no_page' | 'no_photo' | 'no_price' | 'hidden'

export interface FeedBuild {
  items: FeedItem[]
  skipped: Record<SkipReason, number>
  products: number
}

const isDefault = (n: string) => !n || n.toLowerCase() === 'default'

/**
 * Items for the feed. `tracked` says, per variant, whether its store
 * counts stock; untracked options (made to order) always show in stock.
 */
export function buildFeed(
  products: FeedProduct[],
  variants: FeedVariant[],
  opts: { brand: string; tracked?: Map<string, boolean | null> },
): FeedBuild {
  const skipped: Record<SkipReason, number> = { no_page: 0, no_photo: 0, no_price: 0, hidden: 0 }
  const byProduct = new Map<string, FeedVariant[]>()
  for (const v of variants) {
    const list = byProduct.get(v.product_id) ?? []
    list.push(v)
    byProduct.set(v.product_id, list)
  }
  const items: FeedItem[] = []
  let productCount = 0
  for (const p of products) {
    const vs = byProduct.get(p.id) ?? []
    if (!vs.length) continue
    if (!p.active || p.feed_hidden) {
      skipped.hidden += vs.length
      continue
    }
    if (!p.page_url || !/^https?:\/\//.test(p.page_url)) {
      skipped.no_page += vs.length
      continue
    }
    if (!p.image_url || !/^https?:\/\//.test(p.image_url)) {
      skipped.no_photo += vs.length
      continue
    }
    const grouped = vs.length > 1 || !isDefault(vs[0].name)
    let added = 0
    for (const v of vs) {
      const price = v.price ?? p.price
      if (price == null || !(price > 0)) {
        skipped.no_price++
        continue
      }
      const tracked = opts.tracked?.get(v.id)
      const inStock = v.qty > 0 || tracked !== true
      items.push({
        id: (v.sku?.trim() || v.id).slice(0, 50),
        groupId: grouped ? p.id : null,
        title: (isDefault(v.name) ? p.name : `${p.name} - ${v.name}`).slice(0, 150),
        description: (p.description?.trim() || p.name).slice(0, 5000),
        link: p.page_url,
        image: p.image_url,
        price: `${price.toFixed(2)} ${p.price_currency || 'USD'}`,
        availability: inStock ? 'in_stock' : 'out_of_stock',
        brand: opts.brand,
        option: isDefault(v.name) ? null : v.name.slice(0, 100),
      })
      added++
    }
    if (added) productCount++
  }
  // Ids must be unique in a feed; a repeated SKU falls back to the option id.
  const seen = new Set<string>()
  for (const it of items) {
    if (seen.has(it.id)) it.id = `${it.id}-${seen.size}`.slice(0, 50)
    seen.add(it.id)
  }
  return { items, skipped, products: productCount }
}

const xml = (s: string) =>
  s
    // Characters XML 1.0 does not allow.
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')

export function feedXml(items: FeedItem[], meta: { title: string; link: string }): string {
  const out: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">',
    '<channel>',
    `<title>${xml(meta.title)}</title>`,
    `<link>${xml(meta.link)}</link>`,
    `<description>${xml(meta.title)} products</description>`,
  ]
  for (const it of items) {
    out.push(
      '<item>',
      `<g:id>${xml(it.id)}</g:id>`,
      ...(it.groupId ? [`<g:item_group_id>${xml(it.groupId)}</g:item_group_id>`] : []),
      `<g:title>${xml(it.title)}</g:title>`,
      `<g:description>${xml(it.description)}</g:description>`,
      `<g:link>${xml(it.link)}</g:link>`,
      `<g:image_link>${xml(it.image)}</g:image_link>`,
      `<g:price>${xml(it.price)}</g:price>`,
      `<g:availability>${it.availability}</g:availability>`,
      `<g:condition>new</g:condition>`,
      `<g:brand>${xml(it.brand)}</g:brand>`,
      `<g:identifier_exists>no</g:identifier_exists>`,
      ...(it.option ? [`<g:size>${xml(it.option)}</g:size>`] : []),
      '</item>',
    )
  }
  out.push('</channel>', '</rss>')
  return out.join('\n')
}

/** Who read the feed, from its user agent. */
export function feedReader(ua: string | null): 'google' | 'meta' | null {
  if (!ua) return null
  if (/Google|Feedfetcher/i.test(ua)) return 'google'
  if (/facebook|meta-externalagent|FacebookBot/i.test(ua)) return 'meta'
  return null
}
