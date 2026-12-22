import { describe, expect, it } from 'vitest'
import { cleanSeo, defaultSeo, homeJsonLd, ldScript, llmsTxt, productJsonLd, robotsTxt, seoChecks, seoScore, sitemapXml, storeUrl } from './seo'
import { defaultContent } from './content'
import type { StoreData } from './data'

function store(): StoreData {
  const content = defaultContent()
  content.prefs.title = 'Velvet Store'
  content.seo = { ...defaultSeo(), ai_summary: 'We sell things.', faqs: [{ q: 'Ship?', a: 'Yes, worldwide.' }] }
  content.seo.business = { ...content.seo.business, city: 'Chennai', country: 'IN', type: 'Online and local', street: '1 Road', lat: '12.9', lng: '80.2' }
  return {
    title: 'Velvet', whatsapp: null, doc: { theme: { social: {} }, header: [], footer: [], templates: {} } as unknown as StoreData['doc'],
    priceRows: [], sampleKit: { label: '', price: 0 }, collections: [{ handle: 'all', name: 'All' }], gallery: [],
    products: [{ id: 'p1', name: 'Wig </script>', image: 'https://x/i.jpg', category: null, handle: null, description: 'Soft & long', options: [{ id: 'o', name: '10"', price: 40 }, { id: 'o2', name: '20"', price: 90 }] }],
    content,
  }
}
const abs = (p: string) => storeUrl('https://shop.example.com', '', p)

describe('SEO & GEO', () => {
  it('cleans bad input', () => {
    const s = cleanSeo({ bing_verify: '<x>', business: { country: 'india', lat: '200', email: 'bad' }, faqs: [{ q: 'a' }], keywords: ['a', 'a', 'b'] })
    expect(s.bing_verify).toBe('')
    expect(s.business.country).toBe('')
    expect(s.business.lat).toBe('')
    expect(s.business.email).toBe('')
    expect(s.faqs).toEqual([])
    expect(s.keywords).toEqual(['a', 'b'])
  })
  it('robots blocks the store link and AI bots when asked', () => {
    expect(robotsTxt(defaultSeo(), 'https://x/sitemap.xml', false)).toContain('Disallow: /')
    const open = robotsTxt(defaultSeo(), 'https://x/sitemap.xml', true)
    expect(open).toContain('Sitemap: https://x/sitemap.xml')
    // AI training crawlers are always kept out; AI search assistants only when the store says so.
    expect(open).toContain('User-agent: GPTBot\nDisallow: /')
    expect(open).not.toContain('OAI-SearchBot')
    expect(robotsTxt({ ...defaultSeo(), ai_crawlers: false }, 'https://x/s', true)).toContain('User-agent: OAI-SearchBot\nDisallow: /')
  })
  it('builds sitemap and llms.txt', () => {
    const d = store()
    const xml = sitemapXml(d, abs)
    expect(xml).toMatch(/<loc>https:\/\/shop\.example\.com\/products\/[a-z0-9-]+-p1<\/loc>/)
    expect(xml).toContain('Soft' === 'Soft' ? '<image:loc>https://x/i.jpg</image:loc>' : '')
    const txt = llmsTxt(d, abs)
    expect(txt).toContain('# Velvet Store')
    expect(txt).toContain('> We sell things.')
    expect(txt).toContain('(from 40)')
    expect(txt).toContain('### Ship?')
  })
  it('builds JSON-LD safely', () => {
    const d = store()
    const home = homeJsonLd(d, abs)
    expect(home[0]['@type']).toBe('Store')
    expect(home.some((x) => x['@type'] === 'FAQPage')).toBe(true)
    const prod = productJsonLd(d, 'p1', abs, 'USD')
    expect((prod[0].offers as Record<string, unknown>)['@type']).toBe('AggregateOffer')
    expect(ldScript(prod)).not.toContain('</script>')
    d.content.seo.structured = false
    expect(homeJsonLd(d, abs)).toEqual([])
  })
  it('scores the checklist', () => {
    const checks = seoChecks({ title: '', description: '', shareImage: '', googleVerify: '', seo: defaultSeo(), ownDomain: false, products: 0, withDesc: 0, withImg: 0, posts: 0 })
    expect(seoScore(checks)).toBeLessThan(50)
  })
})

import { breadcrumbJsonLd, productTrail } from './seo'
describe('breadcrumbs', () => {
  it('builds Home › collection › product', () => {
    const d = store()
    const trail = productTrail(d, 'p1')
    const ld = breadcrumbJsonLd(d, trail, abs)
    expect(ld[0]['@type']).toBe('BreadcrumbList')
    const items = ld[0].itemListElement as { position: number; name: string; item: string }[]
    expect(items[0]).toMatchObject({ position: 1, name: 'Home' })
    expect(items[items.length - 1].item).toMatch(/\/products\/[a-z0-9-]+-p1$/)
    expect(breadcrumbJsonLd({ ...d, content: { ...d.content, seo: { ...d.content.seo, structured: false } } }, trail, abs)).toEqual([])
  })
})
