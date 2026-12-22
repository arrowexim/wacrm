import { timingSafeEqual } from 'node:crypto'
import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { checkDomain } from '@/lib/store/domain-check'

export const runtime = 'nodejs'
export const maxDuration = 240

/**
 * GET /api/site/domains/cron: the hourly domain check. Every business domain
 * added in the last 14 days that does not open over HTTPS yet is checked again,
 * oldest check first, which also puts it on the hosting and starts its
 * certificate once its DNS is right. Called by the scheduler
 * (x-cron-secret = AUTOMATION_CRON_SECRET).
 */
export async function GET(request: Request) {
  const expected = process.env.AUTOMATION_CRON_SECRET
  if (!expected) return NextResponse.json({ error: 'cron not configured' }, { status: 503 })
  const a = Buffer.from(request.headers.get('x-cron-secret') ?? '')
  const b = Buffer.from(expected)
  if (a.length !== b.length || !timingSafeEqual(a, b)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const db = supabaseAdmin()
  const since = new Date(Date.now() - 14 * 86_400_000).toISOString()
  const hourAgo = new Date(Date.now() - 55 * 60_000).toISOString()
  const { data, error } = await db
    .from('store_domains')
    .select('id, domain, verify_token, last_check_at')
    .is('verified_at', null)
    .gte('created_at', since)
    .or(`last_check_at.is.null,last_check_at.lt.${hourAgo}`)
    .order('last_check_at', { ascending: true, nullsFirst: true })
    .limit(30)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  const started = Date.now()
  const results: Record<string, string> = {}
  for (const row of data ?? []) {
    if (Date.now() - started > 200_000) break
    const r = await checkDomain(db, row as { id: string; domain: string; verify_token: string })
    results[row.domain as string] = r.verified ? 'connected' : r.secure ? 'secure' : r.pointed ? 'certificate pending' : r.owned ? 'not pointed yet' : 'no TXT yet'
  }
  return NextResponse.json({ checked: Object.keys(results).length, results })
}
