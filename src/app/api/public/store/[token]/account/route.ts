import { NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { isShareToken } from '@/lib/share'
import { checkoutLink } from '@/lib/site/public'
import { cleanEmail } from '@/lib/sales/pricing'
import { loadStoreSettings } from '@/lib/store/orders'
import { cookieMaxAge, customerCookieName, hashCode, loadCustomer, newCode, readCustomer, signCustomer } from '@/lib/store/customer-session'

// Public: store customer accounts.
//   GET                                   → settings, the signed-in customer and their orders
//   POST { action: 'code', email }        → emails a 6-digit sign-in code
//   POST { action: 'verify', email, code, name?, marketing? } → signs in (cookie)
//   POST { action: 'save', name, phone, address, marketing }   → updates the profile
//   POST { action: 'logout' }
const hits = new Map<string, number[]>()
function limited(key: string, max: number, windowMs = 15 * 60_000): boolean {
  const now = Date.now()
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs)
  recent.push(now)
  hits.set(key, recent)
  if (hits.size > 5000) hits.clear()
  return recent.length > max
}
const closed = () => NextResponse.json({ error: 'This store is closed.' }, { status: 404 })
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '')

async function context(token: string) {
  if (!isShareToken(token)) return null
  const link = await checkoutLink(token)
  if (!link || link.locked) return null
  const db = supabaseAdmin()
  const settings = await loadStoreSettings(db, link.accountId)
  if (settings.customers.mode === 'off') return { link, db, settings, customer: null, off: true as const }
  const jar = await cookies()
  const customer = await loadCustomer(db, link.accountId, readCustomer(jar.get(customerCookieName(token))?.value, link.accountId))
  return { link, db, settings, customer, off: false as const }
}

export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const ctx = await context(token)
  if (!ctx) return closed()
  if (ctx.off) return NextResponse.json({ mode: 'off', store: ctx.link.title })
  const base = { mode: ctx.settings.customers.mode, store: ctx.link.title, welcome: ctx.settings.customers.welcome, marketingDefault: ctx.settings.customers.marketing_default }
  if (!ctx.customer) return NextResponse.json({ ...base, customer: null })
  const c = ctx.customer
  const { data: orders } = await ctx.db
    .from('store_orders')
    .select('id, number, status, fulfillment, tracking, total, currency, lines, created_at')
    .eq('account_id', ctx.link.accountId)
    .or(`customer_id.eq.${c.id},buyer_email.eq.${c.email}`)
    .in('status', ['paid', 'refunded', 'pending'])
    .order('created_at', { ascending: false })
    .limit(50)
  return NextResponse.json({ ...base, customer: c, orders: orders ?? [] })
}

