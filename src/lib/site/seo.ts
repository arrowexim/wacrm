// SEO & GEO: search-engine and AI-search settings for a store, and the files
// built from them (robots.txt, sitemap.xml, llms.txt, JSON-LD).
import type { StoreData } from './data'

export const BUSINESS_TYPES = ['Online store', 'Local shop', 'Online and local'] as const
export type BusinessType = (typeof BUSINESS_TYPES)[number]

/** AI crawlers a store can let in or keep out. */
export const AI_BOTS = ['GPTBot', 'OAI-SearchBot', 'ChatGPT-User', 'ClaudeBot', 'Claude-SearchBot', 'PerplexityBot', 'Google-Extended', 'Applebot-Extended', 'CCBot', 'Bytespider'] as const

export interface SeoFaq { q: string; a: string }
export interface SeoGeo {
  /** Let search engines index the store (only applies on its own domain). */
  index: boolean
  /** Add structured data (JSON-LD) so Google shows rich results. */
  structured: boolean
  /** Let AI assistants read the store (ChatGPT, Claude, Perplexity, Gemini…). */
  ai_crawlers: boolean
  /** Serve /llms.txt, a plain summary of the store for AI assistants. */
  llms: boolean
  /** Two to four sentences on who you are, for AI answers and llms.txt. */
  ai_summary: string
  faqs: SeoFaq[]
  keywords: string[]
  bing_verify: string
  pinterest_verify: string
  business: {
    type: BusinessType
    legal_name: string
    street: string
    city: string
    region: string
    postcode: string
    /** Two-letter country code, like IN or US. */
    country: string
    phone: string
    email: string
    lat: string
    lng: string
    hours: string
    price_range: string
    founded: string
  }
  /** Countries or cities you sell to. */
  areas: string[]
}

export function defaultSeo(): SeoGeo {
  return {
    index: true,
    structured: true,
    ai_crawlers: true,
    llms: true,
    ai_summary: '',
    faqs: [],
    keywords: [],
    bing_verify: '',
    pinterest_verify: '',
    business: { type: 'Online store', legal_name: '', street: '', city: '', region: '', postcode: '', country: '', phone: '', email: '', lat: '', lng: '', hours: '', price_range: '', founded: '' },
    areas: [],
  }
}

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, max) : '')
const list = (v: unknown, n: number, max: number) =>
  Array.isArray(v) ? [...new Set((v as unknown[]).map((x) => str(x, max)).filter(Boolean))].slice(0, n) : []
const coord = (v: unknown, lim: number) => {
  const s = str(v, 20)
  const n = Number(s)
  return s && Number.isFinite(n) && Math.abs(n) <= lim ? String(n) : ''
}

export function cleanSeo(raw: unknown): SeoGeo {
  const d = defaultSeo()
  const b = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const biz = (b.business && typeof b.business === 'object' ? b.business : {}) as Record<string, unknown>
  const bing = str(b.bing_verify, 100)
  const pin = str(b.pinterest_verify, 100)
  const email = str(biz.email, 120)
  const country = str(biz.country, 3).toUpperCase()
  return {
    index: typeof b.index === 'boolean' ? b.index : d.index,
    structured: typeof b.structured === 'boolean' ? b.structured : d.structured,
    ai_crawlers: typeof b.ai_crawlers === 'boolean' ? b.ai_crawlers : d.ai_crawlers,
    llms: typeof b.llms === 'boolean' ? b.llms : d.llms,
    ai_summary: str(b.ai_summary, 800),
    faqs: (Array.isArray(b.faqs) ? (b.faqs as Record<string, unknown>[]) : [])
      .map((f) => ({ q: str(f?.q, 200), a: str(f?.a, 1000) }))
      .filter((f) => f.q && f.a)
      .slice(0, 15),
    keywords: list(b.keywords, 15, 60),
    bing_verify: /^[A-Za-z0-9]{10,64}$/.test(bing) ? bing : '',
    pinterest_verify: /^[A-Za-z0-9]{10,64}$/.test(pin) ? pin : '',
    business: {
      type: (BUSINESS_TYPES as readonly string[]).includes(biz.type as string) ? (biz.type as BusinessType) : d.business.type,
      legal_name: str(biz.legal_name, 120),
      street: str(biz.street, 160),
      city: str(biz.city, 80),
      region: str(biz.region, 80),
      postcode: str(biz.postcode, 20),
      country: /^[A-Z]{2}$/.test(country) ? country : '',
      phone: str(biz.phone, 30).replace(/[^\d+()\s-]/g, ''),
      email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : '',
      lat: coord(biz.lat, 90),
      lng: coord(biz.lng, 180),
      hours: str(biz.hours, 120),
      price_range: str(biz.price_range, 10),
      founded: /^\d{4}$/.test(str(biz.founded, 4)) ? str(biz.founded, 4) : '',
    },
    areas: list(b.areas, 30, 60),
  }
}

