// Runs any lead feed: marketplace APIs (IndiaMART, TradeIndia) or the
// enquiry-email reader.

import type { supabaseAdmin } from '@/lib/automations/admin-client'
import { runFeed, type FeedRow } from './feeds'
import { runEmailFeed, type EmailFeedRow } from './email-feed'

type Db = ReturnType<typeof supabaseAdmin>

export async function runAnyFeed(db: Db, row: { kind: string } & Record<string, unknown>) {
  if (row.kind === 'email') return runEmailFeed(db, row as unknown as EmailFeedRow)
  const r = await runFeed(db, row as unknown as FeedRow)
  return { ...r, ai: false }
}
