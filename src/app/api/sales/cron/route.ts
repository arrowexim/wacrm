import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { cronAuthorized } from '@/lib/cron-auth'
import { runFollowups } from '@/lib/leads/followups'
import { syncOpenQuotations } from '@/lib/export/quotations'
import { runResellerReminders } from '@/lib/resellers'
import { runStockAgent } from '@/lib/agents/stock'
import { runBuyerAgents } from '@/lib/agents/buyers'
import { runLeadFollowups } from '@/lib/leads/lead-ops'

// Scheduled sales jobs (every ~30 min): detect paid payment links for
// every account, then run the follow-up agent.
export async function GET(request: Request) {
  const auth = cronAuthorized(request)
  if (auth === 'unconfigured') return NextResponse.json({ error: 'cron not configured' }, { status: 503 })
  if (auth === 'denied') return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const db = supabaseAdmin()
  const since = new Date(Date.now() - 60 * 24 * 3600 * 1000).toISOString()
  const { data: open } = await db.from('quotations').select('account_id').eq('status', 'sent').gte('created_at', since).limit(5000)
  let paid = 0
  for (const accountId of new Set((open ?? []).map((r) => r.account_id as string))) {
    paid += await syncOpenQuotations(db, accountId).catch((e) => {
      console.warn('[sales cron] sync failed', accountId, e)
      return 0
    })
  }
  const followups = await runFollowups(db)
  const resellers = await runResellerReminders(db).catch((e) => {
    console.warn('[sales cron] reseller reminders failed', e)
    return null
  })
  const stock = await runStockAgent(db).catch((e) => {
    console.warn('[sales cron] stock agent failed', e)
    return null
  })
  // Drafts only: each waits in Buyer messages for a person to approve it.
  const buyer_drafts = await runBuyerAgents(db).catch((e) => {
    console.warn('[sales cron] buyer agents failed', e)
    return null
  })
  // Leads v2: due lead follow-ups become tasks with a ready reply.
  const lead_followups = await runLeadFollowups(db).catch((e) => {
    console.warn('[sales cron] lead follow-ups failed', e)
    return null
  })
  return NextResponse.json({ paid, followups, resellers, stock, buyer_drafts, lead_followups })
}
