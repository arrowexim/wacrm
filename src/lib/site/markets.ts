// ============================================================
// Markets: other languages and currencies for the store.
//
// Languages: the owner turns on languages; AI translates every word
// buyers see (theme text, pages, posts, menus, products and the store's
// own button labels) into a map original → translation per language,
// which the owner can correct. Buyers switch with ?lang=fr.
//
// Currencies: prices are set in US dollars. Buyers can see them in
// another currency at the owner's rate, marked "≈"; orders, WhatsApp
// messages and invoices stay in US dollars.
// ============================================================

import { SECTIONS, type Field } from './schema'
import type { SiteDoc } from './doc'
import type { StoreContent } from './content'

export interface Language {
  code: string
  name: string
  native: string
  rtl?: boolean
}
export const LANGUAGES: Language[] = [
  { code: 'fr', name: 'French', native: 'Français' },
  { code: 'es', name: 'Spanish', native: 'Español' },
  { code: 'pt', name: 'Portuguese', native: 'Português' },
  { code: 'de', name: 'German', native: 'Deutsch' },
  { code: 'it', name: 'Italian', native: 'Italiano' },
  { code: 'nl', name: 'Dutch', native: 'Nederlands' },
  { code: 'ar', name: 'Arabic', native: 'العربية', rtl: true },
  { code: 'tr', name: 'Turkish', native: 'Türkçe' },
  { code: 'ru', name: 'Russian', native: 'Русский' },
  { code: 'zh', name: 'Chinese (Simplified)', native: '简体中文' },
  { code: 'ja', name: 'Japanese', native: '日本語' },
  { code: 'ko', name: 'Korean', native: '한국어' },
  { code: 'hi', name: 'Hindi', native: 'हिन्दी' },
  { code: 'ta', name: 'Tamil', native: 'தமிழ்' },
  { code: 'sw', name: 'Swahili', native: 'Kiswahili' },
  { code: 'ha', name: 'Hausa', native: 'Hausa' },
  { code: 'yo', name: 'Yoruba', native: 'Yorùbá' },
  { code: 'pl', name: 'Polish', native: 'Polski' },
  { code: 'ro', name: 'Romanian', native: 'Română' },
  { code: 'vi', name: 'Vietnamese', native: 'Tiếng Việt' },
  { code: 'id', name: 'Indonesian', native: 'Bahasa Indonesia' },
]
export const LANGUAGE_CODES = LANGUAGES.map((l) => l.code)
export const languageOf = (code: string | null | undefined) => LANGUAGES.find((l) => l.code === code) ?? null

export const CURRENCIES = [
  'EUR', 'GBP', 'CAD', 'AUD', 'NZD', 'AED', 'SAR', 'QAR', 'KWD', 'NGN', 'GHS', 'ZAR', 'KES', 'XOF', 'XAF', 'EGP', 'MAD',
  'INR', 'PKR', 'BDT', 'LKR', 'CNY', 'JPY', 'KRW', 'SGD', 'MYR', 'IDR', 'PHP', 'THB', 'VND', 'TRY', 'RUB', 'BRL', 'MXN',
  'COP', 'CLP', 'PEN', 'ARS', 'CHF', 'SEK', 'NOK', 'DKK', 'PLN', 'ILS',
] as const

export const MAX_LANGUAGES = 8
export const MAX_CURRENCIES = 12
export const MAX_ENTRIES = 3000
const MAX_TEXT = 4000

export interface Markets {
  /** Language codes turned on, besides English. */
  languages: string[]
  /** language → original English text → translation. */
  translations: Record<string, Record<string, string>>
  currencies: { code: string; rate: number }[]
}

export function defaultMarkets(): Markets {
  return { languages: [], translations: {}, currencies: [] }
}

const s = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\u0000/g, '').slice(0, max) : '')

