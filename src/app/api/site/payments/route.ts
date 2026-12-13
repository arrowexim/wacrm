import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { encrypt } from '@/lib/whatsapp/encryption'
import { paypalAccessToken } from '@/lib/store/paypal'

// Website checkout settings: the merchant's own PayPal REST app.
// The secret is stored encrypted and never sent back; GET shows a hint.

const hint = (s: string | null) => (s ? `${s.slice(0, 6)}…${s.slice(-4)}` : null)

export async function GET() {
  try {
    const { accountId } = await requireRole('admin')
    const { data, error } = await supabaseAdmin()
      .from('store_payments')
      .select('checkout_enabled, paypal_client_id, paypal_secret_enc, paypal_env, updated_at')
      .eq('account_id', accountId)
      .maybeSingle()
    if (error) return NextResponse.json({ error: 'Run migration 105 first.', missing: true }, { status: 409 })
    return NextResponse.json({
      enabled: !!data?.checkout_enabled,
      env: data?.paypal_env ?? 'live',
      client_id_hint: hint(data?.paypal_client_id ?? null),
      has_secret: !!data?.paypal_secret_enc,
      updated_at: data?.updated_at ?? null,
    })
  } catch (err) {
    return toErrorResponse(err)
  }
}

export async function PUT(request: Request) {
  let ctx
  try {
    ctx = await requireRole('admin')
  } catch (err) {
    return toErrorResponse(err)
  }
  const b = (await request.json().catch(() => null)) as Record<string, unknown> | null
  const db = supabaseAdmin()
  const { data: cur } = await db.from('store_payments').select('paypal_client_id, paypal_secret_enc, paypal_env').eq('account_id', ctx.accountId).maybeSingle()
  const env = b?.env === 'sandbox' ? 'sandbox' : b?.env === 'live' ? 'live' : (cur?.paypal_env ?? 'live')
  const clientId = typeof b?.client_id === 'string' && b.client_id.trim() ? b.client_id.trim().slice(0, 200) : (cur?.paypal_client_id ?? null)
  const newSecret = typeof b?.secret === 'string' && b.secret.trim() ? b.secret.trim().slice(0, 300) : null
  const enabled = Boolean(b?.enabled)

  // New keys are checked with PayPal before they are saved.
  if (newSecret || (typeof b?.client_id === 'string' && b.client_id.trim()) || b?.env) {
    if (!clientId || !(newSecret || cur?.paypal_secret_enc)) return NextResponse.json({ error: 'Paste both the PayPal client ID and secret.' }, { status: 400 })
    if (newSecret) {
      try {
        await paypalAccessToken({ clientId, secret: newSecret, env })
      } catch (e) {
        return NextResponse.json({ error: e instanceof Error ? e.message : 'PayPal did not accept these keys.' }, { status: 400 })
      }
    }
  }
  if (enabled && !(clientId && (newSecret || cur?.paypal_secret_enc))) {
    return NextResponse.json({ error: 'Connect PayPal before you turn on checkout.' }, { status: 400 })
  }
  const { error } = await db.from('store_payments').upsert({
    account_id: ctx.accountId,
    checkout_enabled: enabled,
    paypal_client_id: clientId,
    paypal_secret_enc: newSecret ? encrypt(newSecret) : (cur?.paypal_secret_enc ?? null),
    paypal_env: env,
    updated_by: ctx.userId,
    updated_at: new Date().toISOString(),
  })
  if (error) return NextResponse.json({ error: /store_payments/.test(error.message) ? 'Run migration 105 first.' : 'Could not save.' }, { status: 500 })
  return NextResponse.json({ ok: true })
}

/** Disconnect PayPal: forget the keys and close checkout. */
export async function DELETE() {
  try {
    const { accountId } = await requireRole('admin')
    await supabaseAdmin().from('store_payments').update({ checkout_enabled: false, paypal_client_id: null, paypal_secret_enc: null, updated_at: new Date().toISOString() }).eq('account_id', accountId)
    return NextResponse.json({ ok: true })
  } catch (err) {
    return toErrorResponse(err)
  }
}

export const dynamic = 'force-dynamic'
