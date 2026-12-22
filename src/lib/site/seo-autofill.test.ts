import { describe, expect, it } from 'vitest'
import { countryCode, parseDraft, splitAddress } from './seo-autofill'
import { applyFill } from '@/components/site/seo-autofill-button'
import { defaultContent } from './content'

describe('SEO autofill', () => {
  it('reads the AI answer and drops what is not allowed', () => {
    const d = parseDraft('Here: {"title":"Raw Indian Hair Extensions – Arrow Exim","description":"x","keywords":["raw indian hair"],"ai_summary":"Arrow Exim sells raw hair.","faqs":[{"q":"Raw?","a":"Yes."},{"q":"","a":"no"}],"founded":"since 2011","price_range":"$$","areas":["Worldwide"]}')
    expect(d?.title).toBe('Raw Indian Hair Extensions – Arrow Exim')
    expect(d?.faqs).toHaveLength(1)
    expect(d?.founded).toBe('')
    expect(d?.price_range).toBe('$$')
    expect(parseDraft('no json')).toBeNull()
  })
  it('splits an address and finds the country code', () => {
    expect(splitAddress('#356/10, Boopathy Nagar, Keelkattalai, Chennai, Tamil Nadu 600117')).toMatchObject({ city: 'Chennai', region: 'Tamil Nadu', postcode: '600117' })
    expect(countryCode('India')).toBe('IN')
    expect(countryCode('us')).toBe('US')
  })
  it('fills only empty fields and never overwrites the owner', () => {
    const c = defaultContent()
    c.prefs.title = 'Mine'
    const { content, filled } = applyFill(c, {
      draft: { title: 'AI title', description: 'AI desc', keywords: ['k'], ai_summary: 'S', faqs: [{ q: 'Q1', a: 'A1' }], founded: '', price_range: '$$', areas: [] },
      business: { legal_name: 'ARROW EXIM', phone: '+91', email: '', street: '', city: 'Chennai', region: '', postcode: '', country: 'IN', hours: '' },
      share_image: 'https://x/hero.jpg',
    })
    expect(content.prefs.title).toBe('Mine')
    expect(content.prefs.description).toBe('AI desc')
    expect(content.seo.business.city).toBe('Chennai')
    expect(content.seo.faqs).toHaveLength(1)
    expect(filled).toBeGreaterThan(5)
  })
})
