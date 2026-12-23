import { describe, expect, it } from 'vitest'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { THEME_INFO, THEMES } from './config'
import { cleanDoc, defaultDoc } from './doc'
import { premiumDemoStore, docPhotos } from './demo'
import { isPalette, photoFolder, PREMIUM_COPY, PREMIUM_DEMO, PREMIUM_IDS } from './premium'
import { PALETTES, contrast, paletteSchemes } from './premium-palettes'
import { GUIDE_COPY, homeOrder, LAYOUTS } from './premium-layouts'
import { PALETTE_PRODUCTS } from './palette-products'
import type { StoreData } from './data'

const ALL = ['slideshow', 'trust_badges', 'collection_list', 'featured_collection', 'image_with_text', 'featured_product', 'multicolumn', 'image_banner', 'collage', 'rich_text', 'video', 'photo_gallery', 'faq', 'blog_posts', 'newsletter', 'contact_form']
const FILES = ['hero', 'hero-2', 'story', 'feature', 'p1', 'p2', 'p3', 'p4', 'p5', 'p6']

describe('premium themes', () => {
  it('no two themes share a home page order, guide heading or steps look', () => {
    const orders = PREMIUM_IDS.map((id) => homeOrder(id).join())
    expect(new Set(orders).size).toBe(PREMIUM_IDS.length)
    for (const id of PREMIUM_IDS) expect(new Set(homeOrder(id)).size, id).toBe(21)
    expect(new Set(PREMIUM_IDS.map((id) => GUIDE_COPY[id][1])).size).toBe(PREMIUM_IDS.length)
    expect(Object.values(LAYOUTS).flatMap((l) => l.themes).sort()).toEqual([...PREMIUM_IDS].sort())
  })
  it('rebranded words are never doubled', () => {
    for (const id of PREMIUM_IDS) expect(PREMIUM_COPY[id].gallery, id).not.toMatch(/#.*\s/)
  })

  for (const id of PREMIUM_IDS) {
    it(`${id}: fully loaded home, pages and photos`, () => {
      expect(THEME_INFO[id].premium).toBe(true)
      const doc = defaultDoc({ title: PREMIUM_DEMO[id].brand, theme: id })
      const types = new Set(doc.templates.home.map((s) => s.type))
      for (const t of ALL) expect(types, t).toContain(isPalette(id) && t === 'slideshow' ? 'split_hero' : t)
      expect(doc.templates.about.length).toBeGreaterThan(2)
      expect(doc.templates.contact.map((s) => s.type)).toContain('contact_form')
      // survives cleaning (what gets saved)
      const clean = cleanDoc(JSON.parse(JSON.stringify(doc)))
      expect(clean.templates.home.length).toBe(doc.templates.home.length)
      // every photo is the theme's own and exists in public/
      const photos = docPhotos(doc).filter(Boolean)
      expect(photos.length).toBeGreaterThan(6)
      const folders = new Set(FILES.map((f) => photoFolder(id, f)).concat(id))
      for (const u of photos) expect([...folders].some((d) => u.includes(`/themes/${d}/`)), u).toBe(true)
      for (const f of FILES) expect(existsSync(join(process.cwd(), 'public/themes', photoFolder(id, f), `${f}.jpg`)), `${id}/${f}`).toBe(true)
      // no hair words in a non-hair theme
      if (id !== 'tresses' && id !== 'bloom') expect(JSON.stringify(PREMIUM_COPY[id]) + JSON.stringify(PREMIUM_DEMO[id])).not.toMatch(/\bhair|wig|bundle\b/i)
    })
  }

  it('palette themes: readable text on every scheme', () => {
    for (const [id, t] of Object.entries(PALETTES)) {
      paletteSchemes(t).forEach(([bg, text, btn, btnText], i) => {
        expect(contrast(bg, text), `${id} scheme ${i} text`).toBeGreaterThanOrEqual(4.5)
        expect(contrast(btn, btnText), `${id} scheme ${i} button`).toBeGreaterThanOrEqual(3)
      })
    }
  })

  it('palette themes: the palette runs down the whole page', () => {
    for (const id of Object.keys(PALETTES)) {
      const doc = defaultDoc({ theme: id as never })
      const used = new Set(doc.templates.home.map((s) => s.settings.scheme))
      for (const n of [0, 1, 2, 3, 4]) expect(used, `${id} scheme ${n}`).toContain(n)
      expect(doc.footer[0].settings.scheme).toBe(3)
      const [deep, light, accent] = PALETTES[id as keyof typeof PALETTES].palette
      const bgs = doc.theme.schemes.map((x) => x[0])
      expect(bgs.some((b) => b === deep || b === light), id).toBe(true)
      expect(doc.theme.schemes.some((x) => x.includes(accent)), id).toBe(true)
    }
  })

  it('theme text makes no promises for the owner', () => {
    // Returns, delivery terms, warranties, freebies and discounts are the owner's to write.
    const PROMISE = /(?<!-)\bfree (?!from\b|edge\b)|complimentary|warranty (?!and we)|guarantee|money.back|no questions asked|\d+.(day|night|month|year)s?.(returns?|trial|warranty|delivery)|(same|next|\d+)[- ]day delivery|within \d+ (days|hours)|lifetime|for life\b|\d+% off|save \d+%|discount|over \$\d+|working days|ships? (within|the same|today)|trial/i
    const strings = (v: unknown): string[] => (typeof v === 'string' ? [v] : v && typeof v === 'object' ? Object.values(v).flatMap(strings) : [])
    for (const s of strings(PALETTE_PRODUCTS)) expect(s).not.toMatch(PROMISE)
    for (const list of Object.values(PALETTE_PRODUCTS)) expect(list).toHaveLength(6)
    for (const id of PREMIUM_IDS) for (const s of strings([PREMIUM_COPY[id], PREMIUM_DEMO[id].products])) expect(s, `${id}: ${s}`).not.toMatch(PROMISE)
    for (const id of THEMES) for (const s of strings([THEME_INFO[id].description, THEME_INFO[id].features, defaultDoc({ theme: id })])) expect(s, `${id}: ${s}`).not.toMatch(PROMISE)
  })

  it('demo store swaps in the theme brand, products and journal', () => {
    const base = { title: 'Arrow', whatsapp: '1', products: [], collections: [], gallery: [], priceRows: [{}] } as unknown as StoreData
    const s = premiumDemoStore('ember', base)
    expect(s.title).toBe('Ember Roasters')
    expect(s.products).toHaveLength(6)
    expect(s.collections.length).toBeGreaterThan(1)
    expect(s.priceRows).toEqual([])
    expect(s.content.posts).toHaveLength(3)
    expect(s.gallery.length).toBe(8)
  })
})
