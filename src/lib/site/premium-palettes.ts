// Palette themes: eighteen premium looks built around a three-colour palette
// and the split hero (big headline one side, photo the other). Each one starts
// from a sample photo set and sample products of an existing theme (its
// "base"), renamed to its own sample brand. Everything is sample content the
// owner replaces; no prices, reviews or claims about a real store.
import type { PremiumCopy, PremiumDemo } from './premium'
import { PALETTE_WORDS } from './palette-copy'
import { OWN_PHOTO_SETS, PALETTE_PRODUCTS } from './palette-products'
import type { HomeKey } from './premium-layouts'

type Base = 'prism' | 'volt' | 'hearth' | 'spark' | 'kinetic' | 'verdant' | 'velocity' | 'lustre' | 'launch' | 'wholesale' | 'atelier' | 'saffron' | 'aurum' | 'maison' | 'ember'

export interface PaletteHero {
  eyebrow: string
  heading: string
  accent: string
  text: string
  button: string
}

export interface PaletteTheme {
  name: string
  base: Base
  brand: string
  industry: string
  description: string
  features: string[]
  /** [deep, light, accent]: the three colours of the palette. */
  palette: [string, string, string]
  /** Starts dark (deep background) or light. */
  mode: 'light' | 'dark'
  /** A fourth colour from the reference palette: the hero and feature bands use it. */
  extra?: string
  serif: boolean
  hero: [PaletteHero, PaletteHero]
  announce: string[]
}

export const PALETTE_IDS = [
  'couture', 'soundwave', 'aurora', 'velour', 'aubergine', 'neon', 'hydra', 'summit', 'nocturne',
  'marmalade', 'grove', 'velvet', 'pistachio', 'harbor', 'petal', 'voyage', 'crunch', 'citrus',
] as const
export type PaletteId = (typeof PALETTE_IDS)[number]

