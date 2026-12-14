import { NextResponse } from 'next/server'
import { requireRole } from '@/lib/auth/account'
import { decrypt } from '@/lib/whatsapp/encryption'
import { TIKTOK_COOKIE, tiktokAdapter, tiktokExchangeCode, tiktokFirstShop, tiktokRedirectUri, tiktokStored, type TikTokCreds } from '@/lib/channels/tiktok'
import { saveChannelAndSync } from '@/lib/channels/connect'

// Step 2: TikTok sends the owner back with a one-time code. Check it is
// the sign-in we started, swap it for tokens, find the shop and save it.
export async function GET(request: Request) {
  const url = new URL(request.url)
  const back = (msg: string, ok = false) => {
    const to = new URL('/store/marketplaces', tiktokRedirectUri())
    to.searchParams.set(ok ? 'connected' : 'error', msg)
    const res = NextResponse.redirect(to)
    res.cookies.set(TIKTOK_COOKIE, '', { path: '/api/channels/tiktok', maxAge: 0 })
    return res
  }
  const raw = request.headers.get('cookie')?.split(/;\s*/).find((c) => c.startsWith(`${TIKTOK_COOKIE}=`))?.slice(TIKTOK_COOKIE.length + 1)
  let pending: { k: string; s: string; st: string; a: string; u: string; n: string; exp: number } | null = null
  try {
    pending = raw ? JSON.parse(decrypt(decodeURIComponent(raw))) : null
  } catch {
    pending = null
  }
  if (!pending || pending.exp < Date.now()) return back('The TikTok Shop sign-in took too long. Try Connect TikTok Shop again.')
  const code = url.searchParams.get('code')
  if (!code) return back('TikTok Shop access was not allowed.')
  if (url.searchParams.get('state') !== pending.st) return back('The TikTok Shop sign-in did not match. Try again.')

  let ctx
  try {
    ctx = await requireRole('admin')
  } catch {
    return back('Sign in to OrchidBird as an admin, then connect TikTok Shop again.')
  }
  if (ctx.accountId !== pending.a) return back('Signed in to a different OrchidBird account. Try again.')

  try {
    const t = await tiktokExchangeCode(pending.k, pending.s, code)
    const shop = await tiktokFirstShop(pending.k, pending.s, t.access_token)
    const creds: TikTokCreds = {
      appKey: pending.k,
      appSecret: pending.s,
      accessToken: t.access_token,
      accessExpires: t.access_token_expire_in,
      refreshToken: t.refresh_token,
      shopCipher: shop.cipher,
      shopId: shop.id,
    }
    const adapter = tiktokAdapter(creds)
    const info = await adapter.connect()
    const saved = await saveChannelAndSync({ accountId: ctx.accountId, userId: ctx.userId }, adapter, () => tiktokStored(creds), info, pending.n || null)
    if ('error' in saved) return back(saved.error)
    return back('TikTok Shop', true)
  } catch (err) {
    return back(err instanceof Error ? err.message : 'Could not connect TikTok Shop.')
  }
}
