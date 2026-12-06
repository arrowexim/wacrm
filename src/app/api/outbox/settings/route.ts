import { NextResponse } from 'next/server'
import { getCurrentAccount, requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'

// Which buyer agents may draft messages. All off by default. Even when
// on they only draft; every message still needs approval to send.
const DEFAULTS = { service_on: false, reviews_on: false, review_url: null as string | null, review_delay_days: 5 }

export async function GET() {
  try {
    const { supabase } = await getCurrentAccount()
    const { data, error } = await supabase.from('buyer_agent_settings').select('service_on, reviews_on, review_url, review_delay_days').maybeSingle()
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ settings: data ?? DEFAULTS })
  } catch (err) {
    return toErrorResponse(err)
  }
}

export async function PATCH(request: Request) {
  let ctx
  try {
    ctx = await requireRole('admin')
  } catch (err) {
    return toErrorResponse(err)
  }
  const b = (await request.json().catch(() => null)) as Record<string, unknown> | null
  const patch: Record<string, unknown> = { account_id: ctx.accountId, updated_at: new Date().toISOString() }
  if (typeof b?.service_on === 'boolean') patch.service_on = b.service_on
  if (typeof b?.reviews_on === 'boolean') patch.reviews_on = b.reviews_on
  if (typeof b?.review_url === 'string') {
    const u = b.review_url.trim()
    if (u && !/^https:\/\/\S+$/.test(u)) return NextResponse.json({ error: 'The review link must start with https://' }, { status: 400 })
    patch.review_url = u.slice(0, 500) || null
  }
  if (b?.review_delay_days !== undefined) {
    const d = Math.round(Number(b.review_delay_days))
    if (!(d >= 1 && d <= 60)) return NextResponse.json({ error: 'Days after delivery: 1 to 60.' }, { status: 400 })
    patch.review_delay_days = d
  }
  const db = supabaseAdmin()
  const { data: cur } = await db.from('buyer_agent_settings').select('review_url').eq('account_id', ctx.accountId).maybeSingle()
  if (patch.reviews_on === true && !(patch.review_url ?? cur?.review_url))
    return NextResponse.json({ error: 'Add the review link first.' }, { status: 400 })
  const { error } = await db.from('buyer_agent_settings').upsert(patch, { onConflict: 'account_id' })
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true })
}
