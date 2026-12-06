import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { FEED_PUBLIC_COLUMNS } from '@/lib/leads/feeds'

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  let ctx
  try {
    ctx = await requireRole('admin')
  } catch (err) {
    return toErrorResponse(err)
  }
  const { id } = await params
  const b = await request.json().catch(() => null)
  if (typeof b?.enabled !== 'boolean') return NextResponse.json({ error: 'Nothing to change' }, { status: 400 })
  const { data, error } = await supabaseAdmin()
    .from('lead_feeds')
    .update({ enabled: b.enabled, updated_at: new Date().toISOString() })
    .eq('id', id)
    .eq('account_id', ctx.accountId)
    .select(FEED_PUBLIC_COLUMNS)
    .maybeSingle()
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  if (!data) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  return NextResponse.json({ feed: data })
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  let ctx
  try {
    ctx = await requireRole('admin')
  } catch (err) {
    return toErrorResponse(err)
  }
  const { id } = await params
  // Leads already brought in stay.
  const { error } = await supabaseAdmin().from('lead_feeds').delete().eq('id', id).eq('account_id', ctx.accountId)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true })
}
