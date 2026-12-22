// Fills a store's SEO & GEO from what OrchidBird already knows about the
// business: the store's own words on its pages, products, shipping, ways to
// pay and invoice details. The AI only writes from these facts; address and
// contact come straight from the business's own records.
import type { SeoFaq } from './seo'

export interface SeoFacts {
  store: string
  /** Text the owner wrote on the store (banners, story, badges, FAQs). */
  storeText: string[]
  products: { name: string; category: string | null }[]
  collections: string[]
  priceFrom: number | null
  priceTo: number | null
  shipping: string[]
  shipsTo: string[]
  processing: string
  pay: string[]
  currencies: string[]
  seller: { name: string; address: string; country: string; phone: string; email: string }
  domain: string
}

export interface SeoDraft {
  title: string
  description: string
  keywords: string[]
  ai_summary: string
  faqs: SeoFaq[]
  founded: string
  price_range: string
  areas: string[]
}

export function autofillSystemPrompt(): string {
  return [
    'You write search-engine and AI-search settings for an online store.',
    'Use ONLY the facts given. Never invent numbers, years, prices, reviews, awards, certifications, delivery promises, materials or claims that are not in the facts. If a fact is missing, leave that field empty.',
    'Answer with JSON only, no other text, in this shape:',
    '{"title": string (30-60 characters, main keyword first, then the brand), "description": string (120-160 characters: what they sell, for whom, why buy from them), "keywords": string[] (8-15 search phrases buyers would type), "ai_summary": string (2-4 plain sentences: who they are, what they sell, where they are, who they sell to and what makes them different), "faqs": [{"q": string, "a": string}] (4-8 real buyer questions answered only from the facts), "founded": string (a year only if the facts state it, else ""), "price_range": string ("$", "$$", "$$$" or "$$$$" from the price range, else ""), "areas": string[] (countries or regions they sell to, only if the facts say so)}',
    'Write in plain, specific English. No hype words like "best in the world", no emojis.',
  ].join('\n')
}

export function autofillUserMessage(f: SeoFacts): string {
  const lines = [
    `Store name: ${f.store}`,
    f.domain ? `Website: ${f.domain}` : '',
    f.seller.name ? `Business name: ${f.seller.name}` : '',
    f.seller.address ? `Address: ${f.seller.address}${f.seller.country ? `, ${f.seller.country}` : ''}` : '',
    f.collections.length ? `Collections: ${f.collections.join(', ')}` : '',
    f.products.length ? `Products (${f.products.length}): ${f.products.slice(0, 60).map((p) => p.name).join('; ')}` : '',
    f.priceFrom !== null ? `Prices: from $${f.priceFrom} to $${f.priceTo} USD` : '',
    f.processing ? `Orders ship within: ${f.processing}` : '',
    f.shipping.length ? `Shipping options: ${f.shipping.join('; ')}` : '',
    f.shipsTo.length ? `Ships to: ${f.shipsTo.join(', ')}` : '',
    f.pay.length ? `Ways to pay: ${f.pay.join(', ')}` : '',
    f.currencies.length ? `Currencies shown: ${f.currencies.join(', ')}` : '',
    f.storeText.length ? `What the store says about itself:\n- ${f.storeText.slice(0, 40).join('\n- ')}` : '',
  ]
  return `Facts about the store:\n${lines.filter(Boolean).join('\n')}\n\nWrite the JSON now.`
}

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '')

/** Reads the AI answer; anything malformed is dropped rather than trusted. */
export function parseDraft(text: string): SeoDraft | null {
  const m = text.match(/\{[\s\S]*\}/)
  if (!m) return null
  let o: Record<string, unknown>
  try {
    o = JSON.parse(m[0]) as Record<string, unknown>
  } catch {
    return null
  }
  const list = (v: unknown, max: number, len: number) => (Array.isArray(v) ? v.map((x) => str(x, len)).filter(Boolean).slice(0, max) : [])
  const faqs = (Array.isArray(o.faqs) ? o.faqs : [])
    .map((x) => ({ q: str((x as SeoFaq)?.q, 200), a: str((x as SeoFaq)?.a, 1000) }))
    .filter((x) => x.q && x.a)
    .slice(0, 8)
  const founded = str(o.founded, 4)
  return {
    title: str(o.title, 70),
    description: str(o.description, 320),
    keywords: list(o.keywords, 15, 60),
    ai_summary: str(o.ai_summary, 800),
    faqs,
    founded: /^(1[89]|20)\d\d$/.test(founded) ? founded : '',
    price_range: /^\${1,4}$/.test(str(o.price_range, 4)) ? str(o.price_range, 4) : '',
    areas: list(o.areas, 30, 60),
  }
}

/** Splits "street, city, state postcode" loosely; the owner checks it before saving. */
export function splitAddress(address: string): { street: string; city: string; region: string; postcode: string } {
  const parts = address.split(/,|\n/).map((x) => x.trim()).filter(Boolean)
  const pc = address.match(/\b\d{5,6}\b/)?.[0] ?? ''
  const clean = parts.map((p) => p.replace(/\b\d{5,6}\b/, '').replace(/[-–]\s*$/, '').trim()).filter(Boolean)
  return {
    street: clean.slice(0, Math.max(1, clean.length - 2)).join(', '),
    city: clean.length >= 2 ? clean[clean.length - 2] : '',
    region: clean.length >= 3 ? clean[clean.length - 1] : '',
    postcode: pc,
  }
}

const COUNTRY_NAMES: Record<string, string> = { india: 'IN', 'united states': 'US', usa: 'US', 'united kingdom': 'GB', uk: 'GB', canada: 'CA', australia: 'AU', nigeria: 'NG', 'united arab emirates': 'AE', uae: 'AE', germany: 'DE', france: 'FR' }
export const countryCode = (c: string) => (/^[A-Za-z]{2}$/.test(c.trim()) ? c.trim().toUpperCase() : COUNTRY_NAMES[c.trim().toLowerCase()] ?? '')