export const PALETTES: Record<PaletteId, PaletteTheme> = {
  couture: {
    name: 'Couture', base: 'prism', brand: 'Maison Ambre', industry: 'Fashion & couture',
    description: 'Mocha, champagne and burnt amber: an editorial fashion house with a dramatic split hero.',
    features: ['Editorial split hero', 'Lookbook collage', 'Serif headlines', 'Numbered slides'],
    palette: ['#5b4632', '#fbf3e4', '#c8792c'], extra: '#f4d9a0', mode: 'dark', serif: true,
    hero: [
      { eyebrow: 'The couture edit', heading: 'Form in', accent: 'motion', text: 'Sculptural silhouettes. A softer kind of statement.', button: 'Explore the collection' },
      { eyebrow: 'New season', heading: 'Draped in', accent: 'champagne', text: 'Pieces cut to move with you, from day to evening.', button: 'Shop new in' },
    ],
    announce: ['New season collection now online', 'Pieces cut to move with you'],
  },
  soundwave: {
    name: 'Soundwave', base: 'volt', brand: 'Echo Audio', industry: 'Audio & gadgets',
    description: 'Charcoal, lemon and electric lavender: bold product-first pages for headphones and tech.',
    features: ['Product-first split hero', 'Spec highlights', 'Bold sans headings', 'Comparison FAQ'],
    palette: ['#171717', '#ffffff', '#a66bff'], extra: '#fff21a', mode: 'light', serif: false,
    hero: [
      { eyebrow: 'Premium audio', heading: 'Sound', accent: 'redefined', text: 'Immersive sound, iconic design and all-day comfort.', button: 'Explore now' },
      { eyebrow: 'All-day battery', heading: 'Hear every', accent: 'detail', text: 'Deep bass, clear highs and 40 hours of play.', button: 'Shop audio' },
    ],
    announce: ['New audio just landed', 'Immersive sound, iconic design'],
  },
  aurora: {
    name: 'Aurora', base: 'hearth', brand: 'Northform Studio', industry: 'Interiors & architecture',
    description: 'Charcoal, aurora green and crimson: a dark, cinematic look for interiors, studios and real estate.',
    features: ['Cinematic dark hero', 'Project gallery', 'Studio story', 'Enquiry form'],
    palette: ['#171717', '#f2f2ef', '#39c95a'], extra: '#a31c1b', mode: 'dark', serif: true,
    hero: [
      { eyebrow: 'Modern spaces', heading: 'Built', accent: 'differently', text: 'Pieces that blend form, function and a finer way of living.', button: 'Explore projects' },
      { eyebrow: 'Made to last', heading: 'Light, wood', accent: 'and stone', text: 'Natural materials, shaped with care.', button: 'Shop the range' },
    ],
    announce: ['New pieces added every month', 'Natural materials, shaped with care'],
  },
  velour: {
    name: 'Velour', base: 'hearth', brand: 'Velour Living', industry: 'Furniture & home',
    description: 'Mocha brown, platinum and pale lavender: soft, modern living with flowing serif headlines.',
    features: ['Room-style split hero', 'Shop by room', 'Material story', 'Care FAQ'],
    palette: ['#6f4e37', '#e5e4e2', '#e6e0f0'], extra: '#e6e0f0', mode: 'dark', serif: true,
    hero: [
      { eyebrow: 'Furniture collection', heading: 'Modern', accent: 'living', text: 'Comfort meets contemporary, in every room.', button: 'Explore the collection' },
      { eyebrow: 'New in', heading: 'Soft lines,', accent: 'warm woods', text: 'Pieces made to be lived with.', button: 'Shop new in' },
    ],
    announce: ['New pieces just landed', 'Soft lines, warm woods'],
  },
  aubergine: {
    name: 'Aubergine', base: 'spark', brand: 'Quiet Hours', industry: 'Wellness & sleep',
    description: 'Ice silver, deep aubergine and marigold: a calm, confident look for one hero product.',
    features: ['One-product hero', 'Big typography', 'Why it works', 'Simple FAQ'],
    palette: ['#3a0f34', '#dde3e8', '#eaaa00'], mode: 'light', serif: false,
    hero: [
      { eyebrow: 'A calmer tomorrow', heading: 'Slow is a', accent: 'new power', text: 'A mindful approach to better rest, every night.', button: 'Explore now' },
      { eyebrow: 'Made for rest', heading: 'Sleep', accent: 'deeper', text: 'Simple, comfortable and made to last.', button: 'Shop now' },
    ],
    announce: ['A mindful approach to better rest', 'Simple, comfortable, made to last'],
  },
  neon: {
    name: 'Neon', base: 'kinetic', brand: 'Pulse Athletics', industry: 'Streetwear & activewear',
    description: 'Deep black, electric blue and neon rose: loud, high-energy pages for drops and streetwear.',
    features: ['Neon split hero', 'Drop countdown look', 'Wide grids', 'Size FAQ'],
    palette: ['#000000', '#f5f5f5', '#fc1d95'], extra: '#00a3fe', mode: 'dark', serif: false,
    hero: [
      { eyebrow: 'New drop', heading: 'Build. Grow.', accent: 'Scale.', text: 'Gear for every rep, run and recovery.', button: 'Shop the drop' },
      { eyebrow: 'Limited release', heading: 'Move', accent: 'louder', text: 'Bold colours, built to perform.', button: 'Shop now' },
    ],
    announce: ['New drop just landed', 'Bold colours, built to perform'],
  },
  hydra: {
    name: 'Hydra', base: 'verdant', brand: 'Hydra Botanics', industry: 'Skincare & wellness',
    description: 'Forest green, sand and electric purple: fresh, natural and a little bold.',
    features: ['Fresh split hero', 'Routine steps', 'Ingredient story', 'Skin FAQ'],
    palette: ['#1f3d2b', '#e8dcc4', '#8b5cf6'], mode: 'dark', serif: false,
    hero: [
      { eyebrow: 'Stay refreshed', heading: 'Verve', accent: 'flow', text: 'Pure hydration, every day.', button: 'Shop now' },
      { eyebrow: 'Rooted in nature', heading: 'Glow,', accent: 'naturally', text: 'Gentle botanical formulas for calm skin.', button: 'Build your routine' },
    ],
    announce: ['New botanical formulas', 'Vegan and cruelty free'],
  },
  summit: {
    name: 'Summit', base: 'velocity', brand: 'Summit Supply', industry: 'Tools & outdoor gear',
    description: 'Navy, cream and coral: rugged and clean, for tools, gear and big catalogues.',
    features: ['Bold split hero', 'Category grid', 'Fast-order layout', 'Support FAQ'],
    palette: ['#14213d', '#f4eded', '#ff6b5b'], mode: 'dark', serif: false,
    hero: [
      { eyebrow: 'Beyond', heading: 'The', accent: 'form', text: 'Tools and gear built for every job.', button: 'Explore the range' },
      { eyebrow: 'Built tough', heading: 'Ready for', accent: 'anything', text: 'Hundreds of products in one place.', button: 'Shop now' },
    ],
    announce: ['New gear just landed', 'Tools and gear for every job'],
  },
  nocturne: {
    name: 'Nocturne', base: 'lustre', brand: 'Nocturne Paris', industry: 'Perfume & fragrance',
    description: 'Midnight black, deep blue and lime: a mysterious, spaced-out luxury look for scents.',
    features: ['Dark glow hero', 'Scent notes', 'Gift sets', 'Fragrance FAQ'],
    palette: ['#0b0b0c', '#eef0f4', '#c6f432'], extra: '#093e78', mode: 'dark', serif: true,
    hero: [
      { eyebrow: 'The scent of', heading: 'Power', accent: 'after dark', text: 'A bold signature for the night.', button: 'Explore the collection' },
      { eyebrow: 'Eau de parfum', heading: 'Wear the', accent: 'night', text: 'Deep woods, cool citrus and a trail that lingers.', button: 'Shop scents' },
    ],
    announce: ['New scents just landed', 'Bold signatures for the night'],
  },
  marmalade: {
    name: 'Marmalade', base: 'launch', brand: 'Marmalade Pets', industry: 'Pets & toys',
    description: 'Navy, sandal and orange: a playful character-studio look for pet brands and toys.',
    features: ['Playful split hero', 'Rounded cards', 'Brand story', 'Care FAQ'],
    palette: ['#1b274a', '#e7d7ba', '#f38c2b'], mode: 'light', serif: false,
    hero: [
      { eyebrow: 'Character studio', heading: 'Small creatures,', accent: 'big feelings', text: 'Toys and treats made for little characters.', button: 'Explore the studio' },
      { eyebrow: 'Made to play', heading: 'Happy', accent: 'paws', text: 'Safe, sturdy and loved by pets.', button: 'Shop now' },
    ],
    announce: ['New toys just landed', 'Made for little characters'],
  },
  grove: {
    name: 'Grove', base: 'wholesale', brand: 'Grove Trade Co.', industry: 'B2B & trade supplies',
    description: 'Forest green, cream and coral: a trustworthy, modern look for wholesale and trade.',
    features: ['Big-word hero', 'Bulk price list', 'Trust badges', 'Trade FAQ'],
    palette: ['#2d493b', '#f3eadb', '#ff7f50'], mode: 'light', serif: false,
    hero: [
      { eyebrow: 'Trade supplies', heading: 'Innovation', accent: '& reliability', text: 'Supplies for trade and business.', button: 'Get a quote' },
      { eyebrow: 'For businesses', heading: 'Built for', accent: 'big orders', text: 'Tell us what you need and we will send a quote.', button: 'See the price list' },
    ],
    announce: ['Supplies for trade and business', 'Ask us for a quote on WhatsApp'],
  },
  velvet: {
    name: 'Velvet', base: 'atelier', brand: 'Velvet Room', industry: 'Luxury fashion & accessories',
    description: 'Charcoal, dusty purple and gold: a regal look for sarees, ethnic wear and luxury accessories.',
    features: ['Regal split hero', 'Collection lookbook', 'Gold accents', 'Care FAQ'],
    palette: ['#2c2830', '#f4eff6', '#f3bf4c'], extra: '#6b587c', mode: 'dark', serif: true,
    hero: [
      { eyebrow: 'Spring – Summer', heading: 'Velvet', accent: 'room', text: 'Drapes for the modern muse.', button: 'Explore the collection' },
      { eyebrow: 'Festive edit', heading: 'Made to', accent: 'celebrate', text: 'Rich colours, fine finishes, made to be treasured.', button: 'Shop the edit' },
    ],
    announce: ['Rich colours, fine finishes', 'New festive collection'],
  },
  pistachio: {
    name: 'Pistachio', base: 'saffron', brand: 'Pistachio & Co.', industry: 'Food, sweets & desserts',
    description: 'Pistachio green, ink and raspberry: a fresh, punchy look for sweets, food and treats.',
    features: ['Bold food hero', 'Flavour grid', 'Our kitchen story', 'Delivery FAQ'],
    palette: ['#141414', '#f6f9f0', '#e9145e'], extra: '#bdda9f', mode: 'light', serif: false,
    hero: [
      { eyebrow: 'Artisan made', heading: 'Made', accent: 'daily', text: 'Fresh ingredients, bold flavours, family recipes.', button: 'Explore flavours' },
      { eyebrow: 'Small batch', heading: 'Taste the', accent: 'difference', text: 'Made by hand in small batches.', button: 'Shop now' },
    ],
    announce: ['Made fresh every day', 'Bold flavours, family recipes'],
  },
  harbor: {
    name: 'Harbor', base: 'aurum', brand: 'Harbor & Gold', industry: 'Jewellery & gifts',
    description: 'Navy, cream and amber: classic and warm, with arched photos and soft serif type.',
    features: ['Arched photo hero', 'Gift guide', 'Atelier story', 'Client care FAQ'],
    palette: ['#16284c', '#f4ede4', '#ffb547'], mode: 'dark', serif: true,
    hero: [
      { eyebrow: 'Spring – Summer', heading: 'Evening', accent: 'gold', text: 'Pearl, deep blue stone and warm gold, made to be kept.', button: 'Explore the collection' },
      { eyebrow: 'Made by hand', heading: 'Gifts to', accent: 'treasure', text: 'Pieces made to be given.', button: 'Shop gifts' },
    ],
    announce: ['New season pieces now online', 'Pearl, gold and deep blue'],
  },
  petal: {
    name: 'Petal', base: 'maison', brand: 'Petal & Stem', industry: 'Flowers & gifts',
    description: 'Blush, deep wine and kelly green: a lush, romantic look for florists and gift shops.',
    features: ['Blooming split hero', 'Occasion grid', 'Bouquet story', 'Delivery FAQ'],
    palette: ['#4a0f24', '#fff6f8', '#2dc92a'], extra: '#f6cbd4', mode: 'light', serif: true,
    hero: [
      { eyebrow: 'Spring – Summer', heading: 'The bloom', accent: 'edit', text: 'A collection where couture meets nature.', button: 'Explore the collection' },
      { eyebrow: 'Hand tied', heading: 'Say it with', accent: 'flowers', text: 'Fresh bouquets, tied by hand.', button: 'Shop bouquets' },
    ],
    announce: ['New blooms this week', 'Bouquets tied by hand'],
  },
  voyage: {
    name: 'Voyage', base: 'atelier', brand: 'Voyage Co.', industry: 'Travel & leather goods',
    description: 'Cream, ink and red-orange: an adventurous, map-and-compass look for travel brands.',
    features: ['Explorer split hero', 'Collection grid', 'Craft story', 'Shipping FAQ'],
    palette: ['#050505', '#fdfbd4', '#ff4d00'], mode: 'light', serif: true,
    hero: [
      { eyebrow: 'Explore the', heading: 'World', accent: 'in style', text: 'Bags and goods made for the journey.', button: 'Plan your journey' },
      { eyebrow: 'Built to travel', heading: 'Pack', accent: 'lighter', text: 'Durable pieces that age beautifully.', button: 'Shop travel' },
    ],
    announce: ['New travel pieces just landed', 'Bags and goods made for the journey'],
  },
  crunch: {
    name: 'Crunch', base: 'saffron', brand: 'Golden Crunch', industry: 'Snacks & packaged food',
    description: 'Deep teal, cream and orange: a natural, appetising look for snacks and pantry brands.',
    features: ['Snack split hero', 'Flavour picker', 'Natural ingredients', 'Order FAQ'],
    palette: ['#013230', '#f3ebdd', '#ff6a1f'], mode: 'light', serif: true,
    hero: [
      { eyebrow: 'Pure natural snacks', heading: 'Crispy', accent: 'by nature', text: 'Real ingredients, perfect crunch.', button: 'Shop now' },
      { eyebrow: 'Small batch', heading: 'Snack', accent: 'better', text: 'Made with care and no shortcuts.', button: 'See flavours' },
    ],
    announce: ['Real ingredients, perfect crunch', 'New flavours every season'],
  },
  citrus: {
    name: 'Citrus', base: 'ember', brand: 'Citrus Co.', industry: 'Coffee, juice & drinks',
    description: 'Glacier blue, navy and lemon: bright and refreshing for drinks, coffee and beverages.',
    features: ['Splash split hero', 'Drinks grid', 'Sourcing story', 'Drinks FAQ'],
    palette: ['#0c1b48', '#eef6fd', '#f2ea1e'], extra: '#62a7ea', mode: 'light', serif: true,
    hero: [
      { eyebrow: 'Pure · fresh · natural', heading: 'Fresh', accent: 'splash', text: 'Real ingredients. Pure refreshment in every sip.', button: 'Shop now' },
      { eyebrow: 'Made fresh', heading: 'Sip', accent: 'brighter', text: 'Small batches, big flavour.', button: 'See the range' },
    ],
    announce: ['New flavours just landed', 'Small batches, big flavour'],
  },
}

