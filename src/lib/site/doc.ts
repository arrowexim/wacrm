// ============================================================
// The website document (version 2): theme, store details, and the
// sections + blocks of the header, footer and each page template.
// Stored as JSON in catalogue_links.site. cleanDoc() turns anything
// (an old v1 config, an API body, a hand-edited row) into a valid
// document, so the public page never renders unchecked input.
// ============================================================

import { cleanHandle, cleanSite, cleanUrl, THEMES, type ThemeId } from './config'
import { fieldDefaults, SECTIONS, TEMPLATE_IDS, type Field, type GroupId, type TemplateId } from './schema'

export interface Block {
  id: string
  type: string
  on: boolean
  settings: Record<string, unknown>
}
export interface Section {
  id: string
  type: string
  on: boolean
  settings: Record<string, unknown>
  blocks: Block[]
}
export interface StoreInfo {
  email: string
  address: string
  hours: string
  instagram: string
}
export const HEADING_FONTS = ['Theme default', 'Serif', 'Sans', 'Classic'] as const
export const BODY_FONTS = ['Sans', 'Serif'] as const
export const SCALES = ['Small', 'Normal', 'Large'] as const
export const BUTTON_SHAPES = ['Square', 'Rounded', 'Pill'] as const
export const PAGE_WIDTHS = ['Narrow', 'Normal', 'Wide'] as const
export const SPACINGS = ['Compact', 'Normal', 'Spacious'] as const
export const CARD_RATIOS = ['Square', 'Portrait', 'Natural'] as const
export const CARD_STYLES = ['Plain', 'Card'] as const
export const SOCIALS = ['instagram', 'facebook', 'youtube', 'tiktok', 'pinterest', 'x', 'linkedin'] as const
export type Social = (typeof SOCIALS)[number]
export const SOCIAL_LABELS: Record<Social, string> = { instagram: 'Instagram', facebook: 'Facebook', youtube: 'YouTube', tiktok: 'TikTok', pinterest: 'Pinterest', x: 'X (Twitter)', linkedin: 'LinkedIn' }

export interface ThemeSettings {
  name: string
  preset: ThemeId
  /** Five colour schemes; sections pick one. Start from the preset's. */
  schemes: Scheme[]
  heading_font: (typeof HEADING_FONTS)[number]
  body_font: (typeof BODY_FONTS)[number]
  heading_scale: (typeof SCALES)[number]
  body_size: number
  buttons: (typeof BUTTON_SHAPES)[number]
  width: (typeof PAGE_WIDTHS)[number]
  spacing: (typeof SPACINGS)[number]
  card_ratio: (typeof CARD_RATIOS)[number]
  card_style: (typeof CARD_STYLES)[number]
  animations: boolean
  basket: boolean
  favicon: string
  social: Record<Social, string>
  custom_css: string
}
export interface SiteDoc {
  v: 2
  theme: ThemeSettings
  store: StoreInfo
  header: Section[]
  footer: Section[]
  templates: Record<TemplateId, Section[]>
}

export const MAX_SECTIONS = 25
export const MAX_BLOCKS = 50

// ---------- colour schemes per theme preset ----------
// [background, text, button background, button text, card surface]
export type Scheme = [string, string, string, string, string]
export const SCHEMES: Record<ThemeId, Scheme[]> = {
  lustre: [
    ['#120c20', '#f4efff', '#ffffff', '#120c20', '#1c1430'],
    ['#faf8f4', '#1b1722', '#1b1722', '#ffffff', '#ffffff'],
    ['#5b3df0', '#ffffff', '#ffffff', '#3b2a9c', '#6e55f2'],
    ['#0b0b0b', '#ffffff', '#ffffff', '#0b0b0b', '#1a1a1a'],
    ['#fde9ef', '#2a1720', '#be185d', '#ffffff', '#ffffff'],
  ],
  maison: [
    ['#faf8f4', '#1b1722', '#1b1722', '#ffffff', '#ffffff'],
    ['#ffffff', '#1b1722', '#5b3df0', '#ffffff', '#faf8f4'],
    ['#1b1722', '#faf8f4', '#faf8f4', '#1b1722', '#2b2633'],
    ['#f2ece2', '#2b2118', '#2b2118', '#ffffff', '#ffffff'],
    ['#efe7f7', '#2a1d44', '#2a1d44', '#ffffff', '#ffffff'],
  ],
  wholesale: [
    ['#ffffff', '#0f172a', '#0f766e', '#ffffff', '#f8fafc'],
    ['#f8fafc', '#0f172a', '#0f172a', '#ffffff', '#ffffff'],
    ['#0f172a', '#f8fafc', '#14b8a6', '#0f172a', '#1e293b'],
    ['#0f766e', '#ffffff', '#ffffff', '#0f766e', '#14857c'],
    ['#f1f5f9', '#0f172a', '#0f766e', '#ffffff', '#ffffff'],
  ],
}
export const SERIF_STACK = 'var(--font-site-serif), Georgia, serif'
export const SANS_STACK = 'var(--font-site-sans), Inter, system-ui, sans-serif'
export const PRESET_FONTS: Record<ThemeId, { heading: string; serif: boolean }> = {
  lustre: { heading: 'var(--font-site-sans), Inter, system-ui, sans-serif', serif: false },
  maison: { heading: 'var(--font-site-serif), Georgia, serif', serif: true },
  wholesale: { heading: 'Inter, system-ui, sans-serif', serif: false },
}

