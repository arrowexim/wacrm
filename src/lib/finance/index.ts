// ============================================================
// Finance: expenses, supplier payments, money received, cash flow and
// a monthly GST & LUT summary. Pure helpers; the API saves.
// ============================================================

export type FinanceKind = 'expense' | 'supplier_payment' | 'receipt' | 'other_income'
export const FINANCE_KINDS: FinanceKind[] = ['expense', 'supplier_payment', 'receipt', 'other_income']
export const isFinanceKind = (v: unknown): v is FinanceKind => typeof v === 'string' && (FINANCE_KINDS as string[]).includes(v)
export const MONEY_IN: FinanceKind[] = ['receipt', 'other_income']

export const EXPENSE_CATEGORIES = [
  'Raw material', 'Wages', 'Rent', 'Electricity', 'Courier & shipping', 'Packing', 'Lace & caps', 'Marketing',
  'Software', 'Bank & payment fees', 'Travel', 'Taxes & fees', 'Other',
]

const r2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100

export interface EntryInput {
  kind: FinanceKind
  entry_date: string
  category: string | null
  party: string | null
  description: string | null
  amount: number
  currency: string
  inr_rate: number | null
  invoice_id: string | null
  lot_id: string | null
  reference: string | null
  brc_number: string | null
  brc_status: 'pending' | 'received' | null
}

/** Check a typed entry. inr_rate is null when the server should look it up. */
/**
 * `currency` is the workspace's own. Rupee workspaces type the rupee rate for
 * other currencies; everyone else gets today's rate from the server. e-BRC /
 * FIRC numbers are an Indian export rule, so only `indian` books wait for them.
 */
export function cleanEntry(raw: unknown, today: string, ws: { currency: string; indian: boolean } = { currency: 'INR', indian: true }): EntryInput | string {
  const o = (raw ?? {}) as Record<string, unknown>
  if (!isFinanceKind(o.kind)) return 'Choose what kind of entry this is.'
  const amount = Number(o.amount)
  if (!Number.isFinite(amount) || amount <= 0 || amount > 1e12) return 'Enter an amount more than 0.'
  const currency = typeof o.currency === 'string' && o.currency.trim() ? o.currency.trim().toUpperCase() : ws.currency
  if (!/^[A-Z]{3}$/.test(currency)) return 'Currency is a 3-letter code, e.g. USD or EUR.'
  let rate: number | null = null
  if (currency === 'INR') rate = 1
  else if (ws.currency === 'INR' && o.inr_rate !== undefined && o.inr_rate !== null && o.inr_rate !== '') {
    rate = Number(o.inr_rate)
    if (!Number.isFinite(rate) || rate <= 0 || rate > 100000) return 'Check the rupee rate.'
  } else if (ws.currency === 'INR' && currency !== 'USD') return `Enter how many rupees 1 ${currency} was.`
  const date = typeof o.entry_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(o.entry_date) ? o.entry_date : today
  const str = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null)
  const id = (v: unknown) => (typeof v === 'string' && /^[0-9a-f-]{36}$/i.test(v) ? v : null)
  return {
    kind: o.kind,
    entry_date: date,
    category: str(o.category, 60),
    party: str(o.party, 200),
    description: str(o.description, 1000),
    amount: r2(amount),
    currency,
    inr_rate: rate,
    invoice_id: o.kind === 'receipt' ? id(o.invoice_id) : null,
    lot_id: o.kind === 'supplier_payment' ? id(o.lot_id) : null,
    reference: str(o.reference, 120),
    brc_number: o.kind === 'receipt' ? str(o.brc_number, 120) : null,
    brc_status: ws.indian && o.kind === 'receipt' && currency !== 'INR' ? (str(o.brc_number, 120) ? 'received' : 'pending') : null,
  }
}

export interface EntryRow {
  kind: FinanceKind
  entry_date: string
  /** Worth in the currency the screen shows. */
  value: number
  category: string | null
}

