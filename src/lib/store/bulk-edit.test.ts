import { describe, expect, it } from 'vitest'
import { adjustPrice, cleanBulkEdits } from './bulk-edit'

const id = '11111111-1111-4111-8111-111111111111'

describe('cleanBulkEdits', () => {
  it('keeps valid changes and drops bad ids', () => {
    const r = cleanBulkEdits({ products: [{ id, name: ' Wig ', category: '' }, { id: 'x', name: 'y' }], options: [{ id, price: '12.345', sku: ' A1 ', low_stock_at: 3.7 }] })
    expect(r.products).toEqual([{ id, name: 'Wig', category: null }])
    expect(r.options).toEqual([{ id, price: 12.35, sku: 'A1', low_stock_at: 3 }])
  })
  it('refuses bad prices and empty names', () => {
    expect(cleanBulkEdits({ options: [{ id, price: -1 }] }).error).toBeTruthy()
    expect(cleanBulkEdits({ products: [{ id, name: '  ' }] }).error).toBeTruthy()
  })
  it('clears a price with empty input', () => {
    expect(cleanBulkEdits({ options: [{ id, price: '' }] }).options[0].price).toBeNull()
  })
})

describe('adjustPrice', () => {
  it('sets, adds percent and amount', () => {
    expect(adjustPrice(100, 'set', 49.999)).toBe(50)
    expect(adjustPrice(100, 'percent', 10)).toBe(110)
    expect(adjustPrice(100, 'percent', -15)).toBe(85)
    expect(adjustPrice(10, 'amount', -20)).toBe(0)
    expect(adjustPrice(null, 'percent', 10)).toBeNull()
  })
})
