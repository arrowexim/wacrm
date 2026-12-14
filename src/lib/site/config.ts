// ============================================================
// Website (storefront) configuration: which theme, the business's own
// words, and which sections show in what order. Stored as JSON on the
// account's catalogue link (catalogue_links.site) and rendered by the
// public page /c/[token]. Pure functions only, so the editor, the API
// and the page all agree on what a valid config is.
// ============================================================

export const THEMES = ['lustre', 'maison', 'wholesale', 'velocity', 'spark', 'atelier', 'launch', 'saffron', 'prism', 'hearth', 'ember', 'kinetic', 'aurum', 'volt', 'verdant'] as const
export type ThemeId = (typeof THEMES)[number]

export const ACCENTS = ['violet', 'rose', 'gold', 'teal', 'ink'] as const
export type AccentId = (typeof ACCENTS)[number]

export const SECTION_IDS = ['hero', 'trust', 'prices', 'products', 'gallery', 'shipping', 'faq', 'contact'] as const
export type SectionId = (typeof SECTION_IDS)[number]

export const SECTION_LABELS: Record<SectionId, { name: string; hint: string }> = {
  hero: { name: 'Cover banner', hint: 'Headline, tagline and the WhatsApp button' },
  trust: { name: 'Trust numbers', hint: 'Years in business, countries, lengths' },
  prices: { name: 'Price list & quote basket', hint: 'Bundle prices by length; buyers build an order' },
  products: { name: 'Products', hint: 'Wigs, closures, frontals and more from your Products' },
  gallery: { name: 'Photos', hint: 'Your product photos' },
  shipping: { name: 'Shipping & payment', hint: 'How it ships and how buyers pay' },
  faq: { name: 'FAQ', hint: 'Questions buyers ask' },
  contact: { name: 'Contact', hint: 'Address, email, WhatsApp, Instagram' },
}

export interface ThemeInfo {
  id: ThemeId
  name: string
  industry: string
  description: string
  /** What it's built for, shown in the theme library. */
  features?: string[]
  /** Premium: comes with its own demo brand, products and photos. */
  premium?: boolean
}

