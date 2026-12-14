import { NextResponse } from 'next/server'
import { requireRole } from '@/lib/auth/account'
import { decrypt } from '@/lib/whatsapp/encryption'
import { ETSY_COOKIE, etsyAdapter, etsyExchangeCode, etsyRedirectUri } from '@/lib/channels/etsy'
import { saveChannelAndSync } from '@/lib/channels/connect'

// Step 2: Etsy sends the owner back here with a one-time code. Check it
// belongs to the sign-in we started, swap it for tokens and save the shop.
export async function GET(request: Request) {
  const url = new URL(request.url)
  const back = (msg: string, ok = false) => {
    const to = new URL('/channels', etsyRedirectUri())
    to.searchParams.set(ok ? 'connected' : 'error', msg)
    const res = NextResponse.redirect(to)
    res.cookies.set(ETSY_COOKIE, '', { path: '/api/channels/etsy', maxAge: 0 })
    return res
  }
  const raw = request.headers.get('cookie')?.split(/;\s*/).find((c) => c.startsWith(`${ETSY_COOKIE}=`))?.slice(ETSY_COOKIE.length + 1)
  let pending: { k: string; s: string; v: string; st: string; a: string; u: string; n: string; exp: number } | null = null
  try {
    pending = raw ? JSON.parse(decrypt(decodeURIComponent(raw))) : null
  } catch {
    pending = null
  }
  if (!pending || pending.exp < Date.now()) return back('The Etsy sign-in took too long. Try Connect Etsy again.')
  if (url.searchParams.get('error')) return back('Etsy access was not allowed.')
  const code = url.searchParams.get('code')
  if (!code || url.searchParams.get('state') !== pending.st) return back('The Etsy sign-in did not match. Try Connect Etsy again.')

  // Must still be the same signed-in admin who started it.
  let ctx
  try {
    ctx = await requireRole('admin')
  } catch {
    return back('Sign in to OrchidBird as an admin, then connect Etsy again.')
  }
  if (ctx.accountId !== pending.a) return back('Signed in to a different OrchidBird account. Try again.')

  try {
    const { refreshToken, shopId } = await etsyExchangeCode(pending.k, pending.s, code, pending.v, etsyRedirectUri())
    const creds = { keystring: pending.k, secret: pending.s, refreshToken, shopId }
    const adapter = etsyAdapter(creds)
    const info = await adapter.connect()
    const saved = await saveChannelAndSync({ accountId: ctx.accountId, userId: ctx.userId }, adapter, () => ({ ...creds }), info, pending.n || null)
    if ('error' in saved) return back(saved.error)
    return back('Etsy', true)
  } catch (err) {
    return back(err instanceof Error ? err.message : 'Could not connect Etsy.')
  }
}