// ---------- colours ----------
function rgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '')
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number]
}
function hex(c: number[]): string {
  return '#' + c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')
}
/** a mixed with b: t = 0 gives a, 1 gives b. */
export function mix(a: string, b: string, t: number): string {
  const x = rgb(a)
  const y = rgb(b)
  return hex(x.map((v, i) => v + (y[i] - v) * t))
}
function lum(c: string): number {
  const [r, g, b] = rgb(c).map((v) => {
    const s = v / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
export function contrast(a: string, b: string): number {
  const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m)
  return (x + 0.05) / (y + 0.05)
}
/** Black or white, whichever reads better on c. */
export function onColour(c: string, dark = '#111111', light = '#ffffff'): string {
  return contrast(c, dark) >= contrast(c, light) ? dark : light
}

type Scheme = [string, string, string, string, string]

/** The best text colour of the candidates on bg, and bg nudged until that text reads (4.5:1). */
function readable(bg: string, candidates: string[]): [string, string] {
  // the palette's own colours first, plain black or white only when neither reads
  const own = candidates.slice(0, 2).filter((c) => contrast(bg, c) >= 4.5).sort((a, b) => contrast(bg, b) - contrast(bg, a))
  const text = own[0] ?? candidates.reduce((a, b) => (contrast(bg, b) > contrast(bg, a) ? b : a))
  const away = lum(text) > 0.5 ? '#000000' : '#ffffff'
  let out = bg
  for (let t = 0.05; contrast(out, text) < 4.5 && t <= 1; t += 0.05) out = mix(bg, away, t)
  return [out, text]
}
/** A button colour and its label colour that read (3:1), preferring the accent. */
function button(bg: string, accent: string, deep: string, light: string): [string, string] {
  if (contrast(bg, accent) >= 1.6) {
    const own = [deep, light].filter((c) => contrast(accent, c) >= 3).sort((a, b) => contrast(accent, b) - contrast(accent, a))
    const label = own[0] ?? [deep, light, '#111111', '#ffffff'].reduce((a, b) => (contrast(accent, b) > contrast(accent, a) ? b : a))
    if (contrast(accent, label) >= 3) return [accent, label]
  }
  const solid = contrast(bg, deep) >= contrast(bg, light) ? deep : light
  return [solid, solid === deep ? light : deep]
}

/** Five schemes from a palette: 0 main, 1 hero (fourth colour), 2 accent band, 3 the opposite of main, 4 soft. */
export function paletteSchemes(t: PaletteTheme): Scheme[] {
  const [deep, light, accent] = t.palette
  const make = (raw: string): Scheme => {
    const [bg, text] = readable(raw, [deep, light, '#111111', '#ffffff'])
    return [bg, text, ...button(bg, accent, deep, light), mix(bg, text, 0.07)]
  }
  const main = make(t.mode === 'dark' ? deep : light)
  const hero = make(t.extra ?? (t.mode === 'dark' ? deep : light))
  const band = make(accent)
  const deepest = make(t.mode === 'dark' ? light : deep)
  const soft = make(t.extra && t.extra !== hero[0] ? t.extra : mix(light, accent, 0.12))
  return [main, hero, band, deepest, soft]
}

// ---------- demo content from the base theme ----------
function rebrand<T>(value: T, from: string, to: string): T {
  const short = from.split(/[\s&.]/)[0]
  let json = JSON.stringify(value).split(from).join(to)
  if (short.length > 3 && short !== from) json = json.replace(new RegExp(`\\b${short}\\b`, 'g'), to.split(/[\s&.]/)[0] || to)
  return JSON.parse(json) as T
}

/** Colour scheme of each home section, by section, so the palette runs down the whole page in any order. */
export const PALETTE_HOME: Record<HomeKey, number> = {
  hero: 1, badges: 2, cats: 0, best: 0, guide: 0, story: 4, steps: 0, spot: 3, columns: 0, banner: 1, collage: 0, about: 2,
  tabs: 4, trade: 1, feature: 3, video: 0, gallery: 4, faq: 0, journal: 0, news: 2, contact: 3,
}

export function paletteDemo(base: Record<string, PremiumDemo>): Record<PaletteId, PremiumDemo> {
  return Object.fromEntries(PALETTE_IDS.map((id) => {
    const t = PALETTES[id]
    const b = base[t.base]
    return [id, OWN_PHOTO_SETS.includes(id) ? { brand: t.brand, products: PALETTE_PRODUCTS[id] } : { ...rebrand(b, b.brand, t.brand), brand: t.brand }]
  })) as Record<PaletteId, PremiumDemo>
}

export function paletteCopy(base: Record<string, PremiumCopy>, demo: Record<string, PremiumDemo>): Record<PaletteId, PremiumCopy> {
  return Object.fromEntries(PALETTE_IDS.map((id) => {
    const t = PALETTES[id]
    const c = rebrand(base[t.base], demo[t.base].brand, t.brand)
    return [id, {
      ...c,
      gallery: c.gallery.startsWith('#') ? `Life with ${t.brand}` : c.gallery,
      // words written for the theme's own photos
      ...(OWN_PHOTO_SETS.includes(id) ? PALETTE_WORDS[id] : {}),
      announce: t.announce,
      slides: t.hero.map((x) => ({ heading: `${x.heading} ${x.accent}`, text: x.text, button: x.button })),
    }]
  })) as Record<PaletteId, PremiumCopy>
}
