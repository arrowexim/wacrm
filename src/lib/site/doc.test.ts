import { describe, expect, it } from 'vitest'
import { cleanDoc, cleanLink, defaultDoc, makeSection, migrateV1, MAX_BLOCKS } from './doc'
import { addableSections, SECTIONS, TEMPLATE_IDS } from './schema'

describe('cleanDoc', () => {
  it('gives a complete default for nothing', () => {
    const d = cleanDoc(null, { title: 'ARROW EXIM' })
    expect(d.v).toBe(2)
    expect(d.header.map((s) => s.type)).toContain('header')
    expect(d.footer.map((s) => s.type)).toEqual(['footer'])
    for (const t of TEMPLATE_IDS) expect(Array.isArray(d.templates[t])).toBe(true)
    expect(d.templates.product[0].type).toBe('main_product')
  })

  it('never puts hair wording or shipping promises in another business\'s store', () => {
    const words = JSON.stringify(cleanDoc(null, { title: 'Bakery' })) + JSON.stringify(defaultDoc({ title: 'Bakery' }))
    expect(words).not.toMatch(/\bhair\b|wigs|closures|10–30|free shipping/i)
    expect(JSON.stringify(cleanDoc(null, { hair: true }))).toMatch(/raw human hair/)
  })

  it('keeps a valid document unchanged', () => {
    const d = defaultDoc({ title: 'X' })
    expect(cleanDoc(JSON.parse(JSON.stringify(d)))).toEqual(d)
  })

  it('drops unknown sections, wrong groups and duplicates of single sections', () => {
    const d = defaultDoc()
    const raw = JSON.parse(JSON.stringify(d))
    raw.templates.home.push({ type: 'evil' }, { type: 'header' }, { ...raw.templates.home[2], id: 's_dup' })
    raw.templates.home.push({ type: 'main_product' }) // product-only section on home
    const c = cleanDoc(raw)
    expect(c.templates.home.map((s) => s.type)).toEqual(d.templates.home.map((s) => s.type))
  })

  it('puts back required sections', () => {
    const raw = JSON.parse(JSON.stringify(defaultDoc()))
    raw.header = []
    raw.templates.product = []
    const c = cleanDoc(raw)
    expect(c.header.map((s) => s.type)).toEqual(['header'])
    expect(c.templates.product.map((s) => s.type)).toEqual(['main_product'])
  })

  it('cleans every setting by its field type', () => {
    const raw = JSON.parse(JSON.stringify(defaultDoc()))
    const banner = raw.templates.home[0]
    Object.assign(banner.settings, { overlay: 999, height: 'Huge', image: 'javascript:alert(1)', scheme: 9, sneaky: 'x' })
    banner.blocks[2].settings.link = 'javascript:alert(1)'
    const c = cleanDoc(raw).templates.home[0]
    expect(c.settings.overlay).toBe(90)
    expect(c.settings.height).toBe('Medium')
    expect(c.settings.image).toBe('')
    expect(c.settings.scheme).toBe(1)
    expect(c.settings.sneaky).toBeUndefined()
    expect(c.blocks[2].settings.link).toBe('')
  })

  it('caps blocks per type and in total', () => {
    const s = makeSection('faq')
    const raw = JSON.parse(JSON.stringify(defaultDoc()))
    raw.templates.home = [{ ...s, blocks: Array.from({ length: 80 }, () => ({ type: 'question', settings: {} })) }]
    expect(cleanDoc(raw).templates.home[0].blocks.length).toBeLessThanOrEqual(Math.min(20, MAX_BLOCKS))
    raw.templates.home = [{ ...makeSection('image_banner'), blocks: [1, 2, 3].map(() => ({ type: 'heading' })) }]
    expect(cleanDoc(raw).templates.home[0].blocks.length).toBe(2)
  })
})

describe('cleanLink', () => {
  it('allows store paths, anchors and safe external links only', () => {
    expect(cleanLink('/collections/all')).toBe('/collections/all')
    expect(cleanLink('/pages/about#faq')).toBe('/pages/about#faq')
    expect(cleanLink('#prices')).toBe('#prices')
    expect(cleanLink('https://wa.me/91')).toBe('https://wa.me/91')
    expect(cleanLink('mailto:sales@x.com')).toBe('mailto:sales@x.com')
    expect(cleanLink('javascript:alert(1)')).toBe('')
    expect(cleanLink('//evil.com')).toBe('')
    expect(cleanLink('/a b')).toBe('')
  })
})

