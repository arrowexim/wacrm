import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { isShareToken } from '@/lib/share'
import { hashStorePassword, sameHex, unlockCookieName, unlockCookieValue } from '@/lib/site/password'

// Public: a visitor enters the store password. Light per-address limit.
const hits = new Map<string, number[]>()
function limited(key: string): boolean {
  const now = Date.now()
  const recent = (hits.get(key) ?? []).filter((t) => now - t < 10 * 60_000)
  recent.push(now)
  hits.set(key, recent)
  if (hits.size > 5000) hits.clear()
  return recent.length > 10
}

export async function POST(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  if (!isShareToken(token)) return NextResponse.json({ error: 'This store is closed.' }, { status: 404 })
  const ip = (request.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'unknown'
  if (limited(`${token}:${ip}`)) return NextResponse.json({ error: 'Too many tries. Please wait a few minutes.' }, { status: 429 })
  const { data: link } = await supabaseAdmin().from('catalogue_links').select('account_id, enabled, store_content').eq('token', token).maybeSingle()
  if (!link?.enabled) return NextResponse.json({ error: 'This store is closed.' }, { status: 404 })
  const hash = ((link.store_content ?? {}) as { prefs?: { password_hash?: string } }).prefs?.password_hash ?? ''
  const b = (await request.json().catch(() => null)) as { password?: unknown } | null
  const pw = typeof b?.password === 'string' ? b.password.trim().slice(0, 64) : ''
  if (!hash || !sameHex(hashStorePassword(pw, link.account_id as string), hash)) return NextResponse.json({ error: 'That password is not right.' }, { status: 401 })
  const res = NextResponse.json({ ok: true })
  res.cookies.set(unlockCookieName(token), unlockCookieValue(token, hash), { httpOnly: true, sameSite: 'lax', secure: true, path: `/c/${token}`, maxAge: 60 * 60 * 24 * 30 })
  return res
}
