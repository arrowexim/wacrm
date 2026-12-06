import { describe, expect, it } from 'vitest'
import { costBatch, lengthFitsGrade, stockNeeds } from './costing'

describe('costBatch', () => {
  const lot = { weight_kg: 100, cost_inr: 1_500_000, processing_inr_per_piece: 50 } // ₹15,000/kg raw

  it('works out yield and wastage from 1 kg raw', () => {
    const b = costBatch(lot, 1, [
      { product: 'straight_1b', length: 18, qty: 4 },
      { product: 'straight_1b', length: 22, qty: 3 },
    ])
    expect(b.pieces).toBe(7)
    expect(b.output_kg).toBe(0.7)
    expect(b.wastage_kg).toBe(0.3)
    expect(b.yield_pct).toBe(70)
    expect(b.raw_cost_inr).toBe(15000)
    expect(b.total_cost_inr).toBe(15350)
  })

  it('shares raw cost by list value so longer pieces cost more', () => {
    const b = costBatch(lot, 1, [
      { product: 'straight_1b', length: 18, qty: 4 }, // $80
      { product: 'straight_1b', length: 22, qty: 3 }, // $90
    ])
    // value 320 + 270 = 590
    const [l18, l22] = b.lines
    expect(l18.unit_cost_inr).toBeCloseTo((15000 * 80) / 590 + 50, 1)
    expect(l22.unit_cost_inr).toBeCloseTo((15000 * 90) / 590 + 50, 1)
    const sum = b.lines.reduce((s, l) => s + l.unit_cost_inr * l.qty, 0)
    expect(sum).toBeCloseTo(b.total_cost_inr, 0)
  })
})

describe('lengthFitsGrade', () => {
  it('allows shorter pieces, never longer than the raw grade', () => {
    expect(lengthFitsGrade('10-18', 16)).toBe(true)
    expect(lengthFitsGrade('10-18', 22)).toBe(false)
    expect(lengthFitsGrade('18-28', 14)).toBe(true)
    expect(lengthFitsGrade('28-30', 30)).toBe(true)
  })
})

describe('stockNeeds', () => {
  it('expands the sample kit into three 16" pieces', () => {
    expect(stockNeeds({ items: [{ product: 'sample_kit', qty: 2 }], shipping: 'express' })).toEqual([
      { product: 'straight_1b', length: 16, qty: 2 },
      { product: 'wavy_1b', length: 16, qty: 2 },
      { product: 'curly_1b', length: 16, qty: 2 },
    ])
  })
})