// ---------- ids ----------
export function newId(prefix = 's'): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`
}
const ID_RE = /^[a-z]_[a-z0-9]{1,16}$/

// ---------- value cleaning ----------
export type VideoSource = { kind: 'youtube' | 'vimeo'; id: string } | { kind: 'file'; url: string } | null

/** YouTube / Vimeo page link or an https .mp4/.webm file; anything else is dropped. */
export function parseVideo(url: string): VideoSource {
  if (!url) return null
  const yt = /^https:\/\/(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/.exec(url)
  if (yt) return { kind: 'youtube', id: yt[1] }
  const vm = /^https:\/\/(?:www\.|player\.)?vimeo\.com\/(?:video\/)?(\d{5,12})/.exec(url)
  if (vm) return { kind: 'vimeo', id: vm[1] }
  if (/^https:\/\/[^\s"'<>]+\.(mp4|webm)(\?[^\s"'<>]*)?$/i.test(url)) return { kind: 'file', url }
  return null
}
export function cleanVideo(v: unknown): string {
  const s = typeof v === 'string' ? v.trim().slice(0, 500) : ''
  return parseVideo(s) ? s : ''
}

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\u0000/g, '').trim().slice(0, max) : '')

/** Internal path (/collections/all, /pages/about#faq), #anchor, or an external https/mailto/tel link. */
export function cleanLink(v: unknown): string {
  const s = str(v, 500)
  if (!s) return ''
  if (/^\/[A-Za-z0-9\-_/]*(#[A-Za-z0-9\-_]*)?$/.test(s)) return s
  if (/^#[A-Za-z0-9\-_]+$/.test(s)) return s
  if (/^mailto:[^\s<>"']+$/i.test(s) || /^tel:\+?[0-9 ()-]{4,20}$/i.test(s)) return s
  const u = cleanUrl(s)
  return u.startsWith('https://') || u.startsWith('http://') ? u : ''
}

export function cleanField(f: Field, v: unknown): unknown {
  switch (f.type) {
    case 'text':
      return v === undefined ? (f.default ?? '') : str(v, f.max ?? 200)
    case 'textarea':
      return v === undefined ? (f.default ?? '') : str(v, f.max ?? 2000)
    case 'richtext':
      return v === undefined ? (f.default ?? '') : str(v, 4000)
    case 'image':
      return cleanUrl(v)
    case 'link':
      return v === undefined ? (f.default ?? '') : cleanLink(v)
    case 'select':
      return typeof v === 'string' && f.options.includes(v) ? v : f.default
    case 'range': {
      const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN
      if (!Number.isFinite(n)) return f.default
      const step = f.step ?? 1
      return Math.min(f.max, Math.max(f.min, Math.round(n / step) * step))
    }
    case 'toggle':
      return typeof v === 'boolean' ? v : f.default
    case 'scheme':
      return Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 4 ? v : f.default
    case 'product': {
      const s = str(v, 40)
      return /^[0-9a-f-]{36}$/i.test(s) ? s : ''
    }
    case 'video':
      return cleanVideo(v)
    case 'collection': {
      const s = str(v, 60)
      return s === 'all' || /^[a-z0-9][a-z0-9-]{0,59}$/.test(s) ? s : (f.default ?? 'all')
    }
  }
}

function cleanSettings(fields: Field[], raw: unknown): Record<string, unknown> {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const out: Record<string, unknown> = {}
  for (const f of fields) out[f.id] = cleanField(f, r[f.id])
  return out
}

// ---------- building ----------
export function makeBlock(sectionType: string, type: string, settings?: Record<string, unknown>): Block {
  const def = SECTIONS[sectionType].blocks![type]
  return { id: newId('b'), type, on: true, settings: cleanSettings(def.fields, { ...fieldDefaults(def.fields), ...settings }) }
}

export function makeSection(type: string, settings?: Record<string, unknown>, blocks?: { type: string; settings?: Record<string, unknown> }[]): Section {
  const def = SECTIONS[type]
  return {
    id: newId('s'),
    type,
    on: true,
    settings: cleanSettings(def.fields, { ...fieldDefaults(def.fields), ...settings }),
    blocks: (blocks ?? def.defaultBlocks ?? []).map((b) => makeBlock(type, b.type, b.settings)),
  }
}

export function defaultTheme(preset: ThemeId): ThemeSettings {
  return {
    name: THEME_NAMES[preset],
    preset,
    schemes: SCHEMES[preset].map((x) => [...x] as Scheme),
    heading_font: 'Theme default',
    body_font: 'Sans',
    heading_scale: 'Normal',
    body_size: 15,
    buttons: preset === 'wholesale' ? 'Rounded' : 'Pill',
    width: 'Normal',
    spacing: 'Normal',
    card_ratio: 'Square',
    card_style: 'Plain',
    animations: true,
    basket: true,
    favicon: '',
    social: Object.fromEntries(SOCIALS.map((k) => [k, ''])) as Record<Social, string>,
    custom_css: '',
  }
}
const THEME_NAMES: Record<ThemeId, string> = { lustre: 'Lustre', maison: 'Maison', wholesale: 'Wholesale' }

export function defaultDoc(opts: { title?: string; theme?: ThemeId } = {}): SiteDoc {
  const title = opts.title ?? ''
  return {
    v: 2,
    theme: defaultTheme(opts.theme ?? 'lustre'),
    store: { email: '', address: '', hours: '', instagram: '' },
    header: [makeSection('announcement_bar'), makeSection('header', { logo_text: title })],
    footer: [makeSection('footer', { copyright: title ? `© ${title}` : '' })],
    templates: {
      home: [
        makeSection('image_banner'),
        makeSection('trust_badges'),
        makeSection('price_list'),
        makeSection('featured_collection'),
        makeSection('image_with_text'),
        makeSection('testimonials'),
        makeSection('faq'),
      ],
      product: [makeSection('main_product'), makeSection('featured_collection', { heading: 'You may also like' })],
      collection: [makeSection('main_collection')],
      about: [makeSection('image_with_text', {}, [{ type: 'heading', settings: { text: 'About us' } }, { type: 'text' }]), makeSection('trust_badges')],
      contact: [
        makeSection('rich_text', {}, [{ type: 'heading', settings: { text: 'Contact us', size: 'Large' } }, { type: 'text', settings: { text: 'Message us on WhatsApp or email us. We reply within a day.' } }]),
        makeSection('faq'),
      ],
      page: [makeSection('main_page')],
      blog: [makeSection('main_blog')],
      article: [makeSection('main_article'), makeSection('blog_posts', { heading: 'More from the blog' })],
    },
  }
}

// ---------- cleaning ----------
function cleanBlocks(sectionType: string, raw: unknown): Block[] {
  const defs = SECTIONS[sectionType].blocks ?? {}
  const counts: Record<string, number> = {}
  const out: Block[] = []
  for (const b of Array.isArray(raw) ? (raw as Record<string, unknown>[]) : []) {
    if (!b || typeof b !== 'object' || typeof b.type !== 'string') continue
    const def = defs[b.type]
    if (!def) continue
    counts[b.type] = (counts[b.type] ?? 0) + 1
    if (def.limit && counts[b.type] > def.limit) continue
    out.push({ id: typeof b.id === 'string' && ID_RE.test(b.id) ? b.id : newId('b'), type: b.type, on: b.on !== false, settings: cleanSettings(def.fields, b.settings) })
    if (out.length >= MAX_BLOCKS) break
  }
  return out
}

function cleanSections(raw: unknown, group: GroupId, template: TemplateId | null): Section[] {
  const seen = new Set<string>()
  const ids = new Set<string>()
  const out: Section[] = []
  for (const s of Array.isArray(raw) ? (raw as Record<string, unknown>[]) : []) {
    if (!s || typeof s !== 'object' || typeof s.type !== 'string') continue
    const def = SECTIONS[s.type]
    if (!def || def.group !== group) continue
    if (template && def.templates && !def.templates.includes(template)) continue
    if (def.single && seen.has(s.type)) continue
    seen.add(s.type)
    let id = typeof s.id === 'string' && ID_RE.test(s.id) ? s.id : newId('s')
    if (ids.has(id)) id = newId('s')
    ids.add(id)
    out.push({ id, type: s.type, on: s.on !== false || !!def.required, settings: cleanSettings(def.fields, s.settings), blocks: cleanBlocks(s.type, s.blocks) })
    if (out.length >= MAX_SECTIONS) break
  }
  return out
}

/** Put back a section the page can't work without. */
function ensure(list: Section[], type: string, atStart: boolean): Section[] {
  if (list.some((s) => s.type === type)) return list
  const s = makeSection(type)
  return atStart ? [s, ...list] : [...list, s]
}

export function cleanDoc(input: unknown, opts: { title?: string } = {}): SiteDoc {
  const b = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>
  if (b.v !== 2) return migrateV1(input, opts.title)
  const st = (b.store && typeof b.store === 'object' ? b.store : {}) as Record<string, unknown>
  const tpl = (b.templates && typeof b.templates === 'object' ? b.templates : {}) as Record<string, unknown>
  const base = defaultDoc({ title: opts.title })
  const templates = {} as Record<TemplateId, Section[]>
  for (const id of TEMPLATE_IDS) {
    templates[id] = id in tpl ? cleanSections(tpl[id], 'template', id) : base.templates[id]
  }
  templates.product = ensure(templates.product, 'main_product', true)
  templates.collection = ensure(templates.collection, 'main_collection', true)
  templates.page = ensure(templates.page, 'main_page', true)
  templates.blog = ensure(templates.blog, 'main_blog', true)
  templates.article = ensure(templates.article, 'main_article', true)
  return {
    v: 2,
    theme: cleanTheme(b.theme),
    store: { email: str(st.email, 200), address: str(st.address, 300), hours: str(st.hours, 200), instagram: cleanHandle(st.instagram) },
    header: ensure(cleanSections(b.header, 'header', null), 'header', false),
    footer: ensure(cleanSections(b.footer, 'footer', null), 'footer', false),
    templates,
  }
}

const HEX = /^#[0-9a-fA-F]{6}$/
const pick = <T extends string>(list: readonly T[], v: unknown, d: T): T => ((list as readonly string[]).includes(v as string) ? (v as T) : d)

/** Store-wide CSS: no imports, no scripts, no breaking out of the style tag. */
export function cleanCss(v: unknown): string {
  return str(v, 10000)
    .replace(/<\/?\s*style/gi, '')
    .replace(/@import[^;]*;?/gi, '')
    .replace(/expression\s*\(/gi, '')
    .replace(/javascript\s*:/gi, '')
    .replace(/behavior\s*:/gi, '')
    .replace(/-moz-binding/gi, '')
    .replace(/</g, '')
}

export function cleanTheme(raw: unknown): ThemeSettings {
  const t = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const preset = pick(THEMES, t.preset, 'lustre')
  const d = defaultTheme(preset)
  const schemes = Array.isArray(t.schemes) && t.schemes.length === 5
    ? (t.schemes as unknown[]).map((sc, i) => (Array.isArray(sc) && sc.length === 5 && sc.every((c) => typeof c === 'string' && HEX.test(c)) ? (sc.map((c: string) => c.toLowerCase()) as Scheme) : d.schemes[i]))
    : d.schemes
  const soc = (t.social && typeof t.social === 'object' ? t.social : {}) as Record<string, unknown>
  const size = Number(t.body_size)
  return {
    name: str(t.name, 60) || d.name,
    preset,
    schemes,
    heading_font: pick(HEADING_FONTS, t.heading_font, d.heading_font),
    body_font: pick(BODY_FONTS, t.body_font, d.body_font),
    heading_scale: pick(SCALES, t.heading_scale, d.heading_scale),
    body_size: Number.isFinite(size) ? Math.min(18, Math.max(13, Math.round(size))) : d.body_size,
    buttons: pick(BUTTON_SHAPES, t.buttons, d.buttons),
    width: pick(PAGE_WIDTHS, t.width, d.width),
    spacing: pick(SPACINGS, t.spacing, d.spacing),
    card_ratio: pick(CARD_RATIOS, t.card_ratio, d.card_ratio),
    card_style: pick(CARD_STYLES, t.card_style, d.card_style),
    animations: typeof t.animations === 'boolean' ? t.animations : d.animations,
    basket: typeof t.basket === 'boolean' ? t.basket : d.basket,
    favicon: cleanUrl(t.favicon),
    social: Object.fromEntries(SOCIALS.map((k) => {
      const u = cleanUrl(soc[k])
      return [k, u.startsWith('https://') ? u : '']
    })) as Record<Social, string>,
    custom_css: cleanCss(t.custom_css),
  }
}

/** A v1 settings object (theme, headline, sections …) becomes a v2 document. */
export function migrateV1(input: unknown, title?: string): SiteDoc {
  const old = cleanSite(input)
  const doc = defaultDoc({ title, theme: old.theme })
  doc.store = { email: old.email, address: old.address, hours: old.hours, instagram: old.instagram }
  const banner = makeSection('image_banner', { image: old.heroImage }, [
    { type: 'heading', settings: { text: old.headline || title || 'Your store', size: 'Large' } },
    ...(old.tagline ? [{ type: 'text', settings: { text: old.tagline } }] : []),
    { type: 'button', settings: { label: 'See prices', link: '#prices' } },
    { type: 'whatsapp' },
  ])
  const years = old.sinceYear ? new Date().getFullYear() - Number(old.sinceYear) : 0
  const badges = [
    ...(years > 0 ? [{ type: 'badge', settings: { value: `${years}+`, label: `years, since ${old.sinceYear}` } }] : []),
    ...(old.countries ? [{ type: 'badge', settings: { value: old.countries, label: 'countries served' } }] : []),
    { type: 'badge', settings: { value: '100%', label: 'raw human hair' } },
    { type: 'badge', settings: { value: '10–30"', label: 'lengths' } },
  ]
  const map: Record<string, () => Section | null> = {
    hero: () => banner,
    trust: () => makeSection('trust_badges', {}, badges),
    prices: () => makeSection('price_list'),
    products: () => makeSection('featured_collection', { heading: 'Wigs, closures & more' }),
    gallery: () => makeSection('photo_gallery'),
    shipping: () => (old.shipping ? makeSection('rich_text', { align: 'Left' }, [{ type: 'heading', settings: { text: 'Shipping & payment', size: 'Small' } }, { type: 'text', settings: { text: old.shipping } }]) : null),
    faq: () => (old.faq.length ? makeSection('faq', {}, old.faq.map((f) => ({ type: 'question', settings: { q: f.q, a: f.a } }))) : null),
    contact: () => null,
  }
  const home: Section[] = []
  for (const s of old.sections) {
    const made = map[s.id]?.()
    if (made) {
      made.on = s.on
      home.push(made)
    }
  }
  doc.templates.home = home
  if (old.about) {
    doc.templates.about = [makeSection('rich_text', { align: 'Left' }, [{ type: 'heading', settings: { text: 'About us', size: 'Large' } }, { type: 'text', settings: { text: old.about } }]), makeSection('trust_badges', {}, badges)]
    doc.footer[0].blocks.unshift(makeBlock('footer', 'text', { heading: 'About', text: old.about.slice(0, 300) }))
  }
  if (old.faq.length) doc.templates.contact[1] = makeSection('faq', {}, old.faq.map((f) => ({ type: 'question', settings: { q: f.q, a: f.a } })))
  return doc
}

/** The sections of a group or template. */
export function sectionsOf(doc: SiteDoc, group: GroupId, template: TemplateId): Section[] {
  return group === 'header' ? doc.header : group === 'footer' ? doc.footer : doc.templates[template]
}

/** Category name → collection handle. */
export function collectionHandle(category: string): string {
  return category.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60)
}
