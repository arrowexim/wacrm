import { NextResponse } from 'next/server'
import { getCurrentAccount, requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { newShareToken } from '@/lib/share'
import { cleanContent, publicContent } from '@/lib/site/content'
import { hashStorePassword } from '@/lib/site/password'

export const dynamic = 'force-dynamic'
const NEEDS_MIGRATION = 'Pages and blog need a one-time database update (migration 103). Ask your admin to run it.'
const colErr = (m: string) => /store_content/.test(m)

/** The store's pages, blog posts, menus, preferences and app embeds. */
export async function GET() {
  try {
    const { accountId } = await getCurrentAccount()
    const { data, error } = await supabaseAdmin().from('catalogue_links').select('token, enabled, store_content').eq('account_id', accountId).maybeSingle()
    if (error) return NextResponse.json({ error: colErr(error.message) ? NEEDS_MIGRATION : error.message }, { status: colErr(error.message) ? 409 : 500 })
    const raw = (data?.store_content ?? {}) as { prefs?: { password_hash?: string } }
    const content = cleanContent(data?.store_content, raw.prefs?.password_hash ?? '')
    return NextResponse.json({ content: publicContent(content), link: data ? { token: data.token, enabled: data.enabled } : null }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    return toErrorResponse(err)
  }
}

/** Save the whole content. `new_password` sets (or "" clears) the store password. */
export async function PUT(request: Request) {
  let ctx
  try {
    ctx = await requireRole('admin')
  } catch (err) {
    return toErrorResponse(err)
  }
  const text = await request.text()
  if (text.length > 4_000_000) return NextResponse.json({ error: 'That is too much content to save at once.' }, { status: 413 })
  let b: Record<string, unknown> | null = null
  try {
    b = JSON.parse(text)
  } catch {
    return NextResponse.json({ error: 'Bad request.' }, { status: 400 })
  }
  const db = supabaseAdmin()
  const { data: row, error: readErr } = await db.from('catalogue_links').select('store_content').eq('account_id', ctx.accountId).maybeSingle()
  if (readErr) return NextResponse.json({ error: colErr(readErr.message) ? NEEDS_MIGRATION : readErr.message }, { status: colErr(readErr.message) ? 409 : 500 })
  let hash = ((row?.store_content ?? {}) as { prefs?: { password_hash?: string } }).prefs?.password_hash ?? ''
  if (typeof b?.new_password === 'string') {
    const pw = b.new_password.trim()
    if (pw && (pw.length < 4 || pw.length > 64)) return NextResponse.json({ error: 'Use a password of 4 to 64 characters.' }, { status: 400 })
    hash = pw ? hashStorePassword(pw, ctx.accountId) : ''
  }
  const content = cleanContent(b?.content, hash)
  const { error } = row
    ? await db.from('catalogue_links').update({ store_content: content, updated_at: new Date().toISOString() }).eq('account_id', ctx.accountId)
    : await db.from('catalogue_links').insert({ account_id: ctx.accountId, token: newShareToken(), store_content: content })
  if (error) return NextResponse.json({ error: colErr(error.message) ? NEEDS_MIGRATION : error.message }, { status: colErr(error.message) ? 409 : 500 })
  return NextResponse.json({ ok: true, content: publicContent(content) })
}
