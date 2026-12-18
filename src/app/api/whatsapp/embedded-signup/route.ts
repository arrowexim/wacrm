// One-click WhatsApp connect (Meta Embedded Signup).
//
// The customer clicks "Connect WhatsApp", signs in with Facebook in Meta's
// own popup, picks or creates their WhatsApp Business account and verifies
// the number (or scans a QR code in the WhatsApp Business app to keep using
// it there too). Meta hands back a short code plus the WABA and phone-number
// ids; this route swaps the code for a business token and saves the
// connection through the same checks as the manual form.
//
//   GET  → { ready, appId, configId }  (what the button needs)
//   POST { code, waba_id, phone_number_id, coexistence? }
import { NextResponse } from 'next/server'
import { randomInt } from 'node:crypto'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from '@/lib/rate-limit'
import { POST as saveConfig } from '../config/route'

const GRAPH = 'https://graph.facebook.com/v21.0'

function app() {
  // The customer-facing app (OrchidBird); falls back to the main Meta app.
  const appId = process.env.META_ES_APP_ID?.trim() || process.env.META_APP_ID?.trim() || ''
  const secret = process.env.META_ES_APP_SECRET?.trim() || (process.env.META_APP_SECRET ?? '').split(',')[0]?.trim() || ''
  const configId = process.env.META_ES_CONFIG_ID?.trim() || ''
  return { appId, secret, configId, ready: Boolean(appId && secret && configId) }
}

export async function GET() {
  try {
    await requireRole('admin')
    const a = app()
    return NextResponse.json({ ready: a.ready, appId: a.ready ? a.appId : null, configId: a.ready ? a.configId : null })
  } catch (err) {
    return toErrorResponse(err)
  }
}

export async function POST(request: Request) {
  try {
    const { userId } = await requireRole('admin')
    const limit = checkRateLimit(`whatsapp-es:${userId}`, RATE_LIMITS.whatsappAdmin)
    if (!limit.success) return rateLimitResponse(limit)
    const a = app()
    if (!a.ready) return NextResponse.json({ error: 'One-click connect is not switched on for this app yet.' }, { status: 409 })

    const b = (await request.json().catch(() => ({}))) as Record<string, unknown>
    const code = typeof b.code === 'string' ? b.code.trim() : ''
    const waba = typeof b.waba_id === 'string' ? b.waba_id.trim() : ''
    const phone = typeof b.phone_number_id === 'string' ? b.phone_number_id.trim() : ''
    const coexistence = b.coexistence === true
    if (!code || !/^\d+$/.test(waba) || !/^\d+$/.test(phone)) {
      return NextResponse.json({ error: 'Meta did not finish the sign-up. Please try Connect WhatsApp again.' }, { status: 400 })
    }

    // Swap the code for the business's own token (no redirect_uri for Embedded Signup).
    const u = new URL(`${GRAPH}/oauth/access_token`)
    u.searchParams.set('client_id', a.appId)
    u.searchParams.set('client_secret', a.secret)
    u.searchParams.set('code', code)
    const r = await fetch(u, { cache: 'no-store' })
    const t = (await r.json().catch(() => ({}))) as { access_token?: string; error?: { message?: string } }
    if (!r.ok || !t.access_token) {
      return NextResponse.json({ error: `Meta did not accept the sign-in: ${t.error?.message ?? 'unknown error'}. Please try again.` }, { status: 502 })
    }

    // New numbers are registered with a fresh two-step PIN. A number moved
    // over from the WhatsApp Business app (coexistence) stays registered
    // with the app, so it is not registered again.
    const pin = coexistence ? '' : String(randomInt(0, 1_000_000)).padStart(6, '0')
    const inner = new Request(new URL('/api/whatsapp/config', request.url), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie: request.headers.get('cookie') ?? '' },
      body: JSON.stringify({ phone_number_id: phone, waba_id: waba, access_token: t.access_token, pin }),
    })
    const res = await saveConfig(inner)
    const out = (await res.json().catch(() => ({}))) as Record<string, unknown>
    return NextResponse.json({ ...out, embedded: true, pin_set: Boolean(pin) && out.registered !== false, pin: pin || undefined }, { status: res.status })
  } catch (err) {
    return toErrorResponse(err)
  }
}
