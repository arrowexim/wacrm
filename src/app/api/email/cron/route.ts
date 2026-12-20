import { timingSafeEqual } from 'node:crypto'
import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { runCampaignBatch } from '@/lib/email/campaigns'
import { MAIL_ACCOUNT_COLS, syncMailAccount, type MailAccountRow } from '@/lib/mail/sync'
import { runMailAgents } from '@/lib/mail/agent'
import { lockedAccounts } from '@/lib/billing/billing'

export const runtime = 'nodejs'
export const maxDuration = 240

/**
 * GET /api/email/cron — keeps sending campaigns that are in 'sending'
 * while nobody has the campaign page open. Called by the scheduler
 * (x-cron-secret = AUTOMATION_CRON_SECRET), ~3 minutes of sending per call.
 */
export async function GET(request: Request) {
  const expected = process.env.AUTOMATION_CRON_SECRET
  if (!expected) return NextResponse.json({ error: 'cron not configured' }, { status: 503 })
  const a = Buffer.from(request.headers.get('x-cron-secret') ?? '')
  const b = Buffer.from(expected)
  if (a.length !== b.length || !timingSafeEqual(a, b)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const db = supabaseAdmin()
  const { data } = await db.from('email_campaigns').select('id, account_id').eq('status', 'sending').order('started_at').limit(10)
  const { data: boxes, error: boxErr } = await db.from('mail_accounts').select(MAIL_ACCOUNT_COLS).neq('status', 'paused').order('last_sync_at', { ascending: true, nullsFirst: true }).limit(40)
  // Campaigns and mailbox agents pause while an account's trial or plan has ended; they carry on once it pays.
  const locked = await lockedAccounts(db, [...(data ?? []), ...((boxes ?? []) as MailAccountRow[])].map((r) => r.account_id as string))
  const started = Date.now()
  const results: Record<string, unknown> = {}
  for (const c of data ?? []) {
    if (locked.has(c.account_id as string)) {
      results[c.id as string] = 'paused: plan ended'
      continue
    }
    const left = 200_000 - (Date.now() - started)
    if (left < 10_000) break
    results[c.id as string] = await runCampaignBatch(db, c.id as string, left)
  }
  // Then fetch new mail for connected mailboxes, oldest sync first, with the time left.
  const mail: Record<string, number | string> = {}
  if (!boxErr) {
    for (const row of (boxes ?? []) as MailAccountRow[]) {
      if (locked.has(row.account_id as string)) continue
      const left = 225_000 - (Date.now() - started)
      if (left < 15_000) break
      const r = await syncMailAccount(db, row, Math.min(left - 10_000, 40_000))
      mail[row.address] = r.error ?? r.added
      // Then let the mailbox's agent work the new mail.
      const more = 225_000 - (Date.now() - started)
      if (more > 40_000) {
        const a = await runMailAgents(db, row, Math.min(more - 10_000, 90_000)).catch((e) => ({ error: String(e).slice(0, 120) }))
        mail[`${row.address} agent`] = JSON.stringify(a)
      }
    }
  }
  return NextResponse.json({ campaigns: results, mail })
}