export function cleanMarkets(input: unknown): Markets {
  const b = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>
  const languages = Array.isArray(b.languages)
    ? [...new Set((b.languages as unknown[]).filter((c): c is string => typeof c === 'string' && LANGUAGE_CODES.includes(c)))].slice(0, MAX_LANGUAGES)
    : []
  const translations: Markets['translations'] = {}
  const raw = (b.translations && typeof b.translations === 'object' ? b.translations : {}) as Record<string, unknown>
  for (const code of languages) {
    const m = raw[code]
    if (!m || typeof m !== 'object') continue
    const out: Record<string, string> = {}
    let n = 0
    for (const [k, v] of Object.entries(m as Record<string, unknown>)) {
      const key = s(k, MAX_TEXT)
      const val = s(v, MAX_TEXT * 2).trim()
      if (!key.trim() || !val) continue
      out[key] = val
      if (++n >= MAX_ENTRIES) break
    }
    translations[code] = out
  }
  const seen = new Set<string>()
  const currencies: Markets['currencies'] = []
  for (const c of Array.isArray(b.currencies) ? (b.currencies as Record<string, unknown>[]) : []) {
    const code = typeof c?.code === 'string' ? c.code.toUpperCase() : ''
    const rate = typeof c?.rate === 'number' ? c.rate : Number(c?.rate)
    if (!(CURRENCIES as readonly string[]).includes(code) || seen.has(code) || !Number.isFinite(rate) || rate <= 0 || rate > 1_000_000) continue
    seen.add(code)
    currencies.push({ code, rate: Math.round(rate * 1e6) / 1e6 })
    if (currencies.length >= MAX_CURRENCIES) break
  }
  return { languages, translations, currencies }
}

// ---------- the store's own words ----------

/** Fixed words the storefront shows, so they can be translated too. */
export const UI_STRINGS = [
  'Payment', 'Payments are processed securely. We never see your card details.', 'Please wait…', 'Place order', 'Pay by card', 'Pay with UPI or card', 'Continue to payment',
  'PayPal', 'Card', 'UPI, cards and net banking', 'Cash on delivery', 'Bank or UPI transfer', 'You will see the payment details after you place the order.',
  'All products',
  'All',
  'From',
  'Under',
  'Sold out',
  'in stock',
  'Ask on WhatsApp',
  'Tags:',
  'Thank you!',
  'Blog',
  'No products here yet.',
  'No posts yet.',
  'Option',
  'Quantity',
  'Order on WhatsApp',
  'Chat on WhatsApp',
  'Name',
  'WhatsApp number (with country code)',
  'Company',
  'Country',
  'Message',
  'Email',
  'Send',
  'Sending…',
  'Thanks! We will get back to you soon.',
  'Something went wrong. Please try again.',
  'Product (100 g)',
  'Tap a price to add it to your order.',
  'per 100 g',
  'Add to order',
  'Remove',
  'items · before shipping',
  'item · before shipping',
  'Online ordering is not open yet. Please contact the store.',
  'Send order on WhatsApp',
  'Prices are in US dollars. Converted prices are approximate; you pay in US dollars.',
  'Language',
  'Currency',
  'Read more',
  'Hi, I saw your website and would like to order.',
  'Checkout',
  'Order on WhatsApp',
  'Shipping',
  'Express DHL / FedEx, 3–5 days',
  'Standard, 10–12 days',
  "Transit times don't include customs clearance.",
  'Change',
  'Full name',
  'Email',
  'WhatsApp or phone',
  'Street address',
  'Apartment, suite',
  'City',
  'State or region',
  'Postcode',
  'Country',
  'Choose',
  'optional',
  'Remember my details on this device for one-tap checkout',
  'Subtotal',
  'Volume discount',
  'Payment fee',
  'Total',
  'You pay in US dollars',
  'Opening PayPal…',
  'Pay in one tap with PayPal',
  'Pay with PayPal or card',
  'Close',
  'This basket could not be priced.',
  'No connection. Please try again.',
  'Something went wrong. Please try again.',
  'Search',
  'Search products',
  'Search results for',
  'Nothing matched. Try fewer or different words.',
  'Type what you are looking for.',
  'Get our app',
  'Discount code',
  'Apply',
  'On iPhone: tap Share, then Add to Home Screen.',
] as const

// ---------- collecting text to translate ----------

