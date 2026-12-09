import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { setStatus, type AdCampaign } from '@/lib/ads/service'
import { campaignFields } from '@/lib/ads/body'

async function load(accountId: string, id: string) {
  const { data } = await supabaseAdmin().from('ad_campaigns').select('*').eq('id', id).eq('account_id', accountId).maybeSingle()
  return data as AdCampaign | null
}

/** PATCH { action: 'start' | 'pause' } or draft field edits. */
export async function PATCH(request: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { accountId } = await requireRole('admin')
    const { id } = await ctx.params
    const c = await load(accountId, id)
    if (!c) return NextResponse.json({ error: 'Campaign not found' }, { status: 404 })
    const b = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>
    if (b.action === 'start' || b.action === 'pause') {
      await setStatus(supabaseAdmin(), c, b.action === 'start')
      return NextResponse.json({ ok: true })
    }
    if (c.status !== 'draft') return NextResponse.json({ error: 'Only drafts can be edited — this one is already on the network' }, { status: 400 })
    const f = campaignFields(b)
    if (typeof b.app_id === 'string') f.external = { ...c.external, app_id: b.app_id.trim() }
    const { error } = await supabaseAdmin().from('ad_campaigns').update({ ...f, updated_at: new Date().toISOString() }).eq('id', id)
    if (error) throw error
    return NextResponse.json({ ok: true })
  } catch (err) {
    return toErrorResponse(err)
  }
}

/** Remove from the CRM. A live Meta campaign is paused first. */
export async function DELETE(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { accountId } = await requireRole('admin')
    const { id } = await ctx.params
    const c = await load(accountId, id)
    if (!c) return NextResponse.json({ error: 'Campaign not found' }, { status: 404 })
    if (c.status === 'active') await setStatus(supabaseAdmin(), c, false)
    const { error } = await supabaseAdmin().from('ad_campaigns').delete().eq('id', id)
    if (error) throw error
    return NextResponse.json({ ok: true })
  } catch (err) {
    return toErrorResponse(err)
  }
}
