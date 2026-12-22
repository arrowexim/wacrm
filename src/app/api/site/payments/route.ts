import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { encrypt } from '@/lib/whatsapp/encryption'
import { paypalAccessToken } from '@/lib/store/paypal'
import { checkRazorpayKeys, checkStripeKey } from '@/lib/store/providers'
import { checkGateway, GATEWAYS, GATEWAY_IDS, isGateway, isTestKey } from '@/lib/store/gateways'
import { isRegional } from '@/lib/store/regions'
import { decrypt } from '@/lib/whatsapp/encryption'

// Website checkout settings: which ways to pay are on, and each provider's
// own keys. Secrets are checked with the provider, stored encrypted and
// never sent back; GET shows a short hint instead.
//
//   PUT { method: 'paypal', client_id?, secret?, env?, on? }
//   PUT { method: 'stripe', secret?, on? }
//   PUT { method: 'razorpay', key_id?, secret?, on? }
//   PUT { method: 'cod', on, note? }
//   PUT { method: 'manual', on, title?, details? }
//   PUT { method: 'cashfree'|'mollie'|'flutterwave'|'paystack', key_id?, secret?, currency?, on? }
//   PUT { enabled }                       checkout on or off
//   DELETE ?method=paypal|stripe|razorpay forget that provider's keys

const hint = (s: string | null | undefined) => (s ? `${s.slice(0, 8)}…${s.slice(-4)}` : null)
const COLS =
  'checkout_enabled, paypal_client_id, paypal_secret_enc, paypal_env, paypal_on, stripe_on, stripe_secret_enc, razorpay_on, razorpay_key_id, razorpay_secret_enc, cod_on, cod_note, manual_on, manual_title, manual_details, updated_at'
type Row = Record<string, unknown>

async function load(accountId: string): Promise<{ row: Row | null; error: string | null; legacy: boolean; has120?: boolean }> {
  const db = supabaseAdmin()
  const g = await db.from('store_payments').select(`${COLS}, gateways`).eq('account_id', accountId).maybeSingle()
  if (!g.error) return { row: (g.data as Row | null) ?? null, error: null, legacy: false, has120: true }
  const r = await db.from('store_payments').select(COLS).eq('account_id', accountId).maybeSingle()
  if (!r.error) return { row: (r.data as Row | null) ?? null, error: null, legacy: false }
  // Before migration 118: PayPal only.
  const old = await db.from('store_payments').select('checkout_enabled, paypal_client_id, paypal_secret_enc, paypal_env, updated_at').eq('account_id', accountId).maybeSingle()
  if (old.error) return { row: null, error: 'Run migration 105 first.', legacy: true }
  return { row: (old.data as Row | null) ?? null, error: null, legacy: true }
}

function ready(r: Row | null) {
  return {
    paypal: Boolean(r?.paypal_client_id && r?.paypal_secret_enc) && r?.paypal_on !== false,
    stripe: Boolean(r?.stripe_secret_enc) && r?.stripe_on === true,
    razorpay: Boolean(r?.razorpay_key_id && r?.razorpay_secret_enc) && r?.razorpay_on === true,
    cod: r?.cod_on === true,
    manual: r?.manual_on === true && Boolean(r?.manual_details),
    ...Object.fromEntries(GATEWAY_IDS.map((id) => [id, Boolean(gws(r)[id]?.secret_enc) && gws(r)[id]?.on === true])),
  }
}

type Gw = { on?: boolean; key_id?: string | null; secret_enc?: string | null; currency?: string; extra?: string | null; env?: 'live' | 'test' | null }
const gws = (r: Row | null) => ((r?.gateways && typeof r.gateways === 'object' ? r.gateways : {}) as Record<string, Gw>)
const testFlag = (id: (typeof GATEWAY_IDS)[number], g: Gw) => {
  if (!g.secret_enc) return null
  try {
    return isTestKey(id, decrypt(g.secret_enc), { extra: g.extra, env: g.env })
  } catch {
    return null
  }
}
const secretTest = (enc: unknown, re: RegExp) => {
  if (typeof enc !== 'string' || !enc) return null
  try {
    return re.test(decrypt(enc))
  } catch {
    return null
  }
}

