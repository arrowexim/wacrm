import { describe, expect, it } from 'vitest'
import { valueIn } from '@/lib/export/fx'
import { byCategory, cashFlowByMonth, cleanEntry, fyEnd, invoiceReceipts, lutStatus, supplierOwed, toCsv } from './index'

describe('finance', () => {
  const today = '2026-12-06'

  it('checks entries and currencies', () => {
    expect(cleanEntry({ kind: 'x', amount: 1 }, today)).toMatch(/kind/)
    expect(cleanEntry({ kind: 'expense', amount: 0 }, today)).toMatch(/amount/)
    expect(cleanEntry({ kind: 'expense', amount: 10, currency: 'EUR' }, today)).toMatch(/rupees/)
    expect(cleanEntry({ kind: 'expense', amount: '1500', category: 'Rent' }, today)).toMatchObject({
      kind: 'expense', amount: 1500, currency: 'INR', inr_rate: 1, entry_date: today, brc_status: null,
    })
    const usd = cleanEntry({ kind: 'receipt', amount: 245.03, currency: 'usd', invoice_id: '11111111-1111-1111-1111-111111111111' }, today)
    expect(usd).toMatchObject({ currency: 'USD', inr_rate: null, brc_status: 'pending', invoice_id: '11111111-1111-1111-1111-111111111111' })
    expect(cleanEntry({ kind: 'receipt', amount: 1, currency: 'USD', brc_number: 'FIRC1' }, today)).toMatchObject({ brc_status: 'received' })
    expect(cleanEntry({ kind: 'expense', amount: 1, lot_id: '11111111-1111-1111-1111-111111111111' }, today)).toMatchObject({ lot_id: null })
  })

  it('adds up cash flow by month and spending by category', () => {
    const rows = [
      { kind: 'receipt' as const, entry_date: '2026-12-02', value: 20000, category: null },
      { kind: 'expense' as const, entry_date: '2026-12-03', value: 5000, category: 'Rent' },
      { kind: 'supplier_payment' as const, entry_date: '2026-11-10', value: 8000, category: null },
      { kind: 'expense' as const, entry_date: '2026-11-11', value: 700, category: null },
    ]
    expect(cashFlowByMonth(rows)).toEqual([
      { month: '2026-12', in: 20000, out: 5000, net: 15000 },
      { month: '2026-11', in: 0, out: 8700, net: -8700 },
    ])
    expect(byCategory(rows)).toEqual([{ category: 'Rent', amount: 5000 }, { category: 'Other', amount: 700 }])
  })

  it('works out what is owed per lot and received per invoice', () => {
    expect(supplierOwed([{ id: 'L1', code: 'LOT-1', supplier: 'S', cost: 100000 }], [{ lot_id: 'L1', value: 40000 }, { lot_id: null, value: 5 }])[0]).toMatchObject({ paid: 40000, owed: 60000 })
    const m = invoiceReceipts(
      [{ id: 'I1', currency: 'USD', total: 245.03 }],
      [
        { invoice_id: 'I1', amount: 200, currency: 'USD', brc_status: 'pending' },
        { invoice_id: 'I1', amount: 45.03, currency: 'USD', brc_status: 'received' },
      ],
    )
    expect(m.get('I1')).toEqual({ received: 245.03, due: 0, brcPending: 1 })
  })

  it('takes the workspace currency for other countries', () => {
    const ws = { currency: 'EUR', indian: false }
    expect(cleanEntry({ kind: 'receipt', amount: 10 }, today, ws)).toMatchObject({ currency: 'EUR', inr_rate: null, brc_status: null })
    expect(cleanEntry({ kind: 'expense', amount: 10, currency: 'GBP', inr_rate: 5 }, today, ws)).toMatchObject({ currency: 'GBP', inr_rate: null })
  })
  it('shows an entry in the workspace currency', () => {
    expect(valueIn({ amount: 12.5, currency: 'EUR', amount_inr: 1234 }, 'EUR', 95)).toBe(12.5)
    expect(valueIn({ amount: 1, currency: 'USD', amount_inr: 85 }, 'EUR', 100)).toBe(0.85)
    expect(valueIn({ amount: 100, currency: 'USD', amount_inr: 8300 }, 'INR', 1)).toBe(8300)
  })
  it('knows the financial year and LUT state', () => {
    expect(fyEnd('2026-12-06')).toBe('2027-03-31')
    expect(fyEnd('2027-02-01')).toBe('2027-03-31')
    expect(lutStatus(null, null, today)).toBe('missing')
    expect(lutStatus('AD33', '2026-11-30', today)).toBe('expired')
    expect(lutStatus('AD33', '2026-12-20', today)).toBe('ending')
    expect(lutStatus('AD33', null, today)).toBe('ok')
  })

  it('writes safe CSV', () => {
    expect(toCsv([['a', 'b,c'], ['=HYPERLINK("x")', -5], ['say "hi"', null]])).toBe('a,"b,c"\n"\'=HYPERLINK(""x"")",-5\n"say ""hi""",')
  })
})
