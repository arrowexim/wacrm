// ============================================================
// The website document (version 2): theme, store details, and the
// sections + blocks of the header, footer and each page template.
// Stored as JSON in catalogue_links.site. cleanDoc() turns anything
// (an old v1 config, an API body, a hand-edited row) into a valid
// document, so the public page never renders unchecked input.
// ============================================================

import { cleanHandle, cleanSite, cleanUrl, THEMES, type ThemeId } from './config'
import { GUIDE_COPY, homeOrder, layoutOf, STEPS_COPY, type HomeKey } from './premium-layouts'
import { isPalette, isPremium, PREMIUM_COPY, PREMIUM_DEMO, themeImage, type PremiumId } from './premium'
import { PALETTE_IDS, PALETTE_HOME, PALETTES, paletteSchemes, type PaletteId } from './premium-palettes'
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
  /** Cards of products whose lowest price is below this (US dollars) get an "Under $…" badge. 0 = off. */
  card_under: number
  animations: boolean
  /** Premium touches: button squeeze, photo shimmer, basket fly, sticky buy bar, form ticks, count-up numbers, save hearts. */
  polish: boolean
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
const BASE_SCHEMES: Record<Exclude<ThemeId, PaletteId>, Scheme[]> = {
  lustre: [
    ['#0b0a08', '#f3ead8', '#c9a45c', '#0b0a08', '#16130f'],
    ['#000000', '#f3ead8', '#c9a45c', '#000000', '#121010'],
    ['#c9a45c', '#0b0a08', '#0b0a08', '#f3ead8', '#d4b372'],
    ['#000000', '#d8cdb6', '#c9a45c', '#000000', '#121010'],
    ['#16130f', '#f3ead8', '#c9a45c', '#0b0a08', '#1f1b16'],
  ],
  maison: [
    ['#faf8f4', '#1b1722', '#1b1722', '#ffffff', '#ffffff'],
    ['#1b1722', '#faf8f4', '#faf8f4', '#1b1722', '#2b2633'],
    ['#ffffff', '#1b1722', '#5b3df0', '#ffffff', '#faf8f4'],
    ['#f2ece2', '#2b2118', '#2b2118', '#ffffff', '#ffffff'],
    ['#f7e9e7', '#2b1d1d', '#8a3b4a', '#ffffff', '#ffffff'],
  ],
  wholesale: [
    ['#ffffff', '#0f172a', '#0f766e', '#ffffff', '#f8fafc'],
    ['#0f172a', '#f8fafc', '#14b8a6', '#0f172a', '#1e293b'],
    ['#f8fafc', '#0f172a', '#0f172a', '#ffffff', '#ffffff'],
    ['#0f766e', '#ffffff', '#ffffff', '#0f766e', '#14857c'],
    ['#f1f5f9', '#0f172a', '#0f766e', '#ffffff', '#ffffff'],
  ],
  velocity: [
    ['#ffffff', '#111827', '#1d4ed8', '#ffffff', '#f3f4f6'],
    ['#111827', '#ffffff', '#ffffff', '#111827', '#1f2937'],
    ['#1d4ed8', '#ffffff', '#ffffff', '#1d4ed8', '#2563eb'],
    ['#0b1220', '#e5e7eb', '#facc15', '#0b1220', '#111827'],
    ['#eff6ff', '#0b1220', '#06b6d4', '#ffffff', '#ffffff'],
  ],
  spark: [
    ['#fffaf5', '#1c1917', '#ea580c', '#ffffff', '#ffffff'],
    ['#1c1917', '#fff7ed', '#f97316', '#1c1917', '#292524'],
    ['#ea580c', '#ffffff', '#ffffff', '#9a3412', '#f97316'],
    ['#0c0a09', '#fafaf9', '#fb923c', '#0c0a09', '#1c1917'],
    ['#ffedd5', '#431407', '#be123c', '#ffffff', '#ffffff'],
  ],
  atelier: [
    ['#f7f3ec', '#1f1b16', '#1f1b16', '#f7f3ec', '#efe8dc'],
    ['#1f1b16', '#f2ebdf', '#c8a96a', '#1f1b16', '#2a251e'],
    ['#3b3027', '#f2ebdf', '#f2ebdf', '#3b3027', '#4a3d31'],
    ['#14110d', '#d9cdb8', '#c8a96a', '#14110d', '#1f1b16'],
    ['#ebe2d3', '#1f1b16', '#8a6d3b', '#ffffff', '#f7f3ec'],
  ],
  launch: [
    ['#ffffff', '#0f0a2a', '#6d28d9', '#ffffff', '#f5f3ff'],
    ['#0f0a2a', '#ffffff', '#22d3ee', '#0f0a2a', '#1e1648'],
    ['#6d28d9', '#ffffff', '#ffffff', '#6d28d9', '#7c3aed'],
    ['#0f0a2a', '#c4b5fd', '#22d3ee', '#0f0a2a', '#1e1648'],
    ['#ecfeff', '#083344', '#06b6d4', '#ffffff', '#ffffff'],
  ],
  saffron: [
    ['#fff8ee', '#3b1d0e', '#c2410c', '#ffffff', '#ffffff'],
    ['#7c2d12', '#fff8ee', '#fbbf24', '#3b1d0e', '#8a3a1a'],
    ['#f59e0b', '#3b1d0e', '#3b1d0e', '#fff8ee', '#fbbf24'],
    ['#3b1d0e', '#fde7c8', '#fbbf24', '#3b1d0e', '#4a2614'],
    ['#fde7c8', '#3b1d0e', '#9f1239', '#ffffff', '#fff8ee'],
  ],
  prism: [
    ['#ffffff', '#0a0a0a', '#0a0a0a', '#ffffff', '#f5f5f5'],
    ['#0a0a0a', '#ffffff', '#ffffff', '#0a0a0a', '#171717'],
    ['#404040', '#ffffff', '#ffffff', '#0a0a0a', '#525252'],
    ['#0a0a0a', '#d4d4d4', '#ffffff', '#0a0a0a', '#171717'],
    ['#f5f5f5', '#0a0a0a', '#737373', '#ffffff', '#ffffff'],
  ],
  hearth: [
    ['#f6f1ea', '#2b2420', '#8a4b2f', '#ffffff', '#ffffff'],
    ['#2b2420', '#f6f1ea', '#e7c9a9', '#2b2420', '#3a312b'],
    ['#8a4b2f', '#ffffff', '#ffffff', '#8a4b2f', '#9a5a3d'],
    ['#1c1714', '#e9dfd3', '#d9a679', '#1c1714', '#2b2420'],
    ['#ece2d5', '#2b2420', '#8a4b2f', '#ffffff', '#f6f1ea'],
  ],
  ember: [
    ['#faf6f1', '#1d130d', '#b8682f', '#ffffff', '#ffffff'],
    ['#1a120c', '#f3e8dc', '#d08a4b', '#1a120c', '#261a12'],
    ['#b8682f', '#ffffff', '#ffffff', '#6b3a17', '#c47a43'],
    ['#0f0a07', '#d9c6b0', '#d08a4b', '#0f0a07', '#1a120c'],
    ['#efe4d6', '#1d130d', '#8c4a1f', '#ffffff', '#faf6f1'],
  ],
  kinetic: [
    ['#ffffff', '#0a0a0a', '#0a0a0a', '#c6ff00', '#f4f4f5'],
    ['#0a0a0a', '#fafafa', '#c6ff00', '#0a0a0a', '#18181b'],
    ['#c6ff00', '#0a0a0a', '#0a0a0a', '#c6ff00', '#d4ff4d'],
    ['#18181b', '#e4e4e7', '#c6ff00', '#0a0a0a', '#27272a'],
    ['#f4f4f5', '#0a0a0a', '#0a0a0a', '#ffffff', '#ffffff'],
  ],
  aurum: [
    ['#fbf8f2', '#1a1712', '#1a1712', '#fbf8f2', '#ffffff'],
    ['#14120e', '#efe6d2', '#c9a45c', '#14120e', '#201c16'],
    ['#c9a45c', '#14120e', '#14120e', '#efe6d2', '#d4b372'],
    ['#0d0c0a', '#d8cdb6', '#c9a45c', '#0d0c0a', '#1a1712'],
    ['#f3ecdf', '#1a1712', '#8c6b2e', '#ffffff', '#fbf8f2'],
  ],
  volt: [
    ['#ffffff', '#0b1220', '#2563eb', '#ffffff', '#f3f6fb'],
    ['#0b1220', '#e8eefc', '#3b82f6', '#ffffff', '#131c2e'],
    ['#2563eb', '#ffffff', '#ffffff', '#1d4ed8', '#3b74f0'],
    ['#05080f', '#cbd5e1', '#38bdf8', '#05080f', '#0b1220'],
    ['#eef3fb', '#0b1220', '#2563eb', '#ffffff', '#ffffff'],
  ],
  verdant: [
    ['#f7f6f0', '#24302a', '#4f6b57', '#ffffff', '#ffffff'],
    ['#24302a', '#eef1e8', '#c9d8bf', '#24302a', '#2f3d35'],
    ['#4f6b57', '#ffffff', '#ffffff', '#3b5242', '#5d7a65'],
    ['#1a221d', '#d6dfd0', '#a9c29a', '#1a221d', '#24302a'],
    ['#e6ece0', '#24302a', '#4f6b57', '#ffffff', '#f7f6f0'],
  ],
  tresses: [
    ['#fbf6f0', '#231711', '#5a3320', '#fbf6f0', '#ffffff'],
    ['#1c120d', '#f3e6d6', '#c99a5b', '#1c120d', '#2a1c14'],
    ['#c99a5b', '#1c120d', '#1c120d', '#f3e6d6', '#d4ab72'],
    ['#140c08', '#e2d2bd', '#c99a5b', '#140c08', '#1c120d'],
    ['#f1e6d8', '#231711', '#5a3320', '#ffffff', '#fbf6f0'],
  ],
  gloss: [
    ['#fff7f8', '#2b1620', '#b0305e', '#ffffff', '#ffffff'],
    ['#3a1424', '#fde8ee', '#f5a3bd', '#3a1424', '#4a1c2f'],
    ['#b0305e', '#ffffff', '#ffffff', '#7d1d42', '#c0416d'],
    ['#2b1620', '#f3d6df', '#f5a3bd', '#2b1620', '#3a1424'],
    ['#fbe4ea', '#2b1620', '#b0305e', '#ffffff', '#fff7f8'],
  ],
  bloom: [
    ['#faf7f2', '#26302b', '#5e7a68', '#ffffff', '#ffffff'],
    ['#26302b', '#f1ede4', '#d9c7a7', '#26302b', '#313d37'],
    ['#5e7a68', '#ffffff', '#ffffff', '#435a4b', '#6c8a76'],
    ['#1c2420', '#dcd6c8', '#d9c7a7', '#1c2420', '#26302b'],
    ['#ece6da', '#26302b', '#5e7a68', '#ffffff', '#faf7f2'],
  ],
}
export const SCHEMES: Record<ThemeId, Scheme[]> = {
  ...(Object.fromEntries(PALETTE_IDS.map((id) => [id, paletteSchemes(PALETTES[id])])) as Record<PaletteId, Scheme[]>),
  ...BASE_SCHEMES,
}
export const SERIF_STACK = 'var(--font-site-serif), Georgia, serif'
export const SANS_STACK = 'var(--font-site-sans), Inter, system-ui, sans-serif'
const BASE_FONTS: Record<Exclude<ThemeId, PaletteId>, { heading: string; serif: boolean }> = {
  lustre: { heading: 'var(--font-site-serif), Georgia, serif', serif: true },
  maison: { heading: 'var(--font-site-serif), Georgia, serif', serif: true },
  wholesale: { heading: 'Inter, system-ui, sans-serif', serif: false },
  velocity: { heading: 'var(--font-site-sans), Inter, system-ui, sans-serif', serif: false },
  spark: { heading: 'var(--font-site-sans), Inter, system-ui, sans-serif', serif: false },
  atelier: { heading: 'var(--font-site-serif), Georgia, serif', serif: true },
  launch: { heading: 'var(--font-site-sans), Inter, system-ui, sans-serif', serif: false },
  saffron: { heading: "Georgia, 'Times New Roman', serif", serif: true },
  prism: { heading: 'Inter, system-ui, sans-serif', serif: false },
  hearth: { heading: 'var(--font-site-serif), Georgia, serif', serif: true },
  ember: { heading: 'var(--font-site-sans), Inter, system-ui, sans-serif', serif: false },
  kinetic: { heading: 'var(--font-site-sans), Inter, system-ui, sans-serif', serif: false },
  aurum: { heading: 'var(--font-site-serif), Georgia, serif', serif: true },
  volt: { heading: 'Inter, system-ui, sans-serif', serif: false },
  verdant: { heading: "Georgia, 'Times New Roman', serif", serif: true },
  tresses: { heading: 'var(--font-site-serif), Georgia, serif', serif: true },
  gloss: { heading: 'var(--font-site-sans), Inter, system-ui, sans-serif', serif: false },
  bloom: { heading: 'var(--font-site-serif), Georgia, serif', serif: true },
}

