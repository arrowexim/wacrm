import { NextResponse } from 'next/server'
import { getCurrentAccount, requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { getInrPer, valueIn, workspaceMoney } from '@/lib/export/fx'
import { cleanEntry } from '@/lib/finance'
import { usesHairCatalog } from '@/lib/account/hair-catalog'

// Money in and out: expenses, supplier payments, receipts. Also returns
// what the finance screens need alongside (lots, export invoices, LUT).

export async function GET() {
  try {
    const { supabase, accountId } = await getCurrentAccount()
    const since = new Date(Date.now() - 400 * 86_400_000).toISOString().slice(0, 10)
    const [entries, lots, invoices, settings, m, hair] = await Promise.all([
      supabase.from('finance_entries').select('*').gte('entry_date', since).order('entry_date', { ascending: false }).limit(5000),
      supabase.from('raw_lots').select('id, code, supplier, cost_inr, purchased_on').order('purchased_on', { ascending: false }).limit(500),
      supabase
        .from('invoices')
        .select('id, number, kind, status, issued_on, currency, total, buyer_name, buyer_company, buyer_country')
        .eq('kind', 'commercial')
        .neq('status', 'void')
        .gte('issued_on', since)
        .order('issued_on', { ascending: false })
        .limit(1000),
      supabase.from('invoice_settings').select('lut_arn, lut_valid_until, tax_id, iec').eq('account_id', accountId).maybeSingle(),
      workspaceMoney(supabaseAdmin(), accountId),
      usesHairCatalog(supabase, accountId),
    ])
    if (entries.error) return NextResponse.json({ error: entries.error.message }, { status: 500 })
    return NextResponse.json({
      // Everything the screen adds up is in one currency: the workspace's own.
      currency: m.currency,
      workspace_currency: m.workspace,
      indian: m.workspace === 'INR' || hair,
      entries: (entries.data ?? []).map((e) => ({ ...e, value: valueIn(e, m.currency, m.inrPer) })),
      lots: (lots.data ?? []).map((l) => ({ ...l, cost: Math.round((Number(l.cost_inr) / m.inrPer) * 100) / 100 })),
      invoices: invoices.data ?? [],
      settings: settings.data ?? null,
    })
  } catch (err) {
    return toErrorResponse(err)
  }
}

export async function POST(request: Request) {
  let ctx
  try {
    ctx = await requireRole('agent')
  } catch (err) {
    return toErrorResponse(err)
  }
  const today = new Date().toISOString().slice(0, 10)
  const db = supabaseAdmin()
  const [{ workspace }, hair, body] = await Promise.all([workspaceMoney(db, ctx.accountId), usesHairCatalog(db, ctx.accountId), request.json().catch(() => null)])
  const e = cleanEntry(body, today, { currency: workspace, indian: workspace === 'INR' || hair })
  if (typeof e === 'string') return NextResponse.json({ error: e }, { status: 400 })
  // No rate typed: today's rate (for USD, the one the profit report uses).
  const rate = e.inr_rate ?? (await getInrPer(db, e.currency))
  if (!rate) return NextResponse.json({ error: `Could not get today's rate for ${e.currency}. Check the currency code, or try again in a few minutes.` }, { status: 502 })
  // Linked rows must belong to this account.
  if (e.invoice_id) {
    const { data } = await db.from('invoices').select('id').eq('id', e.invoice_id).eq('account_id', ctx.accountId).maybeSingle()
    if (!data) return NextResponse.json({ error: 'Invoice not found.' }, { status: 404 })
  }
  if (e.lot_id) {
    const { data } = await db.from('raw_lots').select('id').eq('id', e.lot_id).eq('account_id', ctx.accountId).maybeSingle()
    if (!data) return NextResponse.json({ error: 'Raw lot not found.' }, { status: 404 })
  }
  const { data, error } = await db
    .from('finance_entries')
    .insert({
      ...e,
      // The column keeps 4 decimals and must stay above 0.
      inr_rate: Math.max(0.0001, rate),
      amount_inr: Math.round(e.amount * rate * 100) / 100,
      account_id: ctx.accountId,
      created_by: ctx.userId,
    })
    .select('id')
    .single()
  if (error || !data) return NextResponse.json({ error: error?.message ?? 'Could not save.' }, { status: 500 })
  return NextResponse.json(data, { status: 201 })
}
