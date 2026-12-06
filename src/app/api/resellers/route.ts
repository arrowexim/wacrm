import { NextResponse } from 'next/server'
import { getCurrentAccount, requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { isResellerKind } from '@/lib/resellers'

// Resellers, price tiers and standing orders.

export async function GET() {
  try {
    const { supabase } = await getCurrentAccount()
    const [resellers, tiers, standing] = await Promise.all([
      supabase.from('resellers').select('*').order('name').limit(2000),
      supabase.from('price_tiers').select('*').order('discount_pct'),
      supabase.from('standing_orders').select('*').order('next_due_on').limit(2000),
    ])
    if (resellers.error) return NextResponse.json({ error: resellers.error.message }, { status: 500 })
    return NextResponse.json({ resellers: resellers.data ?? [], tiers: tiers.data ?? [], standing: standing.data ?? [] })
  } catch (err) {
    return toErrorResponse(err)
  }
}

const str = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null)
const date = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null)
const int = (v: unknown, min: number, max: number) => {
  if (v === '' || v === null || v === undefined) return null
  const n = Number(v)
  return Number.isInteger(n) && n >= min && n <= max ? n : NaN
}
const num = (v: unknown) => {
  if (v === '' || v === null || v === undefined) return 0
  const n = Number(v)
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : NaN
}
const uuid = (v: unknown) => (typeof v === 'string' && /^[0-9a-f-]{36}$/i.test(v) ? v : null)
const cur = (v: unknown) => (typeof v === 'string' && /^[A-Za-z]{3}$/.test(v.trim()) ? v.trim().toUpperCase() : 'USD')

export async function POST(request: Request) {
  let ctx
  try {
    ctx = await requireRole('agent')
  } catch (err) {
    return toErrorResponse(err)
  }
  const b = (await request.json().catch(() => null)) as Record<string, unknown> | null
  const db = supabaseAdmin()
  const bad = (error: string) => NextResponse.json({ error }, { status: 400 })

  if (b?.type === 'tier') {
    const name = str(b.name, 60)
    const pct = num(b.discount_pct)
    const min = num(b.min_order_value)
    if (!name) return bad('Name the tier, e.g. Gold.')
    if (!Number.isFinite(pct) || pct > 90) return bad('Discount is 0 to 90%.')
    if (!Number.isFinite(min)) return bad('Check the minimum order.')
    const { data, error } = await db
      .from('price_tiers')
      .upsert({ account_id: ctx.accountId, name, discount_pct: pct, min_order_value: min, currency: cur(b.currency), notes: str(b.notes, 500), updated_at: new Date().toISOString() }, { onConflict: 'account_id,name' })
      .select('id')
      .single()
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json(data, { status: 201 })
  }

  if (b?.type === 'standing') {
    const resellerId = uuid(b.reseller_id)
    const desc = str(b.description, 1000)
    const every = int(b.every_days, 1, 730)
    const next = date(b.next_due_on)
    if (!resellerId) return bad('Choose the reseller.')
    if (!desc) return bad('Describe what they order.')
    if (!every || Number.isNaN(every)) return bad('How often, in days (1 to 730)?')
    if (!next) return bad('Choose the next due date.')
    const { data: r } = await db.from('resellers').select('id').eq('id', resellerId).eq('account_id', ctx.accountId).maybeSingle()
    if (!r) return NextResponse.json({ error: 'Reseller not found.' }, { status: 404 })
    const value = num(b.approx_value)
    const { data, error } = await db
      .from('standing_orders')
      .insert({
        account_id: ctx.accountId,
        reseller_id: resellerId,
        description: desc,
        every_days: every,
        next_due_on: next,
        approx_value: Number.isFinite(value) && value > 0 ? value : null,
        currency: cur(b.currency),
        created_by: ctx.userId,
      })
      .select('id')
      .single()
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json(data, { status: 201 })
  }

  // A reseller.
  const name = str(b?.name, 200)
  if (!name) return bad('Enter the reseller’s name.')
  const days = int(b?.reorder_days, 1, 730)
  if (Number.isNaN(days)) return bad('Reorder gap is 1 to 730 days.')
  const tierId = uuid(b?.tier_id)
  if (tierId) {
    const { data: t } = await db.from('price_tiers').select('id').eq('id', tierId).eq('account_id', ctx.accountId).maybeSingle()
    if (!t) return NextResponse.json({ error: 'Tier not found.' }, { status: 404 })
  }
  const contactId = uuid(b?.contact_id)
  if (contactId) {
    const { data: c } = await db.from('contacts').select('id').eq('id', contactId).eq('account_id', ctx.accountId).maybeSingle()
    if (!c) return NextResponse.json({ error: 'Contact not found.' }, { status: 404 })
  }
  const { data, error } = await db
    .from('resellers')
    .insert({
      account_id: ctx.accountId,
      contact_id: contactId,
      name,
      company: str(b?.company, 200),
      kind: isResellerKind(b?.kind) ? b?.kind : 'shop',
      country: str(b?.country, 80),
      phone: str(b?.phone, 40),
      email: str(b?.email, 200),
      tier_id: tierId,
      reorder_days: days,
      last_order_on: date(b?.last_order_on),
      notes: str(b?.notes, 2000),
      created_by: ctx.userId,
    })
    .select('id')
    .single()
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json(data, { status: 201 })
}
