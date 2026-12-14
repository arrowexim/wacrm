import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'

/** The OrchidBird app registers this phone for push alerts. */
export async function POST(request: Request) {
  try {
    const ctx = await requireRole('viewer')
    const b = await request.json().catch(() => null)
    const token = typeof b?.token === 'string' ? b.token.trim() : ''
    if (token.length < 20 || token.length > 4096) return NextResponse.json({ error: 'Bad device token' }, { status: 400 })
    const platform = b?.platform === 'ios' ? 'ios' : 'android'
    const label = typeof b?.label === 'string' ? b.label.slice(0, 80) : null
    const now = new Date().toISOString()
    const { error } = await supabaseAdmin()
      .from('push_devices')
      .upsert({ token, account_id: ctx.accountId, user_id: ctx.userId, platform, label, last_seen_at: now }, { onConflict: 'token' })
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ ok: true })
  } catch (err) {
    return toErrorResponse(err)
  }
}

/** Stop alerts on a phone (sign-out, or "Remove" in settings). */
export async function DELETE(request: Request) {
  try {
    const ctx = await requireRole('viewer')
    const b = await request.json().catch(() => null)
    let q = supabaseAdmin().from('push_devices').delete().eq('user_id', ctx.userId).eq('account_id', ctx.accountId)
    if (typeof b?.token === 'string') q = q.eq('token', b.token)
    else if (typeof b?.id === 'string') q = q.eq('id', b.id)
    else return NextResponse.json({ error: 'token or id required' }, { status: 400 })
    const { error } = await q
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ ok: true })
  } catch (err) {
    return toErrorResponse(err)
  }
}
