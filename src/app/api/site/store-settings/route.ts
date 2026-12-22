// Store settings: Shipping and delivery, Taxes and duties, Customer accounts.
import { NextResponse } from 'next/server'
import { getCurrentAccount, requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from '@/lib/rate-limit'
import { loadStoreSettings } from '@/lib/store/orders'
import { cleanCustomers, cleanShipping, cleanTax } from '@/lib/store/settings'

export async function GET() {
  try {
    const { accountId } = await getCurrentAccount()
    const db = supabaseAdmin()
    const s = await loadStoreSettings(db, accountId)
    const [{ data: accounts }, { data: box }, trade] = await Promise.all([
      db.from('store_customers').select('id, email, name, phone, accepts_marketing, disabled, created_at, last_login_at').eq('account_id', accountId).order('created_at', { ascending: false }).limit(500),
      db.from('mail_accounts').select('address').eq('account_id', accountId).limit(1).maybeSingle(),
      db.from('store_wholesale').select('id, customer_id, company, business_type, country, website, whatsapp, volume, note, status, discount_pct, created_at, decided_at').eq('account_id', accountId).order('created_at', { ascending: false }).limit(500),
    ])
    return NextResponse.json({
      shipping: s.shipping, tax: s.tax, customers: s.customers, ready: s.ready, accounts: accounts ?? [], mailbox: box?.address ?? null,
      // null: migration 129 not run yet.
      wholesale: trade.error ? null : trade.data ?? [],
    })
  } catch (err) {
    return toErrorResponse(err)
  }
}

/** { shipping? } | { tax? } | { customers? } | { disable: customerId, value: boolean } | { trade: id, status, discount } */
export async function PATCH(request: Request) {
  try {
    const ctx = await requireRole('admin')
    const rl = checkRateLimit(`store-settings:${ctx.userId}`, RATE_LIMITS.adminAction)
    if (!rl.success) return rateLimitResponse(rl)
    const b = (await request.json().catch(() => ({}))) as Record<string, unknown>
    const db = supabaseAdmin()
    if (typeof b.disable === 'string') {
      const { error } = await db.from('store_customers').update({ disabled: b.value === true }).eq('id', b.disable).eq('account_id', ctx.accountId)
      if (error) return NextResponse.json({ error: error.message }, { status: 500 })
      return NextResponse.json({ ok: true })
    }
    if (typeof b.trade === 'string') {
      const status = b.status === 'approved' || b.status === 'declined' || b.status === 'pending' ? b.status : null
      const pct = Number(b.discount)
      if (!status) return NextResponse.json({ error: 'Choose approve or decline.' }, { status: 400 })
      if (status === 'approved' && !(Number.isFinite(pct) && pct >= 0 && pct <= 90)) return NextResponse.json({ error: 'Wholesale discount must be 0–90%.' }, { status: 400 })
      const { error } = await db
        .from('store_wholesale')
        .update({ status, ...(status === 'approved' ? { discount_pct: Math.round(pct * 100) / 100 } : {}), decided_at: status === 'pending' ? null : new Date().toISOString() })
        .eq('id', b.trade)
        .eq('account_id', ctx.accountId)
      if (error) return NextResponse.json({ error: error.message }, { status: 500 })
      return NextResponse.json({ ok: true })
    }
    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() }
    if (b.shipping !== undefined) {
      const s = cleanShipping(b.shipping)
      if (!s.zones.length && !s.pickup.enabled) return NextResponse.json({ error: 'Add at least one shipping zone with a rate, or turn on local pickup.' }, { status: 400 })
      patch.shipping_settings = s
    }
    if (b.tax !== undefined) patch.tax_settings = cleanTax(b.tax)
    if (b.customers !== undefined) patch.customer_settings = cleanCustomers(b.customers)
    const { data: cur } = await db.from('store_payments').select('account_id').eq('account_id', ctx.accountId).maybeSingle()
    const { error } = cur
      ? await db.from('store_payments').update(patch).eq('account_id', ctx.accountId)
      : await db.from('store_payments').insert({ account_id: ctx.accountId, ...patch })
    if (error) return NextResponse.json({ error: /column/.test(error.message) ? 'Run migration 114 first.' : error.message }, { status: 500 })
    return NextResponse.json({ ok: true })
  } catch (err) {
    return toErrorResponse(err)
  }
}