/** Absolute links: the store's own domain when it has one, else the store link. */
export function storeUrl(origin: string, base: string, path = '/') {
  const p = path === '/' ? '' : path
  return `${origin}${base}${p}` || `${origin}/`
}

export function robotsTxt(seo: SeoGeo, sitemap: string, ownDomain: boolean): string {
  const lines: string[] = []
  if (!ownDomain || !seo.index) {
    lines.push('User-agent: *', 'Disallow: /', '')
    return lines.join('\n')
  }
  if (!seo.ai_crawlers) {
    for (const bot of AI_BOTS) lines.push(`User-agent: ${bot}`, 'Disallow: /', '')
  }
  lines.push('User-agent: *', 'Allow: /', 'Disallow: /checkout', 'Disallow: /search', '', `Sitemap: ${sitemap}`, '')
  return lines.join('\n')
}

const xml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

export function sitemapXml(data: StoreData, abs: (path: string) => string): string {
  const now = new Date().toISOString().slice(0, 10)
  const urls: { loc: string; lastmod?: string; img?: string }[] = [{ loc: abs('/'), lastmod: now }]
  urls.push({ loc: abs('/collections/all') })
  for (const c of data.collections) urls.push({ loc: abs(`/collections/${encodeURIComponent(c.handle)}`) })
  for (const p of data.products) urls.push({ loc: abs(`/products/${encodeURIComponent(p.id)}`), img: p.image ?? undefined })
  for (const pg of data.content.pages) if (pg.visible) urls.push({ loc: abs(`/pages/${encodeURIComponent(pg.handle)}`), lastmod: pg.updated_at.slice(0, 10) })
  const posts = data.content.posts.filter((p) => p.published)
  if (posts.length) urls.push({ loc: abs('/blogs/news') })
  for (const p of posts) urls.push({ loc: abs(`/blogs/news/${encodeURIComponent(p.handle)}`), lastmod: p.published_at.slice(0, 10), img: p.image || undefined })
  const body = urls
    .slice(0, 50000)
    .map((u) => `  <url><loc>${xml(u.loc)}</loc>${u.lastmod ? `<lastmod>${u.lastmod}</lastmod>` : ''}${u.img ? `<image:image><image:loc>${xml(u.img)}</image:loc></image:image>` : ''}</url>`)
    .join('\n')
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n${body}\n</urlset>\n`
}

const md = (s: string) => s.replace(/\s+/g, ' ').trim()
const money = (n: number) => (Number.isFinite(n) ? n.toFixed(2).replace(/\.00$/, '') : '')

export function llmsTxt(data: StoreData, abs: (path: string) => string): string {
  const seo = data.content.seo
  const p = data.content.prefs
  const name = p.title || data.title
  const out: string[] = [`# ${md(name)}`, '']
  const summary = md(seo.ai_summary || p.description)
  if (summary) out.push(`> ${summary}`, '')
  const biz = seo.business
  const facts = [
    biz.legal_name && `Legal name: ${biz.legal_name}`,
    biz.founded && `Founded: ${biz.founded}`,
    [biz.city, biz.region, biz.country].filter(Boolean).length ? `Location: ${[biz.street, biz.city, biz.region, biz.postcode, biz.country].filter(Boolean).join(', ')}` : '',
    seo.areas.length ? `Ships to / serves: ${seo.areas.join(', ')}` : '',
    biz.phone && `Phone: ${biz.phone}`,
    biz.email && `Email: ${biz.email}`,
    biz.hours && `Hours: ${biz.hours}`,
    `Website: ${abs('/')}`,
  ].filter(Boolean)
  out.push('## About', '', ...facts.map((f) => `- ${f}`), '')
  const products = data.products.slice(0, 200)
  if (products.length) {
    out.push('## Products', '')
    for (const pr of products) {
      const prices = pr.options.map((o) => o.price).filter((n) => n > 0)
      const from = prices.length ? ` (from ${money(Math.min(...prices))})` : ''
      const desc = md(pr.description).slice(0, 160)
      out.push(`- [${md(pr.name)}](${abs(`/products/${encodeURIComponent(pr.id)}`)})${from}${desc ? `: ${desc}` : ''}`)
    }
    out.push('')
  }
  const pages = data.content.pages.filter((x) => x.visible)
  if (pages.length) {
    out.push('## Pages', '')
    for (const pg of pages) out.push(`- [${md(pg.title)}](${abs(`/pages/${encodeURIComponent(pg.handle)}`)})`)
    out.push('')
  }
  if (seo.faqs.length) {
    out.push('## FAQ', '')
    for (const f of seo.faqs) out.push(`### ${md(f.q)}`, '', md(f.a), '')
  }
  return out.join('\n')
}

