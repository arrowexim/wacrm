import { NextResponse } from 'next/server'
import { getCurrentAccount, requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { cleanWhatsApp, newShareToken } from '@/lib/share'

// The account's shareable catalogue link: off until an admin turns it on.
export async function GET() {
  try {
    const { supabase } = await getCurrentAccount()
    const { data, error } = await supabase.from('catalogue_links').select('token, enabled, title, note, whatsapp, updated_at').maybeSingle()
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ link: data ?? null })
  } catch (err) {
    return toErrorResponse(err)
  }
}

/** Make the link, or give it a new address (the old one stops working). */
export async function POST() {
  let ctx
  try {
    ctx = await requireRole('admin')
  } catch (err) {
    return toErrorResponse(err)
  }
  const { error } = await supabaseAdmin()
    .from('catalogue_links')
    .upsert({ account_id: ctx.accountId, token: newShareToken(), updated_at: new Date().toISOString() }, { onConflict: 'account_id' })
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true })
}

export async function PATCH(request: Request) {
  let ctx
  try {
    ctx = await requireRole('admin')
  } catch (err) {
    return toErrorResponse(err)
  }
  const b = (await request.json().catch(() => null)) as Record<string, unknown> | null
  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() }
  if (typeof b?.enabled === 'boolean') patch.enabled = b.enabled
  if (typeof b?.title === 'string') patch.title = b.title.trim().slice(0, 120) || null
  if (typeof b?.note === 'string') patch.note = b.note.trim().slice(0, 1000) || null
  if (typeof b?.whatsapp === 'string') {
    if (b.whatsapp.trim() && !cleanWhatsApp(b.whatsapp)) return NextResponse.json({ error: 'WhatsApp number: 6 to 15 digits with country code.' }, { status: 400 })
    patch.whatsapp = cleanWhatsApp(b.whatsapp)
  }
  const { data, error } = await supabaseAdmin().from('catalogue_links').update(patch).eq('account_id', ctx.accountId).select('token').maybeSingle()
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  if (!data) return NextResponse.json({ error: 'Make the link first.' }, { status: 404 })
  return NextResponse.json({ ok: true })
}
