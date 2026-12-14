// Demo photos for a theme: a new theme's empty photo spots are filled
// with the store's own pictures (price-list photos, gallery, products),
// so it never starts out as plain colour blocks. Only empty spots are
// filled; the owner can replace any of them.

import type { SiteDoc } from './doc'
import type { StoreData, StoreProduct } from './data'
import { collectionHandle } from './doc'
import { defaultContent, newPost } from './content'
import { PREMIUM_COPY, PREMIUM_DEMO, productImage, themeImage, type PremiumId } from './premium'

/** Photos already used in a theme's banners, slides and image sections. */
export function docPhotos(doc: SiteDoc | null | undefined): string[] {
  if (!doc) return []
  const out: string[] = []
  for (const s of Object.values(doc.templates).flat()) {
    if (s.type === 'image_banner' || s.type === 'image_with_text') out.push(String(s.settings.image ?? ''))
    for (const b of s.blocks) if (b.type === 'slide' || b.type === 'image' || b.type === 'column') out.push(String(b.settings.image ?? ''))
  }
  return out
}

/** The store's photos, best first: the live theme's own banner photos, then the gallery, price list and products. */
export function storePhotos(data: Pick<StoreData, 'priceRows' | 'gallery' | 'products'> & { doc?: SiteDoc | null }): string[] {
  const all = [
    ...docPhotos(data.doc),
    ...data.gallery.map((g) => g.image),
    ...data.priceRows.map((r) => r.photo ?? ''),
    ...data.products.map((p) => p.image ?? ''),
  ].filter((u): u is string => typeof u === 'string' && u.startsWith('https://'))
  return [...new Set(all)].slice(0, 40)
}

/** Fill empty photo fields with the store's photos, in turn. Returns a new document. */
export function fillDemoImages(input: SiteDoc, photos: string[]): SiteDoc {
  if (!photos.length) return input
  const doc = JSON.parse(JSON.stringify(input)) as SiteDoc
  let i = 0
  const next = () => photos[i++ % photos.length]
  const sections = [...Object.values(doc.templates).flat()]
  for (const s of sections) {
    switch (s.type) {
      case 'image_banner':
      case 'image_with_text':
        if (!s.settings.image) s.settings.image = next()
        break
      case 'slideshow':
        for (const b of s.blocks) if (b.type === 'slide' && !b.settings.image) b.settings.image = next()
        break
      case 'collage':
        for (const b of s.blocks) if ((b.type === 'image' || b.type === 'collection') && !b.settings.image) b.settings.image = next()
        break
      case 'multicolumn':
        for (const b of s.blocks) if (b.type === 'column' && !b.settings.image) b.settings.image = next()
        break
      case 'video':
        if (!s.settings.cover) s.settings.cover = next()
        break
    }
  }
  return doc
}

/**
 * A premium theme's own demo store: its brand name, sample products,
 * photo wall and journal posts, on top of the owner's store (for its
 * WhatsApp link and settings). Used only to preview the theme.
 */
export function premiumDemoStore(id: PremiumId, base: StoreData): StoreData {
  const demo = PREMIUM_DEMO[id]
  const copy = PREMIUM_COPY[id]
  const products: StoreProduct[] = demo.products.map((x, i) => ({
    id: `00000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`,
    name: x.name,
    image: productImage(id, i),
    category: x.category,
    handle: collectionHandle(x.category),
    description: x.description,
    options: (x.options?.length ? x.options : ['Default']).map((o, j) => ({ id: `demo-${i}-${j}`, name: o, price: x.price })),
  }))
  const collections = [...new Map(products.map((x) => [x.handle!, x.category!])).entries()].map(([handle, name]) => ({ handle, name }))
  const shots = ['hero', 'story', 'feature', 'hero-2', 'p1', 'p2', 'p3', 'p6']
  const content = defaultContent()
  content.posts = copy.posts.map((x, i) => ({
    ...newPost(x.title),
    handle: x.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
    image: themeImage(id, ['story', 'feature', 'hero-2'][i] ?? 'hero'),
    excerpt: x.excerpt,
    body: x.body,
    author: demo.brand,
    published: true,
  }))
  content.prefs = { ...content.prefs, title: demo.brand }
  return {
    ...base,
    title: demo.brand,
    priceRows: [],
    products,
    collections,
    gallery: shots.map((s, i) => ({ key: `demo-${i}`, image: themeImage(id, s), caption: demo.brand, url: '' })),
    content,
  }
}
