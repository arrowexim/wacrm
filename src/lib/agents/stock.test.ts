import { describe, expect, it } from 'vitest'
import { stockDecision, suggestQty } from './stock'

describe('stock agent', () => {
  it('alerts once when a selling item runs low, and resets after restock', () => {
    // 30 sold in 30 days = 1 a day; 10 left = 10 days < 14.
    expect(stockDecision({ qty: 10, low_stock_at: 0, low_stock_alerted_on: null }, 30)).toBe('alert')
    expect(stockDecision({ qty: 10, low_stock_at: 0, low_stock_alerted_on: '2026-12-01' }, 30)).toBe('none')
    // Below the owner's own level even with plenty of days.
    expect(stockDecision({ qty: 20, low_stock_at: 25, low_stock_alerted_on: null }, 3)).toBe('alert')
    // Restocked.
    expect(stockDecision({ qty: 100, low_stock_at: 25, low_stock_alerted_on: '2026-12-01' }, 30)).toBe('reset')
    // Not selling: never alert.
    expect(stockDecision({ qty: 0, low_stock_at: 5, low_stock_alerted_on: null }, 0)).toBe('none')
    expect(suggestQty(10, 30)).toBe(50)
    expect(suggestQty(100, 30)).toBe(0)
  })
})
