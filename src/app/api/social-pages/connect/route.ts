// One-click Facebook Page + Instagram connect (Facebook Login for Business).
//
// The customer clicks "Connect with Facebook", signs in in Meta's popup and
// ticks the Pages and Instagram accounts to share. Meta hands back a short
// code; this route swaps it for a long-lived user token and saves every
// shared Page with its own token, the same way as a pasted token.
//
//   GET  → { ready, appId, configId }
//   POST { code } → { connected: [{ pageName, instagram }], skipped }
import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from '@/lib/rate-limit'
import { connectPagesWithUserToken } from '@/lib/leads/social'

const GRAPH = 'https://graph.facebook.com/v21.0'

function app() {
  const appId = process.env.META_ES_APP_ID?.trim() || process.env.META_APP_ID?.trim() || ''
  const secret = process.env.META_ES_APP_SECRET?.trim() || (process.env.META_APP_SECRET ?? '').split(',')[0]?.trim() || ''
  const configId = process.env.META_FB_CONFIG_ID?.trim() || ''
  return { appId, secret, configId, ready: Boolean(appId && secret && configId) }
}

async function token(params: Record<string, string>): Promise<string> {
  const u = new URL(`${GRAPH}/oauth/access_token`)
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v)
  const r = await fetch(u, { cache: 'no-store' })
  const t = (await r.json().catch(() => ({}))) as { access_token?: string; error?: { message?: string } }
  if (!r.ok || !t.access_token) throw new Error(`Meta did not accept the sign-in: ${t.error?.message ?? 'unknown error'}. Please try again.`)
  return t.access_token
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
    const { accountId, userId } = await requireRole('admin')
    const limit = checkRateLimit(`social-connect:${userId}`, RATE_LIMITS.whatsappAdmin)
    if (!limit.success) return rateLimitResponse(limit)
    const a = app()
    if (!a.ready) return NextResponse.json({ error: 'One-click connect is not switched on yet.' }, { status: 409 })
    const b = (await request.json().catch(() => ({}))) as Record<string, unknown>
    const code = typeof b.code === 'string' ? b.code.trim() : ''
    if (!code) return NextResponse.json({ error: 'Facebook did not finish the sign-in. Please try again.' }, { status: 400 })
    try {
      // Codes from the JS SDK popup are tied to the SDK's own return address. Meta
      // accepts them either with no redirect_uri or with an empty one, depending on
      // the login type, so try both before giving up.
      const short = await token({ client_id: a.appId, client_secret: a.secret, code, redirect_uri: '' }).catch((err) => {
        if (!/redirect_uri/i.test(err instanceof Error ? err.message : '')) throw err
        return token({ client_id: a.appId, client_secret: a.secret, code })
      })
      // A long-lived user token gives Page tokens that do not expire.
      const long = await token({ grant_type: 'fb_exchange_token', client_id: a.appId, client_secret: a.secret, fb_exchange_token: short }).catch(() => short)
      const out = await connectPagesWithUserToken(supabaseAdmin(), accountId, long)
      return NextResponse.json({ ok: true, ...out })
    } catch (err) {
      return NextResponse.json({ error: err instanceof Error ? err.message : 'Could not connect' }, { status: 400 })
    }
  } catch (err) {
    return toErrorResponse(err)
  }
}
