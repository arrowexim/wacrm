import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { campaignProblems, launchOnMeta, type AdCampaign } from '@/lib/ads/service'

export const maxDuration = 120

/** Create the draft on Meta, paused. Nothing spends until Start. */
export async function POST(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { accountId } = await requireRole('admin')
    const { id } = await ctx.params
    const db = supabaseAdmin()
    const { data } = await db.from('ad_campaigns').select('*').eq('id', id).eq('account_id', accountId).maybeSingle()
    const c = data as AdCampaign | null
    if (!c) return NextResponse.json({ error: 'Campaign not found' }, { status: 404 })
    if (c.status !== 'draft') return NextResponse.json({ error: 'Already created on the network' }, { status: 400 })
    if (c.network !== 'meta') return NextResponse.json({ error: `${c.network === 'google' ? 'Google Ads' : 'Apple Ads'} is not connected yet — keep this as a draft` }, { status: 400 })
    const problems = campaignProblems({ ...c, app_id: c.external?.app_id ?? null })
    if (problems.length) return NextResponse.json({ error: problems.join('. ') }, { status: 400 })
    const out = await launchOnMeta(db, c)
    return NextResponse.json({ campaign: out })
  } catch (err) {
    if (err instanceof Error && !('status' in err)) return NextResponse.json({ error: err.message }, { status: 400 })
    return toErrorResponse(err)
  }
}
