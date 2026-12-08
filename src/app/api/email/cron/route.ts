import { timingSafeEqual } from 'node:crypto'
import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { runCampaignBatch } from '@/lib/email/campaigns'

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
  const { data } = await db.from('email_campaigns').select('id').eq('status', 'sending').order('started_at').limit(10)
  const started = Date.now()
  const results: Record<string, unknown> = {}
  for (const c of data ?? []) {
    const left = 200_000 - (Date.now() - started)
    if (left < 10_000) break
    results[c.id as string] = await runCampaignBatch(db, c.id as string, left)
  }
  return NextResponse.json({ campaigns: results })
}