type Json = Record<string, unknown>

/** Structured data for the home page: the business, the website and its FAQ. */
export function homeJsonLd(data: StoreData, abs: (path: string) => string): Json[] {
  const seo = data.content.seo
  if (!seo.structured) return []
  const p = data.content.prefs
  const name = p.title || data.title
  const biz = seo.business
  const local = biz.type !== 'Online store' && !!(biz.street || biz.city)
  const logoRaw = data.doc.header.find((x) => x.type === 'header')?.settings.logo
  const logo = typeof logoRaw === 'string' && /^https:\/\//.test(logoRaw) ? logoRaw : ''
  const sameAs = Object.values(data.doc.theme.social ?? {}).filter((u): u is string => typeof u === 'string' && /^https:\/\//.test(u))
  const org: Json = {
    '@context': 'https://schema.org',
    '@type': local ? 'Store' : 'OnlineStore',
    name,
    url: abs('/'),
    ...(seo.ai_summary || p.description ? { description: seo.ai_summary || p.description } : {}),
    ...(logo ? { logo } : {}),
    ...(p.share_image ? { image: p.share_image } : {}),
    ...(biz.legal_name ? { legalName: biz.legal_name } : {}),
    ...(biz.founded ? { foundingDate: biz.founded } : {}),
    ...(biz.phone ? { telephone: biz.phone } : {}),
    ...(biz.email ? { email: biz.email } : {}),
    ...(biz.street || biz.city || biz.country
      ? { address: { '@type': 'PostalAddress', streetAddress: biz.street || undefined, addressLocality: biz.city || undefined, addressRegion: biz.region || undefined, postalCode: biz.postcode || undefined, addressCountry: biz.country || undefined } }
      : {}),
    ...(local && biz.lat && biz.lng ? { geo: { '@type': 'GeoCoordinates', latitude: Number(biz.lat), longitude: Number(biz.lng) } } : {}),
    ...(local && biz.hours ? { openingHours: biz.hours } : {}),
    ...(biz.price_range ? { priceRange: biz.price_range } : {}),
    ...(seo.areas.length ? { areaServed: seo.areas } : {}),
    ...(seo.keywords.length ? { keywords: seo.keywords.join(', ') } : {}),
    ...(sameAs.length ? { sameAs } : {}),
  }
  const site: Json = {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name,
    url: abs('/'),
    potentialAction: { '@type': 'SearchAction', target: `${abs('/search')}?q={search_term_string}`, 'query-input': 'required name=search_term_string' },
  }
  const out = [org, site]
  if (seo.faqs.length) {
    out.push({
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: seo.faqs.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
    })
  }
  return out
}

/** Structured data for one product. */
export function productJsonLd(data: StoreData, id: string, abs: (path: string) => string, currency: string): Json[] {
  if (!data.content.seo.structured) return []
  const pr = data.products.find((x) => x.id === id)
  if (!pr) return []
  const prices = pr.options.map((o) => o.price).filter((n) => n > 0)
  const url = abs(`/products/${encodeURIComponent(pr.id)}`)
  const availability = `https://schema.org/${pr.options.every((o) => o.soldOut) ? 'OutOfStock' : 'InStock'}`
  return [{
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: pr.name,
    url,
    ...(pr.image ? { image: [pr.image] } : {}),
    ...(pr.description ? { description: pr.description.slice(0, 5000) } : {}),
    ...(pr.category ? { category: pr.category } : {}),
    brand: { '@type': 'Brand', name: data.content.prefs.title || data.title },
    ...(prices.length
      ? {
          offers: prices.length > 1
            ? { '@type': 'AggregateOffer', priceCurrency: currency, lowPrice: money(Math.min(...prices)), highPrice: money(Math.max(...prices)), offerCount: prices.length, availability, url }
            : { '@type': 'Offer', priceCurrency: currency, price: money(prices[0]), availability, url },
        }
      : {}),
  }]
}

/**
 * Breadcrumbs (Home › … › this page) so Google shows the path instead of the
 * raw URL in results. `trail` is [name, path] pairs after Home; the last one is
 * the current page.
 */
export function breadcrumbJsonLd(data: StoreData, trail: [string, string][], abs: (path: string) => string): Json[] {
  if (!data.content.seo.structured || !trail.length) return []
  const items: [string, string][] = [['Home', '/'], ...trail.filter(([n]) => n && n.trim())]
  return [{
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map(([name, path], i) => ({ '@type': 'ListItem', position: i + 1, name: name.slice(0, 120), item: abs(path) })),
  }]
}

/** The breadcrumb trail for a product: its collection, then the product. */
export function productTrail(data: StoreData, id: string): [string, string][] {
  const pr = data.products.find((x) => x.id === id)
  if (!pr) return []
  const col = pr.handle ? data.collections.find((c) => c.handle === pr.handle) : undefined
  return [
    ...(col ? [[col.name, `/collections/${encodeURIComponent(col.handle)}`] as [string, string]] : [['All products', '/collections/all'] as [string, string]]),
    [pr.name, `/products/${encodeURIComponent(pr.id)}`],
  ]
}

/** JSON for a <script type="application/ld+json">: never closes the tag early. */
export function ldScript(items: Json[]): string {
  return JSON.stringify(items.length === 1 ? items[0] : items).replace(/</g, '\\u003c')
}

export interface SeoCheck { id: string; label: string; ok: boolean; warn?: boolean; tip: string; href?: string }

/** The health checklist shown on the SEO & GEO page. */
export function seoChecks(i: {
  title: string; description: string; shareImage: string; googleVerify: string; seo: SeoGeo; ownDomain: boolean
  products: number; withDesc: number; withImg: number; posts: number
}): SeoCheck[] {
  const { withDesc, withImg } = i
  const n = i.products || 1
  return [
    { id: 'domain', label: 'Store on its own domain', ok: i.ownDomain, tip: 'Search engines only index your store on your own domain, not on the OrchidBird link.', href: '/store/domains' },
    { id: 'index', label: 'Search engines allowed', ok: i.seo.index, tip: 'Turn on "Let search engines find the store".' },
    { id: 'title', label: 'Home page title (30–60 characters)', ok: i.title.length >= 30 && i.title.length <= 60, warn: i.title.length > 0, tip: `Now ${i.title.length} characters. Put your main keyword first.` },
    { id: 'desc', label: 'Meta description (70–160 characters)', ok: i.description.length >= 70 && i.description.length <= 160, warn: i.description.length > 0, tip: `Now ${i.description.length} characters. Say what you sell and why buy from you.` },
    { id: 'share', label: 'Social share image', ok: !!i.shareImage, tip: 'Shown when your link is shared on WhatsApp, Facebook or LinkedIn.' },
    { id: 'gsc', label: 'Google Search Console verified', ok: !!i.googleVerify, tip: 'Paste the HTML-tag code from Search Console, then submit your sitemap there.' },
    { id: 'bing', label: 'Bing Webmaster verified', ok: !!i.seo.bing_verify, warn: true, tip: 'Bing also feeds ChatGPT search and Copilot.' },
    { id: 'schema', label: 'Structured data on', ok: i.seo.structured, tip: 'Lets Google show prices, availability and FAQs in results.' },
    { id: 'pdesc', label: 'Product descriptions (50+ characters)', ok: withDesc / n >= 0.9, warn: withDesc / n >= 0.5, tip: `${withDesc} of ${i.products} products have a useful description.`, href: '/store/products' },
    { id: 'pimg', label: 'Product photos', ok: withImg / n >= 0.95, warn: withImg / n >= 0.6, tip: `${withImg} of ${i.products} products have a photo.`, href: '/store/products' },
    { id: 'blog', label: 'Blog posts for search traffic', ok: i.posts >= 3, warn: i.posts > 0, tip: `${i.posts} published. Aim for at least one useful article a month.`, href: '/store/blog' },
    { id: 'ai', label: 'AI assistants can read the store', ok: i.seo.ai_crawlers && i.seo.llms, warn: i.seo.ai_crawlers, tip: 'Allow AI crawlers and serve llms.txt so ChatGPT, Claude, Perplexity and Gemini can recommend you.' },
    { id: 'summary', label: 'AI summary written', ok: i.seo.ai_summary.length >= 120, warn: i.seo.ai_summary.length > 0, tip: 'Two to four sentences: who you are, what you sell, where, and what makes you different.' },
    { id: 'faq', label: 'FAQs (3 or more)', ok: i.seo.faqs.length >= 3, warn: i.seo.faqs.length > 0, tip: 'Answer the questions buyers ask. AI answers and Google both quote FAQs.' },
    { id: 'local', label: 'Business location and contact', ok: !!(i.seo.business.country && (i.seo.business.city || i.seo.business.type === 'Online store') && (i.seo.business.phone || i.seo.business.email)), tip: 'Country, city and a phone or email build trust with search engines and AI.' },
    { id: 'areas', label: 'Markets you serve', ok: i.seo.areas.length > 0, warn: true, tip: 'List the countries or cities you sell to, for geo-targeted results.' },
  ]
}

export function seoScore(checks: SeoCheck[]): number {
  if (!checks.length) return 0
  const pts = checks.reduce((s, c) => s + (c.ok ? 1 : c.warn ? 0.4 : 0), 0)
  return Math.round((pts / checks.length) * 100)
}
