import { describe, expect, it } from 'vitest'
import { catalogUnits, scoreProduct } from './catalog'
import { quoteOrder } from './pricing'
import { parseReplyActions } from './reply-actions'

const chat = (t: string) => new Set(t.toLowerCase().split(/\s+/).map((w) => (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w)))

describe('scoreProduct', () => {
  it('needs a product-type word to match', () => {
    expect(scoreProduct('Raw Wavy Hair Extensions', chat('wavy 22 inch'))).toBe(0)
    expect(scoreProduct('Body Wave Swiss Lace Hair Closures', chat('do you have a wavy closure'))).toBeGreaterThan(0)
  })
  it('ranks the closer product higher', () => {
    const c = chat('2x6 curly closure')
    expect(scoreProduct('Curly Lace Closure Human Hair', c)).toBeGreaterThan(scoreProduct('Lace Closure Wig Human Hair', c))
  })
})

describe('catalogUnits', () => {
  it('weighs wigs, deals and closures', () => {
    expect(catalogUnits('Lace Closure Wig Human Hair', '20 Inch / Straight')).toBe(3)
    expect(catalogUnits('Raw Wavy Hair Bundles with Swiss Lace Closure', '16+18+20 CL-18 / 4x4')).toBe(4)
    expect(catalogUnits('Body Wave Swiss Lace Hair Closures', '18 inch / 4x4')).toBe(1)
  })
})

describe('catalog items in a quote', () => {
  it('prices a catalog line from the filled-in catalog data', () => {
    const q = quoteOrder({
      items: [{ product: 'catalog', variant_id: 'x', qty: 2, catalog: { label: 'Closure 18"', unitPrice: 83, units: 1 } }, { product: 'wavy_1b', length: 18, qty: 3 }],
      shipping: 'standard',
    })
    expect(q.lines[0]).toMatchObject({ description: 'Closure 18"', unitPrice: 83, qty: 2 })
    expect(q.subtotal).toBe(83 * 2 + 85 * 3)
  })
  it('refuses a catalog line that was never priced by the server', () => {
    expect(() => quoteOrder({ items: [{ product: 'catalog', variant_id: 'x', qty: 1 }], shipping: 'standard' })).toThrow()
  })
  it('drops any price the model writes into the order tag', () => {
    const r = parseReplyActions('[[ORDER {"items":[{"product":"catalog","variant_id":"abc","qty":1,"catalog":{"label":"x","unitPrice":1,"units":1}}],"shipping":"express"}]]')
    expect(r.order?.items[0]).toEqual({ product: 'catalog', qty: 1, variant_id: 'abc' })
  })
})
