import { NextResponse } from 'next/server'
import { getCurrentAccount, requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { newShareToken } from '@/lib/share'

// A buyer's private page link: their orders, payment links, tracking and
// invoices. Made only when someone asks; can be turned off or changed.
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  try {
    const { supabase } = await getCurrentAccount()
    const { data, error } = await supabase.from('buyer_portal_links').select('token, enabled, created_at').eq('contact_id', id).maybeSingle()
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ link: data ?? null })
  } catch (err) {
    return toErrorResponse(err)
  }
}

/** Make the link, or give it a new address (the old one stops working). */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  let ctx
  try {
    ctx = await requireRole('agent')
  } catch (err) {
    return toErrorResponse(err)
  }
  const db = supabaseAdmin()
  const { data: contact } = await db.from('contacts').select('id').eq('id', id).eq('account_id', ctx.accountId).maybeSingle()
  if (!contact) return NextResponse.json({ error: 'Buyer not found' }, { status: 404 })
  const { error } = await db
    .from('buyer_portal_links')
    .upsert(
      { account_id: ctx.accountId, contact_id: id, token: newShareToken(), enabled: true, created_by: ctx.userId, updated_at: new Date().toISOString() },
      { onConflict: 'contact_id' },
    )
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true })
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  let ctx
  try {
    ctx = await requireRole('agent')
  } catch (err) {
    return toErrorResponse(err)
  }
  const b = await request.json().catch(() => null)
  if (typeof b?.enabled !== 'boolean') return NextResponse.json({ error: 'Nothing to change' }, { status: 400 })
  const { data, error } = await supabaseAdmin()
    .from('buyer_portal_links')
    .update({ enabled: b.enabled, updated_at: new Date().toISOString() })
    .eq('contact_id', id)
    .eq('account_id', ctx.accountId)
    .select('token')
    .maybeSingle()
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  if (!data) return NextResponse.json({ error: 'No link yet' }, { status: 404 })
  return NextResponse.json({ ok: true })
}
