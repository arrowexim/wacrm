import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { cronAuthorized } from '@/lib/cron-auth'
import { runChannel, type ChannelRow } from '@/lib/channels/sync'
import { runFeed, type FeedRow } from '@/lib/leads/feeds'

// Scheduled store sync (every ~30 min): new orders in, stock out, and
// new IndiaMART / TradeIndia enquiries into Leads.
export async function GET(request: Request) {
  const auth = cronAuthorized(request)
  if (auth === 'unconfigured') return NextResponse.json({ error: 'cron not configured' }, { status: 503 })
  if (auth === 'denied') return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const db = supabaseAdmin()
  const { data: channels } = await db.from('sales_channels').select('*').in('kind', ['wix', 'shopify', 'woocommerce']).limit(500)
  let ok = 0
  let failed = 0
  let orders = 0
  for (const ch of channels ?? []) {
    const r = await runChannel(db, ch as ChannelRow, 'all')
    if (r.ok) ok++
    else failed++
    orders += Number((r as { orders?: { fetched?: number } }).orders?.fetched ?? 0)
  }
  // Lead feeds (IndiaMART, TradeIndia).
  const { data: feeds } = await db.from('lead_feeds').select('*').eq('enabled', true).limit(500)
  let leads = 0
  for (const feed of feeds ?? []) {
    const r = await runFeed(db, feed as FeedRow)
    if (r.ok) leads += r.saved
    else failed++
  }
  return NextResponse.json({ channels: (channels ?? []).length, feeds: (feeds ?? []).length, ok, failed, orders, leads })
}
