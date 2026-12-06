import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { runFeed, type FeedRow } from '@/lib/leads/feeds'

// "Check now".
export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  let ctx
  try {
    ctx = await requireRole('agent')
  } catch (err) {
    return toErrorResponse(err)
  }
  const { id } = await params
  const db = supabaseAdmin()
  const { data: feed } = await db.from('lead_feeds').select('*').eq('id', id).eq('account_id', ctx.accountId).maybeSingle()
  if (!feed) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const r = await runFeed(db, feed as FeedRow)
  return NextResponse.json(r, { status: r.ok ? 200 : r.retryLater ? 429 : 502 })
}
