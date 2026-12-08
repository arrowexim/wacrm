import { NextResponse } from 'next/server'
import { getCurrentAccount, requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { cleanAudience, resolveAudience } from '@/lib/email/campaigns'

export const runtime = 'nodejs'
export const maxDuration = 60

type Ctx = { params: Promise<{ id: string }> }

/** GET — the campaign; `?count=1` also returns how many contacts the audience reaches now. */
export async function GET(request: Request, { params }: Ctx) {
  try {
    const { id } = await params
    const { supabase, accountId } = await getCurrentAccount()
    const { data, error } = await supabase.from('email_campaigns').select('*').eq('id', id).eq('account_id', accountId).maybeSingle()
    if (error || !data) return NextResponse.json({ error: 'Campaign not found.' }, { status: 404 })
    let audienceCount: number | null = null
    if (new URL(request.url).searchParams.get('count')) {
      audienceCount = (await resolveAudience(supabaseAdmin(), accountId, cleanAudience(data.audience))).length
    }
    return NextResponse.json({ campaign: data, audience_count: audienceCount })
  } catch (err) {
    return toErrorResponse(err)
  }
}

/** PATCH (admin+) — edit a draft or paused campaign. */
export async function PATCH(request: Request, { params }: Ctx) {
  try {
    const { id } = await params
    const { supabase, accountId } = await requireRole('admin')
    const b = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>
    const { data: cur } = await supabase.from('email_campaigns').select('status, total').eq('id', id).eq('account_id', accountId).maybeSingle()
    if (!cur) return NextResponse.json({ error: 'Campaign not found.' }, { status: 404 })
    if (cur.status === 'sending' || cur.status === 'sent') {
      return NextResponse.json({ error: 'Pause the campaign before editing it.' }, { status: 400 })
    }
    const patch: Record<string, unknown> = {}
    if (typeof b.name === 'string') patch.name = b.name.trim().slice(0, 200) || 'Campaign'
    if (typeof b.subject === 'string') patch.subject = b.subject.slice(0, 300)
    if (typeof b.preheader === 'string') patch.preheader = b.preheader.slice(0, 300)
    if (typeof b.html === 'string') patch.html = b.html.slice(0, 500_000)
    if (typeof b.track_opens === 'boolean') patch.track_opens = b.track_opens
    if (typeof b.track_clicks === 'boolean') patch.track_clicks = b.track_clicks
    // The audience is fixed once the send queue exists.
    if ('audience' in b && !cur.total) patch.audience = cleanAudience(b.audience)
    const { error } = await supabase.from('email_campaigns').update(patch).eq('id', id).eq('account_id', accountId)
    if (error) return NextResponse.json({ error: 'Could not save.' }, { status: 500 })
    return NextResponse.json({ ok: true })
  } catch (err) {
    return toErrorResponse(err)
  }
}

/** DELETE (admin+) — only drafts (sent campaigns keep their history). */
export async function DELETE(_request: Request, { params }: Ctx) {
  try {
    const { id } = await params
    const { supabase, accountId } = await requireRole('admin')
    const { data: cur } = await supabase.from('email_campaigns').select('status').eq('id', id).eq('account_id', accountId).maybeSingle()
    if (!cur) return NextResponse.json({ error: 'Campaign not found.' }, { status: 404 })
    if (cur.status !== 'draft') return NextResponse.json({ error: 'Only drafts can be deleted.' }, { status: 400 })
    await supabase.from('email_campaigns').delete().eq('id', id).eq('account_id', accountId)
    return NextResponse.json({ ok: true })
  } catch (err) {
    return toErrorResponse(err)
  }
}
