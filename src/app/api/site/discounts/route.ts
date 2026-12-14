import { NextResponse } from 'next/server'
import { getCurrentAccount, requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { cleanCode } from '@/lib/store/discounts'

// Discount codes for website checkout.
//   GET                     list
//   POST { code, kind, value, min_subtotal?, usage_limit?, starts_at?, ends_at? }   create
//   PATCH { id, active? , ...same fields }                                          edit
//   DELETE ?id=

const COLS = 'id, code, kind, value, min_subtotal, usage_limit, used_count, starts_at, ends_at, active, created_at'

function fields(b: Record<string, unknown>, creating: boolean): Record<string, unknown> | string {
  const out: Record<string, unknown> = {}
  if (creating || 'code' in b) {
    const code = cleanCode(b.code)
    if (!/^[A-Z0-9_-]{3,30}$/.test(code)) return 'Codes are 3–30 letters, numbers, - or _.'
    out.code = code
  }
  if (creating || 'kind' in b) {
    if (b.kind !== 'percent' && b.kind !== 'amount') return 'Pick percentage or fixed amount.'
    out.kind = b.kind
  }
  if (creating || 'value' in b) {
    const v = Number(b.value)
    if (!(v > 0) || v > 1e6) return 'Enter the discount.'
    if ((out.kind ?? b.kind) === 'percent' && v > 90) return 'A percentage discount can be at most 90%.'
    out.value = Math.round(v * 100) / 100
  }
  if ('min_subtotal' in b) {
    const v = Number(b.min_subtotal || 0)
    if (!(v >= 0)) return 'Minimum order must be 0 or more.'
    out.min_subtotal = v
  }
  if ('usage_limit' in b) {
    const v = b.usage_limit === null || b.usage_limit === '' ? null : Number(b.usage_limit)
    if (v !== null && !(Number.isInteger(v) && v > 0)) return 'Usage limit must be a whole number.'
    out.usage_limit = v
  }
  for (const k of ['starts_at', 'ends_at'] as const) {
    if (k in b) {
      const v = b[k] ? new Date(String(b[k])) : null
      if (v && Number.isNaN(v.getTime())) return 'Check the dates.'
      out[k] = v ? v.toISOString() : null
    }
  }
  if (typeof b.active === 'boolean') out.active = b.active
  return out
}

export async function GET() {
  try {
    const { supabase, accountId } = await getCurrentAccount()
    const { data, error } = await supabase.from('store_discounts').select(COLS).eq('account_id', accountId).order('created_at', { ascending: false })
    if (error) return NextResponse.json({ discounts: [], missing: true })
    return NextResponse.json({ discounts: data ?? [] })
  } catch (err) {
    return toErrorResponse(err)
  }
}

async function write(request: Request, creating: boolean) {
  let ctx
  try {
    ctx = await requireRole('admin')
  } catch (err) {
    return toErrorResponse(err)
  }
  const b = (await request.json().catch(() => null)) as Record<string, unknown> | null
  if (!b) return NextResponse.json({ error: 'Bad request' }, { status: 400 })
  const f = fields(b, creating)
  if (typeof f === 'string') return NextResponse.json({ error: f }, { status: 400 })
  const db = supabaseAdmin()
  const q = creating
    ? db.from('store_discounts').insert({ ...f, account_id: ctx.accountId }).select(COLS).single()
    : db.from('store_discounts').update({ ...f, updated_at: new Date().toISOString() }).eq('id', String(b.id ?? '')).eq('account_id', ctx.accountId).select(COLS).maybeSingle()
  const { data, error } = await q
  if (error) {
    if (/duplicate|unique/i.test(error.message)) return NextResponse.json({ error: 'You already have a code with that name.' }, { status: 409 })
    return NextResponse.json({ error: /store_discounts/.test(error.message) ? 'Run migration 108 first.' : 'Could not save.' }, { status: 500 })
  }
  return NextResponse.json({ discount: data })
}

export const POST = (r: Request) => write(r, true)
export const PATCH = (r: Request) => write(r, false)

export async function DELETE(request: Request) {
  try {
    const { accountId } = await requireRole('admin')
    const id = new URL(request.url).searchParams.get('id') ?? ''
    await supabaseAdmin().from('store_discounts').delete().eq('id', id).eq('account_id', accountId)
    return NextResponse.json({ ok: true })
  } catch (err) {
    return toErrorResponse(err)
  }
}
