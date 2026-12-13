import { describe, expect, it } from 'vitest'
import { cleanQuery, searchProducts } from './search'
import type { StoreProduct } from './data'

const p = (id: string, name: string, category: string, description = ''): StoreProduct => ({ id, name, category, description, image: null, handle: null, options: [{ id: `${id}v`, name: '16 inch', price: 65 }] })
const list = [p('1', 'Raw curly bundle', 'Bundles'), p('2', 'Lace frontal 13x4', 'Frontals', 'Swiss lace, straight'), p('3', 'Straight bundle', 'Bundles')]

describe('searchProducts', () => {
  it('needs every word and puts name matches first', () => {
    expect(searchProducts(list, 'straight').map((x) => x.id)).toEqual(['3', '2'])
    expect(searchProducts(list, 'curly bundle').map((x) => x.id)).toEqual(['1'])
    expect(searchProducts(list, 'wig')).toEqual([])
  })
  it('ignores case and accents and empty queries', () => {
    expect(searchProducts(list, 'FRONTAL').map((x) => x.id)).toEqual(['2'])
    expect(searchProducts(list, '   ')).toEqual([])
    expect(cleanQuery('  a   b ')).toBe('a b')
  })
})
