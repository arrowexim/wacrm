import { describe, expect, it } from 'vitest'
import { basketMessage, cleanHandle, cleanSite, cleanUrl, DEFAULT_SITE, SECTION_IDS } from './config'

describe('cleanSite', () => {
  it('gives the defaults for nothing', () => {
    expect(cleanSite(null)).toEqual(DEFAULT_SITE)
    expect(cleanSite('x')).toEqual(DEFAULT_SITE)
  })

  it('drops unknown themes, accents and keys', () => {
    const s = cleanSite({ theme: 'evil', accent: 'neon', script: '<x>' }) as unknown as Record<string, unknown>
    expect(s.theme).toBe('lustre')
    expect(s.accent).toBe('violet')
    expect(s.script).toBeUndefined()
  })

  it('keeps section order, removes duplicates and appends missing ones', () => {
    const s = cleanSite({ sections: [{ id: 'faq', on: true }, { id: 'hero', on: false }, { id: 'faq', on: false }, { id: 'bogus' }] })
    expect(s.sections.map((x) => x.id)).toEqual(['faq', 'hero', ...SECTION_IDS.filter((id) => id !== 'faq' && id !== 'hero')])
    expect(s.sections[0].on).toBe(true)
    expect(s.sections[1].on).toBe(false)
    expect(s.sections).toHaveLength(SECTION_IDS.length)
  })

  it('caps text and keeps only answered FAQs', () => {
    const s = cleanSite({ headline: 'x'.repeat(500), faq: [{ q: 'Min order?', a: '3 bundles' }, { q: 'No answer', a: '  ' }] })
    expect(s.headline).toHaveLength(140)
    expect(s.faq).toEqual([{ q: 'Min order?', a: '3 bundles' }])
  })

  it('accepts only a plausible year', () => {
    expect(cleanSite({ sinceYear: '2011' }).sinceYear).toBe('2011')
    expect(cleanSite({ sinceYear: '11' }).sinceYear).toBe('')
  })
})

describe('cleanUrl / cleanHandle', () => {
  it('allows only http(s) links', () => {
    expect(cleanUrl('https://a.com/x.jpg')).toBe('https://a.com/x.jpg')
    expect(cleanUrl('javascript:alert(1)')).toBe('')
    expect(cleanUrl('not a url')).toBe('')
  })
  it('turns any Instagram form into a handle', () => {
    expect(cleanHandle('@arrowexim')).toBe('arrowexim')
    expect(cleanHandle('https://www.instagram.com/arrowexim/')).toBe('arrowexim')
    expect(cleanHandle('bad handle!')).toBe('')
  })
})

describe('basketMessage', () => {
  it('lists each line for WhatsApp', () => {
    expect(basketMessage([{ label: 'Wavy', length: 18, qty: 3 }, { label: 'Closure (4x4)', qty: 1 }])).toBe(
      "Hi, I'd like to order:\n3 x Wavy 18\"\n1 x Closure (4x4)\nPlease send me the total with shipping.",
    )
  })
})