describe('migrateV1', () => {
  it('carries the old headline, theme, store details and section order', () => {
    const d = migrateV1({ theme: 'maison', headline: 'Hello', tagline: 'Since forever', email: 'a@b.co', sinceYear: '2011', countries: '30+', faq: [{ q: 'Q?', a: 'A' }], sections: [{ id: 'prices', on: true }, { id: 'hero', on: false }] }, 'Shop', true)
    expect(d.theme.preset).toBe('maison')
    expect(d.store.email).toBe('a@b.co')
    expect(d.templates.home[0].type).toBe('price_list')
    expect(d.templates.home[1].type).toBe('image_banner')
    expect(d.templates.home[1].on).toBe(false)
    expect(d.templates.home[1].blocks[0].settings.text).toBe('Hello')
    expect(d.templates.home.some((s) => s.type === 'trust_badges' && s.blocks.some((b) => b.settings.label === 'countries served'))).toBe(true)
    expect(d.templates.home.find((s) => s.type === 'faq')?.blocks[0].settings.q).toBe('Q?')
  })
})

describe('schema', () => {
  it('lists addable sections per group and template', () => {
    expect(addableSections('template', 'home')).not.toContain('main_product')
    expect(addableSections('header', 'home')).toEqual(['announcement_bar', 'header'])
    for (const [k, d] of Object.entries(SECTIONS)) for (const b of d.defaultBlocks ?? []) expect(d.blocks?.[b.type], k).toBeTruthy()
  })
})

import { cleanCss, cleanTheme, SCHEMES } from './doc'
describe('cleanTheme', () => {
  it('fills defaults from the preset and keeps valid choices', () => {
    const t = cleanTheme({ preset: 'maison', heading_font: 'Classic', body_size: 40, card_ratio: 'Portrait', social: { instagram: 'https://instagram.com/arrowexim', facebook: 'http://x.com' } })
    expect(t.schemes).toEqual(SCHEMES.maison)
    expect(t.heading_font).toBe('Classic')
    expect(t.body_size).toBe(18)
    expect(t.card_ratio).toBe('Portrait')
    expect(t.social.instagram).toBe('https://instagram.com/arrowexim')
    expect(t.social.facebook).toBe('')
  })
  it('keeps a valid badge price and turns anything else off', () => {
    expect(cleanTheme({}).card_under).toBe(0)
    expect(cleanTheme({ card_under: 49.999 }).card_under).toBe(50)
    for (const bad of ['', null, -5, 'abc']) expect(cleanTheme({ card_under: bad }).card_under).toBe(0)
  })
  it('keeps edited colours and rejects bad ones', () => {
    const good = SCHEMES.lustre.map((x) => [...x])
    good[0][0] = '#ABCDEF'
    expect(cleanTheme({ schemes: good }).schemes[0][0]).toBe('#abcdef')
    const bad = SCHEMES.lustre.map((x) => [...x])
    bad[1][0] = 'red; background: url(x)'
    expect(cleanTheme({ schemes: bad }).schemes[1]).toEqual(SCHEMES.lustre[1])
  })
  it('strips dangerous CSS', () => {
    const css = cleanCss('h1{color:red}</style><script>x</script>@import url(evil.css); a{background:url(javascript:alert(1))}')
    expect(css).not.toMatch(/<|@import|javascript:/i)
    expect(css).toContain('h1{color:red}')
  })
})

import { cleanVideo, parseVideo } from './doc'
describe('video links', () => {
  it('reads YouTube, Vimeo and mp4 links only', () => {
    expect(parseVideo('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toEqual({ kind: 'youtube', id: 'dQw4w9WgXcQ' })
    expect(parseVideo('https://youtube.com/shorts/dQw4w9WgXcQ')).toEqual({ kind: 'youtube', id: 'dQw4w9WgXcQ' })
    expect(parseVideo('https://vimeo.com/123456789')).toEqual({ kind: 'vimeo', id: '123456789' })
    expect(parseVideo('https://cdn.x.com/a.mp4')).toEqual({ kind: 'file', url: 'https://cdn.x.com/a.mp4' })
    expect(cleanVideo('javascript:alert(1)')).toBe('')
    expect(cleanVideo('https://evil.com/page')).toBe('')
  })
  it('keeps only product ids in product fields', () => {
    const raw = JSON.parse(JSON.stringify(defaultDoc()))
    raw.templates.home = [{ ...makeSection('featured_product'), settings: { product: '"><script>' } }]
    expect(cleanDoc(raw).templates.home[0].settings.product).toBe('')
  })
})

describe('theme presets', () => {
  it('every preset builds a clean document with its own look and demo home page', async () => {
    const { THEMES } = await import('./config')
    for (const t of THEMES) {
      const d = defaultDoc({ title: 'Test', theme: t })
      expect(cleanDoc(JSON.parse(JSON.stringify(d)))).toEqual(d)
      expect(d.theme.preset).toBe(t)
      expect(d.theme.schemes).toHaveLength(5)
      expect(d.templates.home.length).toBeGreaterThan(3)
      expect(JSON.stringify(d)).not.toMatch(/lorem|ipsum/i)
    }
    expect(defaultDoc({ theme: 'atelier' }).theme.heading_font).toBe('Theme default')
    expect(defaultDoc({ theme: 'atelier' }).theme.width).toBe('Narrow')
    expect(defaultDoc({ theme: 'velocity' }).templates.home[0].type).toBe('slideshow')
  })
})
