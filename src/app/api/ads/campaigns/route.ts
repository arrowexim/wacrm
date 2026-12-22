import { NextResponse } from 'next/server'
import { getCurrentAccount, requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { getInrPer, workspaceMoney } from '@/lib/export/fx'
import { campaignFields } from '@/lib/ads/body'

export async function GET() {
  try {
    const { supabase, accountId } = await getCurrentAccount()
    const { data, error } = await supabase.from('ad_campaigns').select('*').eq('account_id', accountId).order('created_at', { ascending: false }).limit(200)
    if (error) throw error
    const { data: accts } = await supabaseAdmin().from('ad_accounts').select('network, name, currency, status').eq('account_id', accountId)
    // Rupees per unit, for the ready plans' starting budgets. A missing rate leaves the budget to the owner.
    const db = supabaseAdmin()
    const { workspace } = await workspaceMoney(db, accountId)
    const codes = [...new Set([workspace, ...(accts ?? []).map((a) => String(a.currency ?? '').toUpperCase()).filter(Boolean)])]
    const inr_per = Object.fromEntries(await Promise.all(codes.map(async (c) => [c, await getInrPer(db, c)] as const)))
    return NextResponse.json({ campaigns: data ?? [], accounts: accts ?? [], currency: workspace, inr_per })
  } catch (err) {
    return toErrorResponse(err)
  }
}

/** Save a new draft campaign. */
export async function POST(request: Request) {
  try {
    const { accountId, userId } = await requireRole('admin')
    const b = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>
    const f = campaignFields(b)
    if (!f.network) return NextResponse.json({ error: 'Pick Meta, Google or Apple' }, { status: 400 })
    const appId = typeof b.app_id === 'string' && /^\d{5,20}$/.test(b.app_id.trim()) ? b.app_id.trim() : null
    const { data, error } = await supabaseAdmin()
      .from('ad_campaigns')
      .insert({ name: 'Campaign', daily_budget: 0, ...f, ...(appId ? { external: { app_id: appId } } : {}), account_id: accountId, status: 'draft', created_by: userId })
      .select('*')
      .single()
    if (error) throw error
    return NextResponse.json({ campaign: data })
  } catch (err) {
    return toErrorResponse(err)
  }
}