export async function POST(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const ctx = await context(token)
  if (!ctx) return closed()
  if (ctx.off) return NextResponse.json({ error: 'This store does not have customer accounts.' }, { status: 404 })
  const { link, db } = ctx
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>
  const ip = (request.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'unknown'
  const action = String(body.action ?? '')

  if (action === 'logout') {
    const res = NextResponse.json({ ok: true })
    res.cookies.set(customerCookieName(token), '', { path: '/', maxAge: 0 })
    return res
  }

  if (action === 'code') {
    const email = cleanEmail(body.email)
    if (!email) return NextResponse.json({ error: 'Please enter a valid email address.' }, { status: 400 })
    if (limited(`code:${token}:${ip}`, 10) || limited(`code:${token}:${email}`, 4)) return NextResponse.json({ error: 'Too many codes asked for. Please wait a few minutes.' }, { status: 429 })
    const { MAIL_ACCOUNT_COLS, sendMail } = await import('@/lib/mail/sync')
    const { data: box } = await db.from('mail_accounts').select(MAIL_ACCOUNT_COLS).eq('account_id', link.accountId).order('created_at', { ascending: true }).limit(1).maybeSingle()
    if (!box) return NextResponse.json({ error: 'Sign-in is not ready on this store yet. Please check out as a guest.' }, { status: 503 })
    const code = newCode()
    const { error } = await db.from('store_login_codes').insert({ account_id: link.accountId, email, code_hash: hashCode(link.accountId, email, code), expires_at: new Date(Date.now() + 10 * 60_000).toISOString() })
    if (error) return NextResponse.json({ error: 'Something went wrong. Please try again.' }, { status: 500 })
    try {
      await sendMail(db, box as never, {
        to: [email],
        cc: [],
        subject: `${code} is your sign-in code for ${link.title}`,
        text: `Your sign-in code for ${link.title} is:\n\n${code}\n\nIt works for 10 minutes. If you didn't ask for it, you can ignore this email.`,
      }, null)
    } catch (e) {
      console.error('[store account] code email failed', e)
      return NextResponse.json({ error: 'We could not send the email just now. Please try again.' }, { status: 502 })
    }
    return NextResponse.json({ ok: true })
  }

  if (action === 'verify') {
    const email = cleanEmail(body.email)
    const code = text(body.code, 6).replace(/\D/g, '')
    if (!email || code.length !== 6) return NextResponse.json({ error: 'Enter the 6-digit code from the email.' }, { status: 400 })
    if (limited(`verify:${token}:${ip}`, 20)) return NextResponse.json({ error: 'Too many tries. Please wait a few minutes.' }, { status: 429 })
    const { data: row } = await db
      .from('store_login_codes')
      .select('id, code_hash, tries, expires_at')
      .eq('account_id', link.accountId)
      .eq('email', email)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()
    if (!row || new Date(row.expires_at as string).getTime() < Date.now() || Number(row.tries) >= 5) return NextResponse.json({ error: 'This code has expired. Ask for a new one.' }, { status: 400 })
    if (row.code_hash !== hashCode(link.accountId, email, code)) {
      await db.from('store_login_codes').update({ tries: Number(row.tries) + 1 }).eq('id', row.id)
      return NextResponse.json({ error: 'That code is not right. Check the email and try again.' }, { status: 400 })
    }
    await db.from('store_login_codes').delete().eq('account_id', link.accountId).eq('email', email)
    const now = new Date().toISOString()
    const { data: existing } = await db.from('store_customers').select('id, disabled').eq('account_id', link.accountId).eq('email', email).maybeSingle()
    let id = existing?.id as string | undefined
    if (existing?.disabled) return NextResponse.json({ error: 'This account is turned off. Please contact the store.' }, { status: 403 })
    if (id) await db.from('store_customers').update({ last_login_at: now }).eq('id', id)
    else {
      const { data: made, error } = await db
        .from('store_customers')
        .insert({ account_id: link.accountId, email, name: text(body.name, 120) || null, accepts_marketing: body.marketing === true, last_login_at: now })
        .select('id')
        .single()
      if (error || !made) return NextResponse.json({ error: 'Something went wrong. Please try again.' }, { status: 500 })
      id = made.id as string
    }
    const res = NextResponse.json({ ok: true })
    res.cookies.set(customerCookieName(token), signCustomer(id!, link.accountId), { path: '/', httpOnly: true, secure: true, sameSite: 'lax', maxAge: cookieMaxAge })
    return res
  }

  if (action === 'save') {
    if (!ctx.customer) return NextResponse.json({ error: 'Please sign in again.' }, { status: 401 })
    const a = (body.address && typeof body.address === 'object' ? body.address : {}) as Record<string, unknown>
    const address = Object.fromEntries(['line1', 'line2', 'city', 'state', 'postcode'].map((k) => [k, text(a[k], 200)]).concat([['country', text(a.country, 2).toUpperCase()]]).filter(([, v]) => v))
    const { error } = await db
      .from('store_customers')
      .update({ name: text(body.name, 120) || null, phone: text(body.phone, 40).replace(/[^\d+()\-\s]/g, '') || null, address, accepts_marketing: body.marketing === true })
      .eq('id', ctx.customer.id)
    if (error) return NextResponse.json({ error: 'Could not save. Please try again.' }, { status: 500 })
    return NextResponse.json({ ok: true })
  }
  return NextResponse.json({ error: 'Unknown action' }, { status: 400 })
}