export interface MonthFlow {
  month: string // YYYY-MM
  in: number
  out: number
  net: number
}

/** Money in vs out by month, newest first. */
export function cashFlowByMonth(entries: EntryRow[]): MonthFlow[] {
  const m = new Map<string, { in: number; out: number }>()
  for (const e of entries) {
    const k = e.entry_date.slice(0, 7)
    const v = m.get(k) ?? { in: 0, out: 0 }
    if (MONEY_IN.includes(e.kind)) v.in += Number(e.value) || 0
    else v.out += Number(e.value) || 0
    m.set(k, v)
  }
  return [...m.entries()]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([month, v]) => ({ month, in: r2(v.in), out: r2(v.out), net: r2(v.in - v.out) }))
}

/** Spending per category for the given entries (expenses only). */
export function byCategory(entries: EntryRow[]): { category: string; amount: number }[] {
  const m = new Map<string, number>()
  for (const e of entries) if (e.kind === 'expense') m.set(e.category || 'Other', (m.get(e.category || 'Other') ?? 0) + (Number(e.value) || 0))
  return [...m.entries()].map(([category, amount]) => ({ category, amount: r2(amount) })).sort((a, b) => b.amount - a.amount)
}

/** What is still owed on each raw lot after supplier payments. */
export function supplierOwed(
  lots: { id: string; code: string; supplier: string | null; cost: number }[],
  payments: { lot_id: string | null; value: number }[],
): { id: string; code: string; supplier: string | null; cost: number; paid: number; owed: number }[] {
  const paid = new Map<string, number>()
  for (const p of payments) if (p.lot_id) paid.set(p.lot_id, (paid.get(p.lot_id) ?? 0) + (Number(p.value) || 0))
  return lots.map((l) => {
    const p = r2(paid.get(l.id) ?? 0)
    return { id: l.id, code: l.code, supplier: l.supplier, cost: r2(l.cost), paid: p, owed: r2(Math.max(0, Number(l.cost) - p)) }
  })
}

/** How much of each invoice has been received, in the invoice's currency. */
export function invoiceReceipts(
  invoices: { id: string; currency: string; total: number }[],
  receipts: { invoice_id: string | null; amount: number; currency: string; brc_status: string | null }[],
): Map<string, { received: number; due: number; brcPending: number }> {
  const out = new Map<string, { received: number; due: number; brcPending: number }>()
  for (const inv of invoices) {
    const mine = receipts.filter((r) => r.invoice_id === inv.id && r.currency === inv.currency)
    const received = r2(mine.reduce((s, r) => s + Number(r.amount), 0))
    out.set(inv.id, {
      received,
      due: r2(Math.max(0, Number(inv.total) - received)),
      brcPending: mine.filter((r) => r.brc_status === 'pending').length,
    })
  }
  return out
}

/** Indian financial year end (31 March) for a date. */
export function fyEnd(dateIso: string): string {
  const y = Number(dateIso.slice(0, 4))
  const m = Number(dateIso.slice(5, 7))
  return `${m >= 4 ? y + 1 : y}-03-31`
}

/** LUT state: missing, expired, ending within 30 days, or fine. */
export function lutStatus(arn: string | null, validUntil: string | null, today: string): 'missing' | 'expired' | 'ending' | 'ok' {
  if (!arn) return 'missing'
  const end = validUntil || fyEnd(today)
  if (end < today) return 'expired'
  const days = (Date.parse(end) - Date.parse(today)) / 86_400_000
  return days <= 30 ? 'ending' : 'ok'
}

/** CSV with a header row; values quoted when needed. */
export function toCsv(rows: (string | number | null)[][]): string {
  const cell = (v: string | number | null) => {
    const s = v === null || v === undefined ? '' : String(v)
    // Keep spreadsheet apps from running a cell as a formula.
    const safe = /^[=+\-@\t\r]/.test(s) && !/^-?\d/.test(s) ? `'${s}` : s
    return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
  }
  return rows.map((r) => r.map(cell).join(',')).join('\n')
}
