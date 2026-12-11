import { describe, expect, it } from 'vitest'
import { cleanContent, liveContent, publicContent, slugify } from './content'

describe('store content', () => {
  it('gives default menus and safe preferences for nothing', () => {
    const c = cleanContent(null)
    expect(c.menus.main.map((m) => m.link)).toContain('/collections/all')
    expect(c.prefs.password_on).toBe(false)
    expect(c.embeds.whatsapp.on).toBe(true)
  })
  it('makes unique handles and keeps built-in addresses free', () => {
    const c = cleanContent({ pages: [{ title: 'Shipping & Returns' }, { title: 'Shipping & returns' }, { title: 'About' }, { title: '' }] })
    expect(c.pages.map((p) => p.handle)).toEqual(['shipping-returns', 'shipping-returns-2', 'about-page'])
  })
  it('drops bad menu links, tracking ids and share images', () => {
    const c = cleanContent({
      menus: { main: [{ label: 'Ok', link: '/pages/faq' }, { label: 'Bad', link: 'javascript:alert(1)' }], footer: [] },
      prefs: { ga4: 'g-abc123', meta_pixel: '12<script>', google_verify: 'x"y', share_image: 'http://x.com/a.png', password_on: true },
    })
    expect(c.menus.main).toEqual([{ label: 'Ok', link: '/pages/faq' }])
    expect(c.menus.footer).toEqual([])
    expect(c.prefs.ga4).toBe('G-ABC123')
    expect(c.prefs.meta_pixel).toBe('')
    expect(c.prefs.google_verify).toBe('')
    expect(c.prefs.share_image).toBe('')
    expect(c.prefs.password_on).toBe(false) // no password set yet
  })
  it('never sends the password hash to the browser', () => {
    const c = cleanContent({ prefs: { password_on: true } }, 'abc')
    expect(c.prefs.password_on).toBe(true)
    const p = publicContent(c)
    expect(p.prefs.password_hash).toBe('')
    expect(p.prefs.password_set).toBe(true)
  })
  it('shows visitors only visible pages and published posts', () => {
    const c = cleanContent({
      pages: [{ title: 'A', visible: false }, { title: 'B' }],
      posts: [{ title: 'Draft' }, { title: 'Live', published: true, published_at: '2026-01-01T00:00:00Z' }, { title: 'Later', published: true, published_at: '2099-01-01T00:00:00Z' }],
    })
    const l = liveContent(c)
    expect(l.pages.map((p) => p.title)).toEqual(['B'])
    expect(l.posts.map((p) => p.title)).toEqual(['Live'])
  })
  it('slugifies accents and symbols', () => {
    expect(slugify('Crème Brûlée & Co!')).toBe('creme-brulee-co')
  })
})
