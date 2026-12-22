import { NextResponse } from 'next/server'
import { getCurrentAccount, toErrorResponse } from '@/lib/auth/account'
import { toCsv } from '@/lib/finance'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { valueIn, workspaceMoney } from '@/lib/export/fx'

// One month for the accountant, as CSV: export invoices (with what was
// received and the e-BRC / FIRC numbers) and every money entry.
export async function GET(request: Request) {
  try {
    const { supabase, accountId } = await getCurrentAccount()
    const month = new URL(request.url).searchParams.get('month') ?? ''
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return NextResponse.json({ error: 'month must look like 2026-12' }, { status: 400 })
    const from = `${month}-01`
    const [y, m] = month.split('-').map(Number)
    const to = new Date(Date.UTC(m === 12 ? y + 1 : y, m === 12 ? 0 : m, 1)).toISOString().slice(0, 10)
    const [{ data: invoices }, { data: entries }, books] = await Promise.all([
      supabase
        .from('invoices')
        .select('id, number, kind, status, issued_on, currency, total, buyer_name, buyer_company, buyer_country')
        .gte('issued_on', from)
        .lt('issued_on', to)
        .order('issued_on'),
      supabase.from('finance_entries').select('*').gte('entry_date', from).lt('entry_date', to).order('entry_date'),
      workspaceMoney(supabaseAdmin(), accountId),
    ])
    // Rupee books keep the rate each entry was saved with; others get one column in their own currency.
    const inr = books.currency === 'INR'
    const rows: (string | number | null)[][] = [
      ['Section', 'Date', 'Number / kind', 'Party', 'Country', 'Category', 'Currency', 'Amount', ...(inr ? ['Rate to INR', 'Amount INR'] : [`Amount ${books.currency}`]), 'Reference', 'e-BRC / FIRC', 'Status'],
    ]
    for (const i of invoices ?? []) {
      rows.push(['Invoice', i.issued_on, `${i.number} (${i.kind})`, i.buyer_company || i.buyer_name, i.buyer_country, null, i.currency, Number(i.total), ...(inr ? [null, null] : [null]), null, null, i.status])
    }
    for (const e of entries ?? []) {
      rows.push([
        'Money',
        e.entry_date,
        e.kind,
        e.party,
        null,
        e.category,
        e.currency,
        Number(e.amount),
        ...(inr ? [Number(e.inr_rate), Number(e.amount_inr)] : [valueIn(e, books.currency, books.inrPer)]),
        e.reference,
        e.brc_number,
        e.brc_status,
      ])
    }
    return new NextResponse(toCsv(rows), {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="sellora-${month}.csv"`,
      },
    })
  } catch (err) {
    return toErrorResponse(err)
  }
}
