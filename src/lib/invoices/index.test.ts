import { describe, expect, it } from 'vitest'
import { quoteOrder } from '@/lib/sales/pricing'
import { amountInWords, cleanLines, cleanSettings, fromQuote, fromStoreOrder, invoiceTotals, numberToWords, sellerSnapshot } from './index'

describe('invoices', () => {
  it('matches a bot quote to the cent', () => {
    const q = quoteOrder({ items: [{ product: 'wavy_1b', length: 18, qty: 2 }], shipping: 'express' })
    const { lines, totals } = fromQuote(q, '6703')
    expect(lines[0]).toMatchObject({ qty: 2, unit: 'pcs', hs_code: '6703', amount: q.lines[0].lineTotal })
    expect(totals.total).toBe(q.total)
    expect(totals.fee).toBe(q.fee)
    expect(totals.shipping).toBe(q.shipping)
  })

  it('keeps a store order total, putting the gap under shipping', () => {
    const r = fromStoreOrder({ currency: 'USD', total: 230, items: [{ name: 'Wig', option: '12"', sku: 'W', qty: 2, price: 100 }] })
    expect(r.lines[0]).toMatchObject({ description: 'Wig, 12"', amount: 200 })
    expect(r.totals).toMatchObject({ subtotal: 200, shipping: 30, total: 230 })
    const d = fromStoreOrder({ currency: 'USD', total: 180, items: [{ name: 'Wig', option: null, sku: null, qty: 2, price: 100 }] })
    expect(d.totals).toMatchObject({ discount: 20, total: 180 })
  })

  it('adds extras and ignores negatives', () => {
    expect(invoiceTotals([{ amount: 10.005 }, { amount: 5 }], { discount: 1, shipping: 2, fee: 0.5, tax: -3 })).toEqual({
      subtotal: 15.01, discount: 1, shipping: 2, fee: 0.5, tax: 0, total: 16.51,
    })
  })

  it('checks typed lines', () => {
    expect(cleanLines([])).toBe('Add at least one line.')
    expect(cleanLines([{ description: 'x', qty: 0, unit_price: 1 }])).toMatch(/quantity/)
    expect(cleanLines([{ description: ' Bundle ', qty: '3', unit_price: '12.5', hs_code: ' 6703 ' }])).toEqual([
      { description: 'Bundle', hs_code: '6703', qty: 3, unit: 'pcs', unit_price: 12.5, amount: 37.5 },
    ])
  })

  it('writes amounts in words', () => {
    expect(numberToWords(0)).toBe('zero')
    expect(numberToWords(1_234_567)).toBe('one million two hundred thirty-four thousand five hundred sixty-seven')
    expect(amountInWords(245.03, 'USD')).toBe('Two hundred forty-five US dollars and three cents only')
    expect(amountInWords(1000, 'inr')).toBe('One thousand rupees only')
  })

  it('cleans settings and the seller block', () => {
    expect(cleanSettings({ seller_name: ' ARROW EXIM ', default_currency: 'usd', iec: '', invoice_prefix: '' })).toEqual({
      seller_name: 'ARROW EXIM', default_currency: 'USD', iec: null,
    })
    expect(cleanSettings({ default_currency: 'dollars' })).toMatch(/too long|3-letter/)
    expect(cleanSettings({ seller_name: 5 })).toMatch(/text/)
    expect(sellerSnapshot({ seller_name: 'A', tax_id: ' ' }).tax_id).toBeNull()
  })
})
