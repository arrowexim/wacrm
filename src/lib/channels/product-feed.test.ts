import { describe, expect, it } from 'vitest'
import { buildFeed, feedReader, feedXml, type FeedProduct, type FeedVariant } from './product-feed'
import { wixPlainText } from './wix'

const P = (o: Partial<FeedProduct> = {}): FeedProduct => ({
  id: 'p1',
  name: 'Raw Wavy Bundle',
  description: 'Single donor',
  image_url: 'https://static.wixstatic.com/a.jpg',
  page_url: 'https://www.arrowexim.com/product-page/raw-wavy',
  price: null,
  price_currency: 'USD',
  category: null,
  feed_hidden: false,
  active: true,
  ...o,
})
const V = (o: Partial<FeedVariant> = {}): FeedVariant => ({ id: 'v1', product_id: 'p1', name: '16"', sku: 'W16', price: 65, qty: 0, ...o })

describe('buildFeed', () => {
  it('makes one item per option, grouped, made-to-order shows in stock', () => {
    const r = buildFeed([P()], [V(), V({ id: 'v2', name: '18"', sku: 'W18', price: 85, qty: 3 })], { brand: 'ARROW EXIM' })
    expect(r.items).toHaveLength(2)
    expect(r.items[0]).toMatchObject({ id: 'W16', groupId: 'p1', title: 'Raw Wavy Bundle - 16"', price: '65.00 USD', availability: 'in_stock', option: '16"' })
    expect(r.products).toBe(1)
  })
  it('shows out of stock only when the store counts stock and it is 0', () => {
    const r = buildFeed([P()], [V()], { brand: 'B', tracked: new Map([['v1', true]]) })
    expect(r.items[0].availability).toBe('out_of_stock')
  })
  it('a single default option is not grouped', () => {
    const r = buildFeed([P({ price: 199 })], [V({ name: 'Default', sku: null, price: null })], { brand: 'B' })
    expect(r.items[0]).toMatchObject({ id: 'v1', groupId: null, title: 'Raw Wavy Bundle', price: '199.00 USD', option: null })
  })
  it('skips and counts what Google and Meta would reject', () => {
    const r = buildFeed(
      [P({ id: 'a', page_url: null }), P({ id: 'b', image_url: null }), P({ id: 'c', feed_hidden: true }), P({ id: 'd' })],
      [V({ product_id: 'a' }), V({ product_id: 'b' }), V({ product_id: 'c' }), V({ product_id: 'd', price: null })],
      { brand: 'B' },
    )
    expect(r.items).toHaveLength(0)
    expect(r.skipped).toEqual({ no_page: 1, no_photo: 1, no_price: 1, hidden: 1 })
  })
  it('keeps ids unique when SKUs repeat', () => {
    const r = buildFeed([P()], [V(), V({ id: 'v2', name: '18"', sku: 'W16' })], { brand: 'B' })
    expect(new Set(r.items.map((i) => i.id)).size).toBe(2)
  })
})

describe('feedXml', () => {
  it('escapes text and uses the Google product format', () => {
    const r = buildFeed([P({ name: 'Curly & <Wavy>' })], [V()], { brand: 'A&B' })
    const x = feedXml(r.items, { title: 'A&B', link: 'https://crm.example.com' })
    expect(x).toContain('xmlns:g="http://base.google.com/ns/1.0"')
    expect(x).toContain('<g:title>Curly &amp; &lt;Wavy&gt; - 16&quot;</g:title>')
    expect(x).toContain('<g:brand>A&amp;B</g:brand>')
    expect(x).toContain('<g:identifier_exists>no</g:identifier_exists>')
  })
})

describe('helpers', () => {
  it('names the reader', () => {
    expect(feedReader('Mozilla/5.0 (compatible; Google-Merchant-Center)')).toBe('google')
    expect(feedReader('facebookexternalhit/1.1')).toBe('meta')
    expect(feedReader('curl/8')).toBeNull()
  })
  it('turns Wix HTML into plain text', () => {
    expect(wixPlainText('<p>Raw &amp; <b>single</b> donor</p><p>Ships&nbsp;fast</p>')).toBe('Raw & single donor\n\nShips fast')
    expect(wixPlainText('')).toBeNull()
  })
})
