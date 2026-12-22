import { describe, expect, it } from 'vitest'
import { activeCount, applyFilters, buildFacets, priceBands, EMPTY_FILTERS, filtersToSearch, parseFilters, productFacets } from './facets'
import type { StoreProduct } from './data'

const prod = (id: string, name: string, options: [string, number, boolean?][]): StoreProduct => ({
  id, name, image: null, category: null, handle: null, description: '',
  options: options.map(([n, price, soldOut], i) => ({ id: `${id}${i}`, name: n, price, soldOut })),
})

const hair = [
  prod('a', 'Raw Indian Body Wave Bundles 1B', [['14 Inch', 50], ['18 Inch', 85], ['22 Inch', 93]]),
  prod('b', 'Kinky Straight Bundles', [['12"', 46], ['20"', 88]]),
  prod('c', '613 Blonde Straight Clip-in', [['16 inch', 72, true]]),
]

describe('productFacets', () => {
  it('reads lengths, textures and colours from names and options', () => {
    const f = productFacets(hair[0])
    expect(f.length).toEqual(['14"', '18"', '22"'])
    expect(f.texture).toEqual(['Body Wave'])
    expect(f.colour).toEqual(['Natural black (1B)'])
  })
  it('does not read kinky straight as straight too', () => {
    expect(productFacets(hair[1]).texture).toEqual(['Kinky Straight'])
  })
  it('reads clothing sizes and pack sizes', () => {
    const f = productFacets(prod('d', 'Tee', [['S / Red', 10], ['XL / Blue', 10], ['250 ml', 5]]))
    expect(f.size).toEqual(['S', 'XL', '250 ml'])
    expect(f.colour).toEqual(['Red', 'Blue'])
  })
})

describe('buildFacets', () => {
  it('shows only facets with two or more values, lengths in order', () => {
    const facets = buildFacets(hair)
    expect(facets.map((f) => f.key)).toEqual(['length', 'texture', 'colour'])
    expect(facets[0].values.map((v) => v.value)).toEqual(['12"', '14"', '16"', '18"', '20"', '22"'])
  })
})

describe('applyFilters', () => {
  it('filters by facet, stock and price, and sorts', () => {
    expect(applyFilters(hair, { ...EMPTY_FILTERS, picked: { length: ['18"', '20"'] } }).map((p) => p.id)).toEqual(['a', 'b'])
    expect(applyFilters(hair, { ...EMPTY_FILTERS, inStock: true }).map((p) => p.id)).toEqual(['a', 'b'])
    expect(applyFilters(hair, { ...EMPTY_FILTERS, max: 48 }).map((p) => p.id)).toEqual(['b'])
    expect(applyFilters(hair, { ...EMPTY_FILTERS, sort: 'price-desc' }).map((p) => p.id)).toEqual(['c', 'a', 'b'])
  })
})

describe('query string', () => {
  it('round-trips and keeps other parameters', () => {
    const f = { ...EMPTY_FILTERS, picked: { length: ['18"'] }, inStock: true, min: 10, sort: 'name' as const }
    const qs = filtersToSearch('?lang=fr', f)
    expect(qs).toContain('lang=fr')
    const back = parseFilters(qs)
    expect(back.picked.length).toEqual(['18"'])
    expect(back.inStock).toBe(true)
    expect(back.min).toBe(10)
    expect(back.sort).toBe('name')
    expect(activeCount(back)).toBe(3)
  })
  it('ignores bad values', () => {
    const f = parseFilters('?min=-3&sort=evil')
    expect(f.min).toBeNull()
    expect(f.sort).toBe('featured')
  })
})

describe('priceBands', () => {
  it('makes round, non-overlapping bands', () => {
    const b = priceBands([37, 40, 45, 65, 80, 83, 90, 100, 115, 120, 130])
    expect(b[0][0]).toBeNull()
    expect(b[b.length - 1][1]).toBeNull()
    for (let i = 1; i < b.length; i++) expect(b[i][0]).toBe(b[i - 1][1])
  })
  it('needs a spread of prices', () => {
    expect(priceBands([10])).toEqual([])
    expect(priceBands([10, 10])).toEqual([])
  })
})