export async function GET() {
  try {
    const { accountId } = await requireRole('admin')
    const { row: d, error, legacy, has120 } = await load(accountId)
    if (error) return NextResponse.json({ error, missing: true }, { status: 409 })
    const on = ready(d)
    return NextResponse.json({
      enabled: !!d?.checkout_enabled,
      needs118: legacy,
      anyReady: Object.values(on).some(Boolean),
      // Older screens read these four.
      env: (d?.paypal_env as string) ?? 'live',
      client_id_hint: hint(d?.paypal_client_id as string),
      has_secret: !!d?.paypal_secret_enc,
      updated_at: d?.updated_at ?? null,
      paypal: { connected: Boolean(d?.paypal_client_id && d?.paypal_secret_enc), on: d?.paypal_on !== false, hint: hint(d?.paypal_client_id as string), env: (d?.paypal_env as string) ?? 'live', test: d?.paypal_env === 'sandbox' },
      needs120: !legacy && !has120,
      regions: ((gws(d) as Record<string, unknown>)._regions ?? {}) as Record<string, string>,
      stripe: { connected: !!d?.stripe_secret_enc, on: d?.stripe_on === true, test: secretTest(d?.stripe_secret_enc, /^[sr]k_test_/) },
      razorpay: { connected: Boolean(d?.razorpay_key_id && d?.razorpay_secret_enc), on: d?.razorpay_on === true, hint: hint(d?.razorpay_key_id as string), test: typeof d?.razorpay_key_id === 'string' ? d.razorpay_key_id.startsWith('rzp_test_') : null },
      gateways: Object.fromEntries(
        GATEWAY_IDS.map((id) => {
          const g = gws(d)[id] ?? {}
          return [id, { connected: !!g.secret_enc, on: g.on === true, hint: hint(g.key_id ?? null), currency: g.currency && GATEWAYS[id].currencies.includes(g.currency) ? g.currency : GATEWAYS[id].defaultCurrency, test: testFlag(id, g), env: g.env ?? 'live', extra: g.extra ?? '' }]
        }),
      ),
      cod: { on: d?.cod_on === true, note: (d?.cod_note as string) ?? '' },
      manual: { on: d?.manual_on === true, title: (d?.manual_title as string) ?? '', details: (d?.manual_details as string) ?? '' },
    })
  } catch (err) {
    return toErrorResponse(err)
  }
}

const text = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\u0000/g, '').trim().slice(0, max) : '')

export async function PUT(request: Request) {
  let ctx
  try {
    ctx = await requireRole('admin')
  } catch (err) {
    return toErrorResponse(err)
  }
  const b = (await request.json().catch(() => null)) as Record<string, unknown> | null
  const { row: cur, error: loadError, legacy, has120 } = await load(ctx.accountId)
  if (loadError) return NextResponse.json({ error: loadError }, { status: 409 })
  const method = typeof b?.method === 'string' ? b.method : null
  if (legacy && method && method !== 'paypal') return NextResponse.json({ error: 'Run migration 118 in Supabase to add more ways to pay.' }, { status: 409 })
  const patch: Row = {}
  const bad = (m: string) => NextResponse.json({ error: m }, { status: 400 })

  try {
    if (method === 'paypal' || (!method && (b?.client_id || b?.secret || b?.env))) {
      const env: 'live' | 'sandbox' = b?.env === 'sandbox' ? 'sandbox' : b?.env === 'live' ? 'live' : cur?.paypal_env === 'sandbox' ? 'sandbox' : 'live'
      const clientId = text(b?.client_id, 200) || ((cur?.paypal_client_id as string) ?? '')
      const secret = text(b?.secret, 300)
      if (text(b?.client_id, 200) || secret || b?.env) {
        if (!clientId || !(secret || cur?.paypal_secret_enc)) return bad('Paste both the PayPal client ID and secret.')
        if (secret) await paypalAccessToken({ clientId, secret, env })
        patch.paypal_client_id = clientId
        patch.paypal_env = env
        if (secret) patch.paypal_secret_enc = encrypt(secret)
      }
      if (typeof b?.on === 'boolean' && !legacy) patch.paypal_on = b.on
    } else if (method === 'stripe') {
      const secret = text(b?.secret, 300)
      if (secret) {
        await checkStripeKey(secret)
        patch.stripe_secret_enc = encrypt(secret)
        patch.stripe_on = true
      }
      if (typeof b?.on === 'boolean') {
        if (b.on && !secret && !cur?.stripe_secret_enc) return bad('Paste your Stripe secret key first.')
        patch.stripe_on = b.on
      }
    } else if (method === 'razorpay') {
      const keyId = text(b?.key_id, 100) || ((cur?.razorpay_key_id as string) ?? '')
      const secret = text(b?.secret, 300)
      if (text(b?.key_id, 100) || secret) {
        if (!keyId || !secret) return bad('Paste both the Razorpay Key ID and Key Secret.')
        await checkRazorpayKeys({ keyId, secret })
        patch.razorpay_key_id = keyId
        patch.razorpay_secret_enc = encrypt(secret)
        patch.razorpay_on = true
      }
      if (typeof b?.on === 'boolean') {
        if (b.on && !(keyId && (secret || cur?.razorpay_secret_enc))) return bad('Paste your Razorpay keys first.')
        patch.razorpay_on = b.on
      }
    } else if (method === 'cod') {
      if (typeof b?.on === 'boolean') patch.cod_on = b.on
      if (typeof b?.note === 'string') patch.cod_note = text(b.note, 500) || null
    } else if (method === 'manual') {
      const details = typeof b?.details === 'string' ? text(b.details, 1000) : ((cur?.manual_details as string) ?? '')
      if (typeof b?.title === 'string') patch.manual_title = text(b.title, 80) || null
      if (typeof b?.details === 'string') patch.manual_details = details || null
      if (typeof b?.on === 'boolean') {
        if (b.on && !details) return bad('Write your bank or UPI details first, so buyers know where to pay.')
        patch.manual_on = b.on
      }
    } else if (isGateway(method)) {
      if (!has120) return bad('Run migration 120 in Supabase to add this way to pay.')
      const info = GATEWAYS[method]
      const all = { ...gws(cur) }
      const g: Gw = { ...(all[method] ?? {}) }
      const keyId = text(b?.key_id, 100) || g.key_id || null
      const secret = text(b?.secret, info.secretIsKeyFile ? 8000 : 500)
      const extra = info.extraLabel ? (typeof b?.extra === 'string' ? text(b.extra, 80) : (g.extra ?? '')) : ''
      const env: 'live' | 'test' = info.envChoice ? (b?.env === 'test' ? 'test' : b?.env === 'live' ? 'live' : (g.env ?? 'live')) : 'live'
      if (text(b?.key_id, 100) || secret) {
        if (info.extraRequired && !extra) return bad(`Paste your ${info.name} ${info.extraLabel}.`)
        if (!secret || (info.keyIdLabel && !keyId)) return bad(`Paste your ${info.name} ${info.keyIdLabel ? `${info.keyIdLabel} and ` : ''}${info.secretLabel.toLowerCase()}.`)
        await checkGateway(method, { keyId, secret, extra: extra || null, env })
        g.key_id = info.keyIdLabel ? keyId : null
        g.extra = extra || null
        g.env = info.envChoice ? env : null
        g.secret_enc = encrypt(secret)
        g.on = true
      }
      if (typeof b?.currency === 'string') {
        if (!info.currencies.includes(b.currency)) return bad(`${info.name} here takes ${info.currencies.join(', ')}.`)
        g.currency = b.currency
      }
      if (typeof b?.on === 'boolean') {
        if (b.on && !g.secret_enc) return bad(`Paste your ${info.name} keys first.`)
        g.on = b.on
      }
      all[method] = g
      patch.gateways = all
    } else if (method) {
      return bad('Unknown payment method.')
    }
  } catch (e) {
    return bad(e instanceof Error ? e.message : 'The provider did not accept these keys.')
  }

  // Show a regional way to pay in its region only, or in every country.
  if (method && (b?.countries === 'region' || b?.countries === 'all') && isRegional(method)) {
    if (!has120) return bad('Run migration 120 in Supabase to choose countries.')
    const all = { ...((patch.gateways as Record<string, unknown>) ?? gws(cur)) } as Record<string, unknown>
    all._regions = { ...((all._regions as Record<string, string>) ?? {}), [method]: b.countries }
    patch.gateways = all
  }

  // Checkout on/off: only with at least one way to pay ready (after this change).
  const next = { ...(cur ?? {}), ...patch }
  if (typeof b?.enabled === 'boolean') {
    if (b.enabled && !Object.values(ready(next)).some(Boolean)) return bad('Turn on at least one way to pay before you open checkout.')
    patch.checkout_enabled = b.enabled
  } else if (cur?.checkout_enabled && !Object.values(ready(next)).some(Boolean)) {
    patch.checkout_enabled = false
  }

  const { error } = await supabaseAdmin()
    .from('store_payments')
    .upsert({ account_id: ctx.accountId, ...patch, updated_by: ctx.userId, updated_at: new Date().toISOString() })
  if (error) return NextResponse.json({ error: /column|store_payments/.test(error.message) ? (/gateways/.test(error.message) ? 'Run migration 120 first.' : 'Run migration 118 first.') : 'Could not save.' }, { status: 500 })
  return NextResponse.json({ ok: true })
}