export const THEME_INFO: Record<ThemeId, ThemeInfo> = {
  lustre: { id: 'lustre', name: 'Lustre', industry: 'Hair & beauty', description: 'Dark and glossy, photo-led, with a quote basket.' },
  maison: { id: 'maison', name: 'Maison', industry: 'Hair & beauty', description: 'Light and elegant, salon feel, serif headings.' },
  wholesale: { id: 'wholesale', name: 'Wholesale', industry: 'Hair & beauty (B2B)', description: 'Clean price tables, minimum order, trade terms.' },
  velocity: {
    id: 'velocity',
    name: 'Velocity',
    industry: 'Large catalogues',
    description: 'Fast and dense: wide grid, category tiles, best sellers and new arrivals up front.',
    features: ['Slideshow hero', 'Shop by category', 'Two product rows', 'Compact spacing, wide page'],
  },
  spark: {
    id: 'spark',
    name: 'Spark',
    industry: 'One hero product',
    description: 'Built to convert: bold banner, one featured product, reasons to buy, FAQ.',
    features: ['Big product spotlight', 'Trust badges', 'Answers to objections', 'Bold buttons'],
  },
  atelier: {
    id: 'atelier',
    name: 'Atelier',
    industry: 'Luxury & premium',
    description: 'Editorial and calm: serif type, wide margins, story first, products second.',
    features: ['Brand story', 'Photo collage', 'Narrow, spacious pages', 'Natural image shapes'],
  },
  launch: {
    id: 'launch',
    name: 'Launch',
    industry: 'New brands & startups',
    description: 'Bright and modern: gradient colours, big headings, how-it-works and a video.',
    features: ['Gradient hero', 'Features grid', 'Video section', 'Contact form'],
  },
  saffron: {
    id: 'saffron',
    name: 'Saffron',
    industry: 'Lifestyle & beauty',
    description: 'Warm and friendly: saffron and cream, classic headings, a photo wall.',
    features: ['Slideshow', 'Photo wall', 'Portrait product cards', 'Newsletter'],
  },
  prism: {
    id: 'prism',
    name: 'Prism',
    industry: 'Fashion & clean minimal',
    description: 'Black and white, perfectly balanced: mirrored image rows and a journal.',
    features: ['Collection tiles', 'Mirrored image-with-text', 'Blog on the home page', 'Square buttons'],
  },
  hearth: {
    id: 'hearth',
    name: 'Hearth',
    industry: 'Home & living',
    description: 'Warm and calm: room-set photography, shop by room, craft story and a natural palette.',
    features: ['Room-set slideshow', 'Shop by category tiles', 'Maker story', 'Journal'],
    premium: true,
  },
  ember: {
    id: 'ember',
    name: 'Ember',
    industry: 'Coffee, food & drink',
    description: 'Dark roast and copper: moody hero, origin story, subscription pitch and brewing gear.',
    features: ['Full-bleed dark hero', 'Origin story', 'Subscribe & save pitch', 'Brew guide FAQ'],
    premium: true,
  },
  kinetic: {
    id: 'kinetic',
    name: 'Kinetic',
    industry: 'Sports & activewear',
    description: 'Loud and fast: black and electric lime, big type, performance features and drops.',
    features: ['Action slideshow', 'Tech feature grid', 'Shop men / women / gear', 'Drop sign-up'],
    premium: true,
  },
  aurum: {
    id: 'aurum',
    name: 'Aurum',
    industry: 'Jewellery & luxury',
    description: 'Ivory and gold: serif type, slow editorial layout, craftsmanship and private appointments.',
    features: ['Editorial hero', 'Collage of pieces', 'Atelier story', 'Book a consultation'],
    premium: true,
  },
  volt: {
    id: 'volt',
    name: 'Volt',
    industry: 'Electronics & gadgets',
    description: 'Clean tech: white and electric blue, product spotlight, specs and a wide catalogue grid.',
    features: ['Product spotlight', 'Spec highlights', 'Category tiles', 'Support FAQ'],
    premium: true,
  },
  verdant: {
    id: 'verdant',
    name: 'Verdant',
    industry: 'Skincare & wellness',
    description: 'Soft sage and cream: ingredient story, routine steps, rounded cards and gentle type.',
    features: ['Botanical hero', 'Ingredients story', '3-step routine', 'Rounded product cards'],
    premium: true,
  },
}

export interface FaqItem {
  q: string
  a: string
}

export interface SiteSection {
  id: SectionId
  on: boolean
}

export interface SiteConfig {
  theme: ThemeId
  accent: AccentId
  headline: string
  tagline: string
  about: string
  shipping: string
  email: string
  address: string
  hours: string
  instagram: string
  sinceYear: string
  countries: string
  heroImage: string
  sections: SiteSection[]
  faq: FaqItem[]
}

export const DEFAULT_SITE: SiteConfig = {
  theme: 'lustre',
  accent: 'violet',
  headline: '',
  tagline: '',
  about: '',
  shipping: '',
  email: '',
  address: '',
  hours: '',
  instagram: '',
  sinceYear: '',
  countries: '',
  heroImage: '',
  sections: SECTION_IDS.map((id) => ({ id, on: id !== 'faq' })),
  faq: [],
}

const str = (v: unknown, max: number): string => (typeof v === 'string' ? v.trim().slice(0, max) : '')

/** Only http(s) image links; anything else is dropped. */
export function cleanUrl(v: unknown): string {
  const s = str(v, 1000)
  if (!s) return ''
  try {
    const u = new URL(s)
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : ''
  } catch {
    return ''
  }
}