const TRANSLATABLE: Field['type'][] = ['text', 'textarea', 'richtext']
const SKIP = /^(https?:|mailto:|tel:|\/|#)|^[\d\s.,%+\-–—:/"'$€£₹x×]*$/i

function addText(out: Set<string>, v: unknown) {
  if (typeof v !== 'string') return
  const t = v.trim()
  if (!t || t.length > MAX_TEXT || SKIP.test(t)) return
  out.add(t)
}

function walkSettings(out: Set<string>, fields: Field[], settings: Record<string, unknown>) {
  for (const f of fields) if (TRANSLATABLE.includes(f.type)) addText(out, settings[f.id])
}

/** Every text buyers can see, in a stable order. */
export function collectStrings(
  doc: SiteDoc,
  content: StoreContent,
  extra: { products?: { name: string; description: string }[]; collections?: { name: string }[]; priceRows?: { label: string }[] } = {},
): string[] {
  const out = new Set<string>()
  const sections = [...doc.header, ...Object.values(doc.templates).flat(), ...doc.footer]
  for (const sec of sections) {
    const def = SECTIONS[sec.type]
    if (!def) continue
    walkSettings(out, def.fields, sec.settings)
    for (const b of sec.blocks) {
      const bd = def.blocks?.[b.type]
      if (bd) walkSettings(out, bd.fields, b.settings)
    }
  }
  for (const p of content.pages) {
    addText(out, p.title)
    addText(out, p.body)
    addText(out, p.seo_title)
    addText(out, p.seo_description)
  }
  for (const p of content.posts) {
    addText(out, p.title)
    addText(out, p.excerpt)
    addText(out, p.body)
    addText(out, p.seo_title)
    addText(out, p.seo_description)
  }
  for (const m of [...content.menus.main, ...content.menus.footer]) addText(out, m.label)
  addText(out, content.prefs.title)
  addText(out, content.prefs.description)
  addText(out, content.embeds.whatsapp.label)
  addText(out, content.embeds.whatsapp.message)
  for (const c of extra.collections ?? []) addText(out, c.name)
  for (const r of extra.priceRows ?? []) addText(out, r.label)
  for (const p of extra.products ?? []) {
    addText(out, p.name)
    addText(out, p.description)
  }
  for (const u of UI_STRINGS) out.add(u)
  return [...out]
}

// ---------- applying a language ----------

export type Tr = (text: string) => string
export function translator(map: Record<string, string> | null | undefined): Tr {
  if (!map) return (t) => t
  return (t) => {
    if (typeof t !== 'string') return t
    const k = t.trim()
    return (k && map[k]) || t
  }
}

function trSettings(fields: Field[], settings: Record<string, unknown>, tr: Tr): Record<string, unknown> {
  const out = { ...settings }
  for (const f of fields) if (TRANSLATABLE.includes(f.type) && typeof out[f.id] === 'string') out[f.id] = tr(out[f.id] as string)
  return out
}

export function translateDoc(doc: SiteDoc, tr: Tr): SiteDoc {
  const sec = (list: SiteDoc['header']) =>
    list.map((x) => {
      const def = SECTIONS[x.type]
      if (!def) return x
      return {
        ...x,
        settings: trSettings(def.fields, x.settings, tr),
        blocks: x.blocks.map((b) => {
          const bd = def.blocks?.[b.type]
          return bd ? { ...b, settings: trSettings(bd.fields, b.settings, tr) } : b
        }),
      }
    })
  return {
    ...doc,
    header: sec(doc.header),
    footer: sec(doc.footer),
    templates: Object.fromEntries(Object.entries(doc.templates).map(([k, v]) => [k, sec(v)])) as SiteDoc['templates'],
  }
}

export function translateContent(c: StoreContent, tr: Tr): StoreContent {
  return {
    ...c,
    pages: c.pages.map((p) => ({ ...p, title: tr(p.title), body: tr(p.body), seo_title: tr(p.seo_title), seo_description: tr(p.seo_description) })),
    posts: c.posts.map((p) => ({ ...p, title: tr(p.title), excerpt: tr(p.excerpt), body: tr(p.body), seo_title: tr(p.seo_title), seo_description: tr(p.seo_description) })),
    menus: { main: c.menus.main.map((m) => ({ ...m, label: tr(m.label) })), footer: c.menus.footer.map((m) => ({ ...m, label: tr(m.label) })) },
    prefs: { ...c.prefs, title: tr(c.prefs.title), description: tr(c.prefs.description) },
    embeds: { ...c.embeds, whatsapp: { ...c.embeds.whatsapp, label: tr(c.embeds.whatsapp.label), message: tr(c.embeds.whatsapp.message) } },
  }
}

// ---------- money ----------

export type StoreRate = { code: string; rate: number }

/** A new currency starts at 1; no currency on offer is worth exactly one dollar, so 1 means "not set yet". */
export const rateSet = (rate: number) => rate > 0 && rate !== 1

/** The store's own exchange rates (Markets) from its saved content: units of each currency per US dollar. Unset rates are left out. */
export function storeRates(storeContent: unknown): StoreRate[] {
  const cur = ((storeContent ?? {}) as { markets?: { currencies?: unknown } }).markets?.currencies
  if (!Array.isArray(cur)) return []
  return cur.flatMap((c) => {
    const o = (c ?? {}) as { code?: unknown; rate?: unknown }
    return typeof o.code === 'string' && typeof o.rate === 'number' && rateSet(o.rate) ? [{ code: o.code.toUpperCase(), rate: o.rate }] : []
  })
}

/**
 * A product's price in US dollars, the currency stores show and charge from.
 * Null when it is priced in a currency the store has no rate for: selling
 * the bare number as dollars would charge the wrong amount.
 */
export function usdPrice(price: number, currency: string | null | undefined, rates: StoreRate[]): number | null {
  const code = (currency || 'USD').toUpperCase()
  if (!(price > 0)) return null
  if (code === 'USD') return price
  const rate = rates.find((r) => r.code === code)?.rate
  if (!rate) return null
  const usd = Math.round((price / rate) * 100) / 100
  return usd > 0 ? usd : null
}

export function formatMoney(usd: number, currency: { code: string; rate: number } | null, locale = 'en'): string {
  if (!currency || currency.code === 'USD') return `$${Number.isInteger(usd) ? usd : usd.toFixed(2)}`
  const v = usd * currency.rate
  try {
    const big = v >= 1000
    return `≈ ${new Intl.NumberFormat(locale, { style: 'currency', currency: currency.code, maximumFractionDigits: big ? 0 : 2, minimumFractionDigits: 0 }).format(v)}`
  } catch {
    return `≈ ${currency.code} ${v.toFixed(2)}`
  }
}

// ---------- AI translation ----------

export const TRANSLATE_SITE_PROMPT = `You translate an online store's website text for its buyers.
You get a JSON array of English texts and a target language. Answer with JSON only: an array of the same length, in the same order, with each text translated.
Rules:
- Keep the meaning, tone and length. Use the store's wording, natural for shoppers in that language.
- Keep exactly as they are: brand and product names that are names (e.g. a shop or brand name), numbers, prices, units (inch, ", g, kg), emails, phone numbers, links and emojis.
- Keep formatting marks exactly: **bold**, *italic*, [label](link) (translate only the label, never the link), lines starting with "- ", and line breaks.
- Do not add notes, quotes or explanations.`

/** Split texts into batches that fit one AI answer. */
export function batches(texts: string[], maxChars = 3500, maxItems = 60): string[][] {
  const out: string[][] = []
  let cur: string[] = []
  let size = 0
  for (const t of texts) {
    if (cur.length && (size + t.length > maxChars || cur.length >= maxItems)) {
      out.push(cur)
      cur = []
      size = 0
    }
    cur.push(t)
    size += t.length
  }
  if (cur.length) out.push(cur)
  return out
}

export function parseTranslations(raw: string, expected: number): string[] | null {
  const m = raw.match(/\[[\s\S]*\]/)
  if (!m) return null
  try {
    const arr = JSON.parse(m[0]) as unknown
    if (!Array.isArray(arr) || arr.length !== expected) return null
    return arr.map((x) => (typeof x === 'string' ? x : ''))
  } catch {
    return null
  }
}
