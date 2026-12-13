import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { cronAuthorized } from '@/lib/cron-auth'
import { runFollowups } from '@/lib/leads/followups'
import { syncOpenQuotations } from '@/lib/export/quotations'
import { runStockAgent } from '@/lib/agents/stock'
import { runBuyerAgents } from '@/lib/agents/buyers'
import { runHandoffDesk } from '@/lib/agents/handoff'
import { settlePendingOrders } from '@/lib/store/orders'
import { syncAllBilling } from '@/lib/billing/billing'
import { runCartRecovery } from '@/lib/leads/carts'
import { runBookingReminders, runLeadCoach, runLeadFollowups, syncLeadOffers } from '@/lib/leads/lead-ops'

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
  const lead_quotes_paid = await syncLeadOffers(db).catch((e) => {
    console.warn('[sales cron] lead quotes failed', e)
    return null
  })
  const lead_coach = await runLeadCoach(db).catch((e) => {
    console.warn('[sales cron] lead coach failed', e)
    return null
  })
  const booking_reminders = await runBookingReminders(db).catch((e) => {
    console.warn('[sales cron] booking reminders failed', e)
    return null
  })
  const carts = await runCartRecovery(db).catch((e) => {
    console.warn('[sales cron] cart recovery failed', e)
    return null
  })
  // Chats the bot handed to a person become tasks; they close when someone replies.
  const handoffs = await runHandoffDesk(db).catch((e) => {
    console.warn('[sales cron] handoff desk failed', e)
    return null
  })
  // Website checkouts the buyer approved but never came back from.
  const store_orders = await settlePendingOrders(db).catch((e) => {
    console.warn('[sales cron] store orders failed', e)
    return null
  })
  const billing = await syncAllBilling(db).catch((e) => {
    console.warn('[sales cron] billing sync failed', e)
    return null
  })
  return NextResponse.json({ paid, store_orders, billing, followups, stock, buyer_drafts, handoffs, lead_followups, lead_quotes_paid, lead_coach, booking_reminders, carts })
}