/** Instagram handle without @ or URL. */
export function cleanHandle(v: unknown): string {
  const s = str(v, 120)
    .replace(/^https?:\/\/(www\.)?instagram\.com\//i, '')
    .replace(/^@/, '')
    .replace(/\/.*$/, '')
  return /^[A-Za-z0-9._]{1,30}$/.test(s) ? s : ''
}

/**
 * Turn any input (a saved row, an API body) into a valid config. Unknown
 * keys are dropped, text is trimmed and capped, every section appears
 * exactly once (missing ones are appended, switched on).
 */
export function cleanSite(input: unknown): SiteConfig {
  const b = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>
  const theme = (THEMES as readonly string[]).includes(b.theme as string) ? (b.theme as ThemeId) : DEFAULT_SITE.theme
  const accent = (ACCENTS as readonly string[]).includes(b.accent as string) ? (b.accent as AccentId) : DEFAULT_SITE.accent

  const seen = new Set<SectionId>()
  const sections: SiteSection[] = []
  if (Array.isArray(b.sections)) {
    for (const s of b.sections as Record<string, unknown>[]) {
      const id = s?.id as SectionId
      if (!(SECTION_IDS as readonly string[]).includes(id) || seen.has(id)) continue
      seen.add(id)
      sections.push({ id, on: s.on !== false })
    }
  }
  for (const d of DEFAULT_SITE.sections) if (!seen.has(d.id)) sections.push({ ...d })

  const faq: FaqItem[] = Array.isArray(b.faq)
    ? (b.faq as Record<string, unknown>[])
        .map((f) => ({ q: str(f?.q, 200), a: str(f?.a, 1000) }))
        .filter((f) => f.q && f.a)
        .slice(0, 12)
    : []

  return {
    theme,
    accent,
    headline: str(b.headline, 140),
    tagline: str(b.tagline, 200),
    about: str(b.about, 1500),
    shipping: str(b.shipping, 1500),
    email: str(b.email, 200),
    address: str(b.address, 300),
    hours: str(b.hours, 200),
    instagram: cleanHandle(b.instagram),
    sinceYear: /^(19|20)\d{2}$/.test(str(b.sinceYear, 4)) ? str(b.sinceYear, 4) : '',
    countries: str(b.countries, 20),
    heroImage: cleanUrl(b.heroImage),
    sections,
    faq,
  }
}

/** Colours per theme (and accent), applied as CSS variables. */
export interface ThemeTokens {
  bg: string
  surface: string
  text: string
  muted: string
  border: string
  accent: string
  accentText: string
  gradient: string
  heading: string
  body: string
  radius: string
}

const ACCENT_HEX: Record<AccentId, [string, string]> = {
  violet: ['#5b3df0', '#e64bd8'],
  rose: ['#be185d', '#f472b6'],
  gold: ['#92400e', '#d97706'],
  teal: ['#0f766e', '#14b8a6'],
  ink: ['#1e1b2e', '#4c4466'],
}

export function themeTokens(theme: ThemeId, accent: AccentId): ThemeTokens {
  const [a, b] = ACCENT_HEX[accent]
  const gradient = `linear-gradient(135deg, ${a}, ${b})`
  if (theme === 'maison') {
    return { bg: '#faf8f4', surface: '#ffffff', text: '#1b1722', muted: '#6b6474', border: '#ebe6de', accent: a, accentText: '#ffffff', gradient, heading: "'Instrument Serif', Georgia, serif", body: 'Inter, system-ui, sans-serif', radius: '18px' }
  }
  if (theme === 'wholesale') {
    return { bg: '#ffffff', surface: '#f8fafc', text: '#0f172a', muted: '#475569', border: '#e2e8f0', accent: a, accentText: '#ffffff', gradient: a, heading: 'Inter, system-ui, sans-serif', body: 'Inter, system-ui, sans-serif', radius: '10px' }
  }
  return { bg: '#120c20', surface: '#1c1430', text: '#f4efff', muted: '#b8b0cc', border: '#2c2340', accent: '#f4efff', accentText: '#120c20', gradient, heading: 'Outfit, system-ui, sans-serif', body: 'Inter, system-ui, sans-serif', radius: '18px' }
}

/** WhatsApp text for a quote basket. */
export function basketMessage(lines: { label: string; length?: number; qty: number }[]): string {
  const body = lines.map((l) => `${l.qty} x ${l.label}${l.length ? ` ${l.length}"` : ''}`).join('\n')
  return `Hi, I'd like to order:\n${body}\nPlease send me the total with shipping.`
}