/** Forget one provider's keys (PayPal when no method is given, as before). */
export async function DELETE(request: Request) {
  try {
    const { accountId } = await requireRole('admin')
    const m = new URL(request.url).searchParams.get('method') ?? 'paypal'
    if (isGateway(m)) {
      const { row } = await load(accountId)
      const all = { ...gws(row) }
      delete all[m]
      await supabaseAdmin().from('store_payments').update({ gateways: all, updated_at: new Date().toISOString() }).eq('account_id', accountId)
      const after = await load(accountId)
      if (after.row?.checkout_enabled && !Object.values(ready(after.row)).some(Boolean)) await supabaseAdmin().from('store_payments').update({ checkout_enabled: false }).eq('account_id', accountId)
      return NextResponse.json({ ok: true })
    }
    const patch: Row =
      m === 'stripe'
        ? { stripe_secret_enc: null, stripe_on: false }
        : m === 'razorpay'
          ? { razorpay_key_id: null, razorpay_secret_enc: null, razorpay_on: false }
          : { paypal_client_id: null, paypal_secret_enc: null }
    const db = supabaseAdmin()
    await db.from('store_payments').update({ ...patch, updated_at: new Date().toISOString() }).eq('account_id', accountId)
    const { row } = await load(accountId)
    if (row?.checkout_enabled && !Object.values(ready(row)).some(Boolean)) await db.from('store_payments').update({ checkout_enabled: false }).eq('account_id', accountId)
    return NextResponse.json({ ok: true })
  } catch (err) {
    return toErrorResponse(err)
  }
}
