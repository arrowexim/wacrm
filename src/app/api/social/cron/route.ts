import { timingSafeEqual } from 'node:crypto'
import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { runSocialCron } from '@/lib/social/service'
import { runAdsCron } from '@/lib/ads/service'

export const runtime = 'nodejs'
export const maxDuration = 240

/** Publishes due social posts and runs daily auto posts (x-cron-secret). */
export async function GET(request: Request) {
  const expected = process.env.AUTOMATION_CRON_SECRET
  if (!expected) return NextResponse.json({ error: 'cron not configured' }, { status: 503 })
  const a = Buffer.from(request.headers.get('x-cron-secret') ?? '')
  const b = Buffer.from(expected)
  if (a.length !== b.length || !timingSafeEqual(a, b)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const db = supabaseAdmin()
  const social = await runSocialCron(db)
  const adStats = await runAdsCron(db).catch(() => 0)
  return NextResponse.json({ ...social, adStats })
}