export const PRESET_FONTS: Record<ThemeId, { heading: string; serif: boolean }> = {
  ...(Object.fromEntries(PALETTE_IDS.map((id) => [id, PALETTES[id].serif ? { heading: SERIF_STACK, serif: true } : { heading: SANS_STACK, serif: false }])) as Record<PaletteId, { heading: string; serif: boolean }>),
  ...BASE_FONTS,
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
    case 'heading':
      return undefined
    case 'css':
      return cleanCss(typeof v === 'string' ? v.slice(0, 4000) : '')
    case 'collection': {
      const s = str(v, 60)
      return s === 'all' || /^[a-z0-9][a-z0-9-]{0,59}$/.test(s) ? s : (f.default ?? 'all')
    }
  }
}

function cleanSettings(fields: Field[], raw: unknown): Record<string, unknown> {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const out: Record<string, unknown> = {}
  for (const f of fields) if (f.type !== 'heading') out[f.id] = cleanField(f, r[f.id])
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

/** Each theme's own look, on top of the shared defaults. */
const PRESET_LOOK: Partial<Record<ThemeId, Partial<ThemeSettings>>> = {
  wholesale: { buttons: 'Rounded' },
  velocity: { buttons: 'Square', width: 'Wide', spacing: 'Compact', card_style: 'Card', body_size: 14 },
  spark: { buttons: 'Pill', heading_scale: 'Large', card_style: 'Card' },
  atelier: { buttons: 'Square', width: 'Narrow', spacing: 'Spacious', card_ratio: 'Natural', body_font: 'Serif', body_size: 16 },
  launch: { buttons: 'Rounded', heading_scale: 'Large', spacing: 'Spacious', card_style: 'Card' },
  saffron: { buttons: 'Rounded', card_ratio: 'Portrait', heading_scale: 'Large' },
  prism: { buttons: 'Square', card_ratio: 'Portrait', heading_scale: 'Small' },
  hearth: { buttons: 'Rounded', card_ratio: 'Portrait', spacing: 'Spacious' },
  ember: { buttons: 'Square', heading_scale: 'Large', card_style: 'Card' },
  kinetic: { buttons: 'Square', heading_scale: 'Large', width: 'Wide', card_ratio: 'Portrait' },
  aurum: { buttons: 'Square', width: 'Narrow', spacing: 'Spacious', card_ratio: 'Portrait', body_font: 'Serif', body_size: 16 },
  volt: { buttons: 'Pill', card_style: 'Card', width: 'Wide' },
  verdant: { buttons: 'Pill', card_style: 'Card', spacing: 'Spacious' },
  tresses: { buttons: 'Square', card_ratio: 'Portrait', heading_scale: 'Large' },
  gloss: { buttons: 'Pill', card_style: 'Card', card_ratio: 'Portrait' },
  bloom: { buttons: 'Rounded', spacing: 'Spacious', card_ratio: 'Portrait' },
  couture: { buttons: 'Pill', card_ratio: 'Portrait', heading_scale: 'Large', spacing: 'Spacious' },
  soundwave: { buttons: 'Pill', card_style: 'Card', heading_scale: 'Large', width: 'Wide' },
  aurora: { buttons: 'Pill', width: 'Wide', heading_scale: 'Large', card_ratio: 'Portrait' },
  velour: { buttons: 'Pill', card_style: 'Card', spacing: 'Spacious', card_ratio: 'Portrait' },
  aubergine: { buttons: 'Pill', heading_scale: 'Large', card_style: 'Card' },
  neon: { buttons: 'Square', heading_scale: 'Large', width: 'Wide', card_style: 'Card' },
  hydra: { buttons: 'Pill', card_style: 'Card', heading_scale: 'Large' },
  summit: { buttons: 'Rounded', width: 'Wide', card_style: 'Card', heading_scale: 'Large' },
  nocturne: { buttons: 'Pill', card_ratio: 'Portrait', spacing: 'Spacious', heading_scale: 'Large' },
  marmalade: { buttons: 'Pill', card_style: 'Card', heading_scale: 'Large' },
  grove: { buttons: 'Pill', card_style: 'Card', width: 'Wide' },
  velvet: { buttons: 'Square', card_ratio: 'Portrait', heading_scale: 'Large', spacing: 'Spacious' },
  pistachio: { buttons: 'Pill', card_style: 'Card', heading_scale: 'Large' },
  harbor: { buttons: 'Pill', card_ratio: 'Portrait', spacing: 'Spacious' },
  petal: { buttons: 'Square', card_ratio: 'Portrait', heading_scale: 'Large' },
  voyage: { buttons: 'Pill', card_style: 'Card', heading_scale: 'Large' },
  crunch: { buttons: 'Pill', card_style: 'Card', heading_scale: 'Large' },
  citrus: { buttons: 'Pill', card_style: 'Card', heading_scale: 'Large' },
}

export function defaultTheme(preset: ThemeId): ThemeSettings {
  return {
    ...defaultThemeBase(preset),
    ...PRESET_LOOK[preset],
  }
}
function defaultThemeBase(preset: ThemeId): ThemeSettings {
  return {
    name: THEME_NAMES[preset],
    preset,
    schemes: SCHEMES[preset].map((x) => [...x] as Scheme),
    heading_font: 'Theme default',
    body_font: 'Sans',
    heading_scale: 'Normal',
    body_size: 15,
    buttons: 'Pill',
    width: 'Normal',
    spacing: 'Normal',
    card_ratio: 'Square',
    card_style: 'Plain',
    card_under: 0,
    animations: true,
    polish: true,
    basket: true,
    favicon: '',
    social: Object.fromEntries(SOCIALS.map((k) => [k, ''])) as Record<Social, string>,
    custom_css: '',
  }
}
const THEME_NAMES: Record<ThemeId, string> = {
  ...(Object.fromEntries(PALETTE_IDS.map((id) => [id, PALETTES[id].name])) as Record<PaletteId, string>),
  lustre: 'Lustre',
  maison: 'Maison',
  wholesale: 'Wholesale',
  velocity: 'Velocity',
  spark: 'Spark',
  atelier: 'Atelier',
  launch: 'Launch',
  saffron: 'Saffron',
  prism: 'Prism',
  hearth: 'Hearth',
  ember: 'Ember',
  kinetic: 'Kinetic',
  aurum: 'Aurum',
  volt: 'Volt',
  verdant: 'Verdant',
  tresses: 'Tresses',
  gloss: 'Gloss',
  bloom: 'Bloom',
}


// ---------- theme demo content ----------
// Starting words and layout for each theme. Everything here is sample
// copy the owner edits; no prices, reviews or claims about a real store.
type BlockSeed = { type: string; settings?: Record<string, unknown> }
const h = (text: string, size = 'Medium'): BlockSeed => ({ type: 'heading', settings: { text, size } })
const p = (text: string): BlockSeed => ({ type: 'text', settings: { text } })
const btn = (label: string, link: string, style = 'Solid'): BlockSeed => ({ type: 'button', settings: { label, link, style } })
const col = (title: string, text: string): BlockSeed => ({ type: 'column', settings: { title, text } })
const q = (question: string, answer: string): BlockSeed => ({ type: 'question', settings: { q: question, a: answer } })
const badge = (value: string, label: string): BlockSeed => ({ type: 'badge', settings: { value, label } })
const ann = (text: string, link = ''): BlockSeed => ({ type: 'announcement', settings: { text, link } })

const PRESET_ANNOUNCEMENT: Partial<Record<ThemeId, BlockSeed[]>> = {
  velocity: [ann('Fast dispatch on every order', '/collections/all'), ann('New stock added every week')],
  spark: [ann('Limited stock · order today on WhatsApp', '/collections/all')],
  atelier: [ann('Complimentary gift wrapping on every order')],
  launch: [ann('We just launched · say hello on WhatsApp', '/pages/contact')],
  saffron: [ann('Made with care · shipped with love')],
  prism: [ann('New collection now online', '/collections/all')],
  hearth: PREMIUM_COPY.hearth.announce.map((t) => ann(t)),
  ember: PREMIUM_COPY.ember.announce.map((t) => ann(t)),
  kinetic: PREMIUM_COPY.kinetic.announce.map((t) => ann(t)),
  aurum: PREMIUM_COPY.aurum.announce.map((t) => ann(t)),
  volt: PREMIUM_COPY.volt.announce.map((t) => ann(t)),
  verdant: PREMIUM_COPY.verdant.announce.map((t) => ann(t)),
  ...(Object.fromEntries(PALETTE_IDS.map((id) => [id, PALETTES[id].announce.map((t) => ann(t))])) as Record<PaletteId, BlockSeed[]>),
}

// Premium themes: every section the editor offers, filled with the
// theme's own demo copy and photos. Dark scheme (1) for the hero areas,
// soft scheme (4) for the feature bands, so each theme has rhythm.
function premiumHome(id: PremiumId): Section[] {
  const c = PREMIUM_COPY[id]
  const img = (f: string) => themeImage(id, f)
  const cats = [...new Set(PREMIUM_DEMO[id].products.map((x) => x.category))]
  const catImg = (cat: string) => img(`p${PREMIUM_DEMO[id].products.findIndex((x) => x.category === cat) + 1}`)
  const dark = id === 'ember' || id === 'kinetic'
  const pal = isPalette(id) ? PALETTES[id] : null
  // Layout family, and small differences between the themes inside it.
  const lay = layoutOf(id)
  const vary = <T,>(opts: T[]): T => opts[lay.index % opts.length]
  const guideLook = { editorial: 'Strip', product: 'Cards', ritual: 'Cards', playful: 'Circles', energy: 'Strip', trade: 'Circles' }[lay.id]
  const stepsLook = { editorial: 'Big numbers', product: 'Cards', ritual: 'Timeline', playful: 'Cards', energy: 'Big numbers', trade: 'Cards' }[lay.id]
  const tradeLook = { editorial: 'Split', product: 'Card', ritual: 'Split', playful: 'Card', energy: 'Band', trade: 'Band' }[lay.id]
  const steps = STEPS_COPY[id] ?? STEPS_COPY[pal!.base]
  const [guideEyebrow, guideHeading] = GUIDE_COPY[id]
  const hero = pal
    ? makeSection('split_hero', { scheme: 1, side: vary(['Right', 'Left']), frame: pal.serif ? vary(['Arch', 'Plain', 'Rounded']) : vary(['Glow', 'Rounded']) }, pal.hero.map((x, i) => ({ type: 'slide', settings: { image: img(i ? 'hero-2' : 'hero'), eyebrow: x.eyebrow, heading: x.heading, accent: x.accent, text: x.text, button_label: x.button, button_link: '/collections/all' } })))
    : makeSection('slideshow', { height: 'Large', align: vary(['Center', 'Left']), overlay: dark ? 45 : 30 }, c.slides.map((x, i) => ({ type: 'slide', settings: { image: img(i ? 'hero-2' : 'hero'), heading: x.heading, text: x.text, button_label: x.button, button_link: '/collections/all' } })))
  const parts: Record<HomeKey, Section> = {
    hero,
    badges: makeSection('trust_badges', { columns: 4, scheme: dark ? 1 : 4 }, c.badges.map(([v, l]) => badge(v, l))),
    cats: makeSection('collection_list', { heading: c.categories, columns: Math.min(4, Math.max(2, cats.length)), count: 8 }, cats.slice(0, 4).map((cat) => ({ type: 'collection', settings: { collection: collectionHandle(cat), image: catImg(cat) } }))),
    best: makeSection('featured_collection', { heading: c.best, count: 6, columns: lay.id === 'trade' ? 4 : 3 }),
    guide: makeSection('style_guide', { eyebrow: guideEyebrow, heading: guideHeading, layout: guideLook }, PREMIUM_DEMO[id].products.slice(0, 4).map((x, i) => ({ type: 'style', settings: { title: x.name, text: x.description.split('. ')[0].replace(/\.$/, '') + '.', image: img(`p${i + 1}`), tag: x.category, link: `/collections/${collectionHandle(x.category)}` } }))),
    story: makeSection('image_with_text', { image: img('story'), placement: vary(['Image first', 'Image second']), align: 'Left', scheme: 4 }, [h(c.story.heading), p(c.story.text), btn(c.story.button, '/pages/about', 'Outline')]),
    steps: makeSection('process_steps', { eyebrow: steps.eyebrow, heading: steps.heading, layout: stepsLook, image: stepsLook === 'Timeline' ? img('feature') : '', scheme: dark ? 1 : 0 }, steps.steps.map(([title, text]) => ({ type: 'step', settings: { title, text } }))),
    spot: makeSection('featured_product', { heading: c.spotlight, media: vary(['Left', 'Right']) }, [{ type: 'title' }, { type: 'price' }, { type: 'variant_picker' }, { type: 'buy_buttons' }, { type: 'description' }]),
    columns: makeSection('multicolumn', { heading: c.columnsHeading, columns: 3, image_ratio: id === 'verdant' || id === 'hearth' ? 'Round' : 'Square' }, c.columns.map(([t, x], i) => ({ type: 'column', settings: { title: t, text: x, image: img(`p${i + 1}`) } }))),
    banner: makeSection('image_banner', { image: img('hero-2'), height: 'Medium', overlay: 35, scheme: 1 }, [h(c.slides[1].heading, 'Large'), p(c.slides[1].text), btn(c.slides[1].button, '/collections/all')]),
    collage: makeSection('collage', { heading: c.collage, layout: vary(['Left', 'Right']) }, [
      { type: 'image', settings: { image: img('feature'), caption: c.feature.heading, link: '/collections/all' } },
      { type: 'image', settings: { image: img('p4'), caption: PREMIUM_DEMO[id].products[3].name, link: '/collections/all' } },
      { type: 'image', settings: { image: img('p5'), caption: PREMIUM_DEMO[id].products[4].name, link: '/collections/all' } },
    ]),
    about: makeSection('rich_text', { align: 'Center', pad_top: 64, pad_bottom: 64 }, [h(c.about.heading, 'Small'), p(c.about.text), btn(c.story.button, '/pages/about', 'Outline')]),
    tabs: makeSection('collection_tabs', { heading: c.fresh, count: 8, columns: 4 }),
    trade: makeSection('wholesale_invite', { layout: tradeLook, image: img('hero-2'), scheme: tradeLook === 'Band' ? 2 : dark ? 1 : 4 }),
    feature: makeSection('image_with_text', { image: img('feature'), placement: vary(['Image second', 'Image first']), align: 'Left', scheme: dark ? 1 : 4 }, [h(c.feature.heading), p(c.feature.text), btn(c.feature.button, '/collections/all')]),
    video: makeSection('video', { heading: c.video.heading, cover: img('hero'), description: c.video.text }),
    gallery: makeSection('photo_gallery', { heading: c.gallery, columns: vary([4, 3]) }),
    faq: makeSection('faq', { heading: c.faqHeading }, c.faq.map(([a, b]) => q(a, b))),
    journal: makeSection('blog_posts', { heading: c.journal, count: 3 }),
    news: makeSection('newsletter', { heading: c.newsletter.heading, text: c.newsletter.text, whatsapp: true, scheme: dark ? 1 : 4 }),
    contact: makeSection('contact_form', { heading: c.contact.heading, text: c.contact.text }),
  }
  // The palette runs down the page: each section has its colour, and two coloured bands never touch.
  let last = -1
  return homeOrder(id).map((k) => {
    const sec = parts[k]
    if (pal && 'scheme' in sec.settings) {
      const n = PALETTE_HOME[k] === last && last !== 0 ? 0 : PALETTE_HOME[k]
      sec.settings.scheme = n
      last = n
    }
    return sec
  })
}

/** A premium theme's About and Contact pages. */
function premiumPages(id: PremiumId): Partial<Record<TemplateId, Section[]>> {
  const c = PREMIUM_COPY[id]
  const img = (f: string) => themeImage(id, f)
  const lay = layoutOf(id)
  const vary = <T,>(opts: T[]): T => opts[lay.index % opts.length]
  const steps = STEPS_COPY[id] ?? STEPS_COPY[PALETTES[id as PaletteId].base]
  const stepsSection = makeSection('process_steps', { eyebrow: steps.eyebrow, heading: steps.heading, layout: vary(['Cards', 'Big numbers']) }, steps.steps.map(([title, text]) => ({ type: 'step', settings: { title, text } })))
  const storyBand = makeSection('image_with_text', { image: img('story'), placement: vary(['Image second', 'Image first']), align: 'Left', scheme: 4 }, [h(c.story.heading), p(c.story.text)])
  const news = makeSection('newsletter', { heading: c.newsletter.heading, text: c.newsletter.text, whatsapp: true, scheme: 4 })
  return {
    about: [
      makeSection('image_banner', { image: img('hero-2'), height: 'Medium', overlay: 35 }, [h(c.about.heading, 'Large')]),
      makeSection('rich_text', { align: 'Center', pad_top: 64, pad_bottom: 48 }, [p(c.about.text)]),
      makeSection('image_with_text', { image: img('story'), placement: vary(['Image first', 'Image second']), align: 'Left', scheme: 4 }, [h(c.story.heading), p(c.story.text)]),
      stepsSection,
      makeSection('multicolumn', { heading: c.columnsHeading, columns: 3 }, c.columns.map(([t, x]) => col(t, x))),
      makeSection('trust_badges', { columns: 4, scheme: 4 }, c.badges.map(([v, l]) => badge(v, l))),
      makeSection('image_with_text', { image: img('feature'), placement: vary(['Image second', 'Image first']), align: 'Left' }, [h(c.feature.heading), p(c.feature.text), btn(c.feature.button, '/collections/all')]),
      news,
    ],
    contact: [
      makeSection('image_banner', { image: img('story'), height: 'Small', overlay: 45 }, [h(c.contact.heading, 'Large'), p(c.contact.text)]),
      makeSection('contact_form', { heading: '', text: '' }),
      makeSection('faq', { heading: c.faqHeading }, c.faq.map(([a, b]) => q(a, b))),
    ],
    collection: [
      makeSection('image_banner', { image: img('feature'), height: 'Small', overlay: 40 }, [h(c.categories, 'Medium'), p(c.slides[0].text)]),
      makeSection('main_collection', { facet_layout: PRESET_FONTS[id].serif ? 'Sidebar' : 'Bar' }),
      news,
    ],
    product: [
      makeSection('main_product'),
      makeSection('trust_badges', { columns: 4, scheme: 4 }, c.badges.map(([v, l]) => badge(v, l))),
      ...(lay.id === 'editorial' || lay.id === 'playful' ? [storyBand, stepsSection] : [stepsSection, storyBand]),
      makeSection('featured_collection', { heading: 'You may also like', count: 4, columns: 4 }),
      makeSection('faq', { heading: c.faqHeading }, c.faq.map(([a, b]) => q(a, b))),
    ],
    blog: [makeSection('main_blog'), news],
    article: [makeSection('main_article'), makeSection('featured_collection', { heading: c.best, count: 4, columns: 4 }), news],
  }
}

function presetHome(preset: ThemeId): Section[] | null {
  switch (preset) {
    case 'velocity':
      return [
        makeSection('slideshow', { height: 'Medium', align: 'Left' }, [
          { type: 'slide', settings: { heading: 'New season stock is in', text: 'Hundreds of products in one place.', button_label: 'Shop new arrivals', button_link: '/collections/all' } },
          { type: 'slide', settings: { heading: 'Ordering in bulk?', text: 'Tell us how many you need. Ask us on WhatsApp.', button_label: 'See best sellers', button_link: '/collections/all' } },
        ]),
        makeSection('trust_badges', { columns: 4, scheme: 4 }, [badge('Easy', 'ordering'), badge('Secure', 'payments'), badge('Real', 'human support'), badge('Order', 'on WhatsApp')]),
        makeSection('collection_list', { heading: 'Shop by category', columns: 4, count: 8 }),
        makeSection('featured_collection', { heading: 'Best sellers', count: 8, columns: 4 }),
        makeSection('multicolumn', { heading: 'Shop with confidence', columns: 3, scheme: 4 }, [
          col('Easy ordering', 'Add products to your order and send it to us in one tap.'),
          col('Clear product details', 'Photos, options and prices on every product.'),
          col('Help when you need it', 'Questions about a product? Send us a message.'),
        ]),
        makeSection('featured_collection', { heading: 'New arrivals', count: 8, columns: 4 }),
        makeSection('newsletter', { heading: 'Get new stock alerts', text: 'One short email when new products land. No spam.' }),
      ]
    case 'spark':
      return [
        makeSection('image_banner', { height: 'Large', align: 'Left', overlay: 40 }, [
          h('The one you will keep coming back to', 'Large'),
          p('Made for everyday wear, built to last. See why customers order it again and again.'),
          btn('Shop now', '/collections/all'),
          { type: 'whatsapp', settings: { label: 'Ask us on WhatsApp' } },
        ]),
        makeSection('trust_badges', { columns: 4, scheme: 4 }, [badge('Quality', 'checked by hand'), badge('Easy', 'ordering'), badge('Secure', 'payment'), badge('Friendly', 'support')]),
        makeSection('featured_product', { media: 'Left' }, [{ type: 'title' }, { type: 'price' }, { type: 'variant_picker' }, { type: 'buy_buttons' }, { type: 'description' }]),
        makeSection('multicolumn', { heading: 'Why it works', columns: 3, image_ratio: 'Round' }, [
          col('Looks natural', 'Blends in from day one, no fuss.'),
          col('Lasts longer', 'Quality materials that keep their shape wear after wear.'),
          col('Easy to care for', 'Simple care steps, explained in the box.'),
        ]),
        makeSection('image_with_text', { placement: 'Image second', align: 'Left', scheme: 4 }, [
          h('Made the right way'),
          p('We check every piece before it leaves us. Care goes into each step.'),
          btn('Our story', '/pages/about', 'Outline'),
        ]),
        makeSection('testimonials', { heading: 'What customers say' }),
        makeSection('faq', { heading: 'Before you buy' }, [
          q('How long does delivery take?', 'Delivery times depend on where you are. Message us your country and we will tell you.'),
          q('How do I pay?', 'Add what you want to your order and send it on WhatsApp. We reply with a secure payment link.'),
          q('Can I ask questions first?', 'Of course. Tap the WhatsApp button and a person will help you choose.'),
        ]),
        makeSection('newsletter', { heading: 'Be first to hear the news', text: 'Join the list for restocks and new products.' }),
      ]
    case 'atelier':
      return [
        makeSection('image_banner', { height: 'Large', align: 'Center', overlay: 25 }, [h('Crafted slowly. Made to last.', 'Large'), p('A small collection, made with care.'), btn('Discover the collection', '/collections/all', 'Outline')]),
        makeSection('rich_text', { align: 'Center', pad_top: 72, pad_bottom: 72 }, [
          h('Our philosophy', 'Small'),
          p('We make fewer things, and we make them well. Every piece is chosen, checked and finished by hand before it reaches you.'),
        ]),
        makeSection('collage', { heading: 'The collection', layout: 'Left' }),
        makeSection('image_with_text', { placement: 'Image first', align: 'Left', scheme: 4 }, [
          h('Inside the atelier'),
          p('Visit us by appointment, or book a video call and see every detail before you decide.'),
          btn('Book a call', '/pages/contact', 'Outline'),
        ]),
        makeSection('featured_collection', { heading: 'Selected pieces', count: 6, columns: 3 }),
        makeSection('testimonials', { heading: 'In their words' }),
        makeSection('newsletter', { heading: 'Join the list', text: 'Private previews and new pieces, a few times a year.', scheme: 1 }),
      ]
    case 'launch':
      return [
        makeSection('image_banner', { height: 'Large', align: 'Left', overlay: 45, scheme: 2 }, [
          h('Built for people who move fast', 'Large'),
          p('Everything you need, nothing you do not. Start in minutes and get help from real people.'),
          btn('Get started', '/collections/all'),
          btn('Talk to us', '/pages/contact', 'Outline'),
        ]),
        makeSection('trust_badges', { columns: 3 }, [badge('Minutes', 'to get started'), badge('Real', 'people on WhatsApp'), badge('Secure', 'payments')]),
        makeSection('multicolumn', { heading: 'Everything you need', columns: 3, align: 'Left' }, [
          col('Simple', 'Pick what you need and order in a few taps.'),
          col('Fast', 'A simple order form, on any phone.'),
          col('Supported', 'Questions answered by the team that makes it.'),
        ]),
        makeSection('image_with_text', { placement: 'Image second', align: 'Left', scheme: 4 }, [
          h('How it works'),
          p('- Choose your products\n- Send your order on WhatsApp\n- Pay with a secure link\n- Track it to your door'),
        ]),
        makeSection('video', { heading: 'See it in action', description: 'Add a YouTube or Vimeo link to show your product.' }),
        makeSection('testimonials', { heading: 'Early customers' }),
        makeSection('faq', { heading: 'Questions' }, [
          q('Who is this for?', 'Anyone who wants a great product without the hassle. Tell us what you need and we will help.'),
          q('How do I order?', 'Add products to your order, then send it on WhatsApp. We reply with the total and a payment link.'),
        ]),
        makeSection('contact_form', { heading: 'Talk to us', text: 'Tell us what you are working on and we will get back to you.' }),
      ]
    case 'saffron':
      return [
        makeSection('slideshow', { height: 'Large', align: 'Center' }, [
          { type: 'slide', settings: { heading: 'Warm, honest, made with care', text: 'Products you will love, from people who care.', button_label: 'Shop now', button_link: '/collections/all' } },
          { type: 'slide', settings: { heading: 'New this season', text: 'Fresh arrivals, in limited quantities.', button_label: 'See what is new', button_link: '/collections/all' } },
        ]),
        makeSection('featured_collection', { heading: 'Customer favourites', count: 8, columns: 4 }),
        makeSection('image_with_text', { placement: 'Image first', align: 'Left', scheme: 4 }, [
          h('Our story'),
          p('We started small, with one idea: make good things and treat people well. That has not changed.'),
          btn('Read our story', '/pages/about'),
        ]),
        makeSection('multicolumn', { heading: 'Why you will love it', columns: 3, image_ratio: 'Round' }, [
          col('Thoughtfully made', 'Chosen and checked by our own team.'),
          col('Kind to you', 'Simple care, lasting quality.'),
          col('Here to help', 'Message us any time on WhatsApp.'),
        ]),
        makeSection('photo_gallery', { heading: 'A closer look', columns: 4 }),
        makeSection('testimonials', { heading: 'Kind words' }),
        makeSection('newsletter', { heading: 'Stay in touch', text: 'New arrivals and care tips, once a month.' }),
      ]
    case 'prism':
      return [
        makeSection('image_banner', { height: 'Large', align: 'Center', overlay: 20 }, [h('New collection', 'Large'), p('Clean lines. Considered details.'), btn('Shop the collection', '/collections/all')]),
        makeSection('collection_list', { heading: 'Shop by category', columns: 3, count: 6 }),
        makeSection('featured_collection', { heading: 'New in', count: 8, columns: 4 }),
        makeSection('image_with_text', { placement: 'Image first', align: 'Left' }, [h('Designed to last'), p('Pieces that work together and keep their shape season after season.'), btn('Shop all', '/collections/all', 'Outline')]),
        makeSection('image_with_text', { placement: 'Image second', align: 'Left' }, [h('Made with care'), p('Every order is packed by hand and checked before it ships.'), btn('About us', '/pages/about', 'Outline')]),
        makeSection('blog_posts', { heading: 'Journal', count: 3 }),
        makeSection('newsletter', { heading: 'Subscribe', text: 'New arrivals and stories, straight to your inbox.', scheme: 1 }),
      ]
    default:
      return null
  }
}

/**
 * A new document. With a theme, it carries that theme's full demo store
 * (sections, words and photos); pass demo: false for the bare layout
 * (used when converting an old site, which keeps its own content).
 */
export function defaultDoc(opts: { title?: string; theme?: ThemeId; demo?: boolean } = {}): SiteDoc {
  const doc = baseDoc(opts)
  if (opts.theme && isPalette(opts.theme)) paintPalette(doc)
  return doc
}

/** Palette themes: every section gets its colour from the palette (announcement in the accent, footer in the opposite colour). */
function paintPalette(doc: SiteDoc) {
  const set = (sec: Section | undefined, n: number) => {
    if (sec && 'scheme' in sec.settings) sec.settings.scheme = n
  }
  set(doc.header.find((x) => x.type === 'announcement_bar'), 2)
  set(doc.header.find((x) => x.type === 'header'), 0)
  for (const f of doc.footer) set(f, 3)
  // Inner pages: each kind of section has its colour; two coloured bands never touch.
  const colour: Record<string, number> = { image_banner: 1, trust_badges: 2, image_with_text: 4, process_steps: 3, newsletter: 2 }
  for (const t of ['about', 'contact', 'collection', 'product', 'blog', 'article'] as const) {
    let last = -1
    for (const sec of doc.templates[t] ?? []) {
      const n = colour[sec.type] ?? 0
      const use = n === last ? 0 : n
      set(sec, use)
      last = use
    }
  }
}

function baseDoc(opts: { title?: string; theme?: ThemeId; demo?: boolean }): SiteDoc {
  const title = opts.title ?? ''
  const demo = opts.demo !== false && !!opts.theme && isPremium(opts.theme) ? (opts.theme as PremiumId) : null
  return {
    v: 2,
    theme: defaultTheme(opts.theme ?? 'lustre'),
    store: { email: '', address: '', hours: '', instagram: '' },
    header: [makeSection('announcement_bar', {}, demo ? PREMIUM_COPY[demo].announce.map((t) => ann(t)) : PRESET_ANNOUNCEMENT[opts.theme ?? 'lustre']), makeSection('header', { logo_text: title, ...(opts.theme === 'atelier' || opts.theme === 'prism' || opts.theme === 'aurum' || opts.theme === 'hearth' ? { logo_position: 'Center' } : {}) })],
    footer: [
      demo
        ? makeSection('footer', { copyright: '', newsletter_heading: PREMIUM_COPY[demo].newsletter.heading, newsletter_text: PREMIUM_COPY[demo].newsletter.text }, [
            { type: 'brand', settings: { text: PREMIUM_COPY[demo].slides[0].text } },
            { type: 'links', settings: { heading: 'Shop', source: 'Main menu' } },
            { type: 'links', settings: { heading: 'Help', source: 'Lines below', items: 'Shipping & delivery | /pages/shipping\nTrack my order | /account\nContact | /pages/contact\nSaved items | /saved' } },
            { type: 'contact', settings: { heading: 'Get in touch' } },
          ])
        : makeSection('footer', { copyright: title ? `© ${title}` : '' }),
    ],
    templates: {
      home: (demo ? premiumHome(demo) : presetHome(opts.theme ?? 'lustre')) ?? [
        makeSection('image_banner'),
        makeSection('trust_badges'),
        makeSection('price_list'),
        makeSection('featured_collection'),
        makeSection('image_with_text'),
        makeSection('testimonials'),
        makeSection('faq'),
      ],
      product: [makeSection('main_product'), makeSection('featured_collection', { heading: 'You may also like' })],
      // Editorial (serif) themes filter from a sidebar; the rest use a bar over the grid.
      collection: [makeSection('main_collection', { facet_layout: opts.theme && PRESET_FONTS[opts.theme]?.serif ? 'Sidebar' : 'Bar' })],
      about: [makeSection('image_with_text', {}, [{ type: 'heading', settings: { text: 'About us' } }, { type: 'text' }]), makeSection('trust_badges')],
      contact: [
        makeSection('rich_text', {}, [{ type: 'heading', settings: { text: 'Contact us', size: 'Large' } }, { type: 'text', settings: { text: 'Message us on WhatsApp or email us. We reply within a day.' } }]),
        makeSection('faq'),
      ],
      page: [makeSection('main_page')],
      blog: [makeSection('main_blog')],
      article: [makeSection('main_article'), makeSection('blog_posts', { heading: 'More from the blog' })],
      ...(demo ? premiumPages(demo) : {}),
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

/** hair: ARROW EXIM's own store, which keeps its hair wording (see usesHairCatalog). */
export function cleanDoc(input: unknown, opts: { title?: string; hair?: boolean } = {}): SiteDoc {
  const b = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>
  if (b.v !== 2) return migrateV1(input, opts.title, opts.hair)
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
  const under = Number(t.card_under)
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
    card_under: Number.isFinite(under) && under > 0 ? Math.min(1_000_000, Math.round(under * 100) / 100) : 0,
    animations: typeof t.animations === 'boolean' ? t.animations : d.animations,
    polish: typeof t.polish === 'boolean' ? t.polish : d.polish,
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
export function migrateV1(input: unknown, title?: string, hair = false): SiteDoc {
  const old = cleanSite(input)
  const doc = defaultDoc({ title, theme: old.theme, demo: false })
  if (hair) doc.header[0].blocks.forEach((b) => { b.settings.text = 'Free shipping on orders over $500' })
  doc.store = { email: old.email, address: old.address, hours: old.hours, instagram: old.instagram }
  const banner = makeSection('image_banner', { image: old.heroImage }, [
    { type: 'heading', settings: { text: old.headline || title || 'Your store', size: 'Large' } },
    ...(old.tagline ? [{ type: 'text', settings: { text: old.tagline } }] : []),
    { type: 'button', settings: hair ? { label: 'See prices', link: '#prices' } : { label: 'Shop all', link: '/collections/all' } },
    { type: 'whatsapp' },
  ])
  const years = old.sinceYear ? new Date().getFullYear() - Number(old.sinceYear) : 0
  const badges = [
    ...(years > 0 ? [{ type: 'badge', settings: { value: `${years}+`, label: `years, since ${old.sinceYear}` } }] : []),
    ...(old.countries ? [{ type: 'badge', settings: { value: old.countries, label: 'countries served' } }] : []),
    ...(hair
      ? [{ type: 'badge', settings: { value: '100%', label: 'raw human hair' } }, { type: 'badge', settings: { value: '10–30"', label: 'lengths' } }]
      : [{ type: 'badge', settings: { value: 'Easy', label: 'ordering' } }, { type: 'badge', settings: { value: 'Friendly', label: 'support' } }]),
  ]
  const map: Record<string, () => Section | null> = {
    hero: () => banner,
    trust: () => makeSection('trust_badges', {}, badges),
    // The built-in price list is ARROW EXIM's: empty for everyone else.
    prices: () => (hair ? makeSection('price_list') : null),
    products: () => makeSection('featured_collection', { heading: hair ? 'Wigs, closures & more' : 'Our products' }),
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
