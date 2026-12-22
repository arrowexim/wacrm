import { NextResponse } from 'next/server'
import { getCurrentAccount, requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { usesHairCatalog } from '@/lib/account/hair-catalog'
import { cleanWhatsApp, newShareToken } from '@/lib/share'
import { cleanDoc } from '@/lib/site/doc'

// The account's shareable catalogue link: off until an admin turns it on.
export async function GET() {
  try {
    const { supabase, accountId } = await getCurrentAccount()
    const [hair, { data: account }] = await Promise.all([usesHairCatalog(supabase, accountId), supabase.from('accounts').select('name').eq('id', accountId).maybeSingle()])
    // The same name the live store shows, so saving in the editor never changes it.
    const nameOf = (title: string | null) => title || account?.name || undefined
    const full = await supabase.from('catalogue_links').select('token, enabled, title, note, whatsapp, updated_at, site').maybeSingle()
    // Before migration 101 the site column doesn't exist yet: fall back.
    if (full.error && /site/.test(full.error.message)) {
      const { data, error } = await supabase.from('catalogue_links').select('token, enabled, title, note, whatsapp, updated_at').maybeSingle()
      if (error) return NextResponse.json({ error: error.message }, { status: 500 })
      return NextResponse.json({ link: data ? { ...data, site: cleanDoc(null, { title: nameOf(data.title), hair }) } : null, siteReady: false })
    }
    if (full.error) return NextResponse.json({ error: full.error.message }, { status: 500 })
    const data = full.data
    return NextResponse.json({ link: data ? { ...data, site: cleanDoc(data.site, { title: nameOf(data.title), hair }) } : null, siteReady: true })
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
  if (b?.site && typeof b.site === 'object') {
    if (JSON.stringify(b.site).length > 500_000) return NextResponse.json({ error: 'The website is too large to save. Remove some sections.' }, { status: 413 })
    patch.site = cleanDoc(b.site)
  }
  if (typeof b?.whatsapp === 'string') {
    if (b.whatsapp.trim() && !cleanWhatsApp(b.whatsapp)) return NextResponse.json({ error: 'WhatsApp number: 6 to 15 digits with country code.' }, { status: 400 })
    patch.whatsapp = cleanWhatsApp(b.whatsapp)
  }
  const { data, error } = await supabaseAdmin().from('catalogue_links').update(patch).eq('account_id', ctx.accountId).select('token').maybeSingle()
  if (error && patch.site && /site/.test(error.message)) {
    return NextResponse.json({ error: 'Website settings need a one-time database update (migration 101). Ask your admin to run it.' }, { status: 409 })
  }
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  if (!data) return NextResponse.json({ error: 'Make the link first.' }, { status: 404 })
  return NextResponse.json({ ok: true })
}
