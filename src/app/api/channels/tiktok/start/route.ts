import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { encrypt } from '@/lib/whatsapp/encryption'
import { TIKTOK_COOKIE, TIKTOK_REGIONS, tiktokAuthorizeUrl, tiktokState, type TikTokRegion } from '@/lib/channels/tiktok'

// Step 1 of connecting TikTok Shop: remember the app keys in a short-lived
// encrypted cookie, then send the owner to TikTok to authorize the shop.
export async function POST(request: Request) {
  let ctx
  try {
    ctx = await requireRole('admin')
  } catch (err) {
    return toErrorResponse(err)
  }
  const b = (await request.json().catch(() => null)) as Record<string, unknown> | null
  const str = (k: string) => (typeof b?.[k] === 'string' ? (b[k] as string).trim() : '')
  const appKey = str('app_key')
  const appSecret = str('app_secret')
  const serviceId = str('service_id')
  const region = (str('region') || 'global') as TikTokRegion
  if (!/^[a-z0-9]{6,40}$/i.test(appKey) || appSecret.length < 10) return NextResponse.json({ error: 'Paste the App key and App secret from TikTok Shop Partner Center.' }, { status: 400 })
  if (!/^\d{6,30}$/.test(serviceId)) return NextResponse.json({ error: 'The Service ID is a long number shown on your app page in Partner Center.' }, { status: 400 })
  if (!(region in TIKTOK_REGIONS)) return NextResponse.json({ error: 'Choose where your TikTok shop sells.' }, { status: 400 })
  const name = str('name').slice(0, 120)
  const state = tiktokState()
  const res = NextResponse.json({ url: tiktokAuthorizeUrl(region, serviceId, state) })
  res.cookies.set(TIKTOK_COOKIE, encrypt(JSON.stringify({ k: appKey, s: appSecret, st: state, a: ctx.accountId, u: ctx.userId, n: name, exp: Date.now() + 15 * 60_000 })), {
    httpOnly: true,
    secure: true,
    sameSite: 'lax',
    path: '/api/channels/tiktok',
    maxAge: 15 * 60,
  })
  return res
}
