import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { encrypt } from '@/lib/whatsapp/encryption'
import { ETSY_COOKIE, etsyAuthorizeUrl, etsyPkce, etsyRedirectUri } from '@/lib/channels/etsy'

// Step 1 of connecting Etsy: remember the app keys and a one-time PKCE
// secret in a short-lived encrypted cookie, then send the owner to Etsy
// to allow access.
export async function POST(request: Request) {
  let ctx
  try {
    ctx = await requireRole('admin')
  } catch (err) {
    return toErrorResponse(err)
  }
  const b = (await request.json().catch(() => null)) as Record<string, unknown> | null
  const keystring = typeof b?.keystring === 'string' ? b.keystring.trim() : ''
  const secret = typeof b?.secret === 'string' ? b.secret.trim() : ''
  if (!/^[a-z0-9]{10,64}$/i.test(keystring) || secret.length < 6) return NextResponse.json({ error: 'Paste the Keystring and Shared secret from your Etsy app.' }, { status: 400 })
  const name = typeof b?.name === 'string' ? b.name.trim().slice(0, 120) : ''
  const p = etsyPkce()
  const res = NextResponse.json({ url: etsyAuthorizeUrl(keystring, etsyRedirectUri(), p.challenge, p.state) })
  res.cookies.set(ETSY_COOKIE, encrypt(JSON.stringify({ k: keystring, s: secret, v: p.verifier, st: p.state, a: ctx.accountId, u: ctx.userId, n: name, exp: Date.now() + 15 * 60_000 })), {
    httpOnly: true,
    secure: true,
    sameSite: 'lax',
    path: '/api/channels/etsy',
    maxAge: 15 * 60,
  })
  return res
}
