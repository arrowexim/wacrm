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
    const [{ data: accounts }, { data: box }] = await Promise.all([
      db.from('store_customers').select('id, email, name, phone, accepts_marketing, disabled, created_at, last_login_at').eq('account_id', accountId).order('created_at', { ascending: false }).limit(500),
      db.from('mail_accounts').select('address').eq('account_id', accountId).limit(1).maybeSingle(),
    ])
    return NextResponse.json({ shipping: s.shipping, tax: s.tax, customers: s.customers, ready: s.ready, accounts: accounts ?? [], mailbox: box?.address ?? null })
  } catch (err) {
    return toErrorResponse(err)
  }
}

/** { shipping? } | { tax? } | { customers? } | { disable: customerId, value: boolean } */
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
