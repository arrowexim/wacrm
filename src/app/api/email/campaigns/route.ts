import { NextResponse } from 'next/server'
import { getCurrentAccount, requireRole, toErrorResponse } from '@/lib/auth/account'
import { cleanAudience } from '@/lib/email/campaigns'

export const runtime = 'nodejs'

/** GET /api/email/campaigns — newest first. */
export async function GET() {
  try {
    const { supabase, accountId } = await getCurrentAccount()
    const { data, error } = await supabase
      .from('email_campaigns')
      .select('id, name, subject, status, total, sent_count, failed_count, bounce_count, complaint_count, open_count, click_count, unsubscribe_count, started_at, finished_at, last_error, created_at')
      .eq('account_id', accountId)
      .order('created_at', { ascending: false })
      .limit(200)
    if (error) return NextResponse.json({ error: 'Could not load campaigns.' }, { status: 500 })
    return NextResponse.json({ campaigns: data ?? [] })
  } catch (err) {
    return toErrorResponse(err)
  }
}

/** POST /api/email/campaigns (admin+) — create a draft. */
export async function POST(request: Request) {
  try {
    const { supabase, accountId, userId } = await requireRole('admin')
    const b = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>
    const name = typeof b.name === 'string' && b.name.trim() ? b.name.trim().slice(0, 200) : 'New campaign'
    const { data, error } = await supabase
      .from('email_campaigns')
      .insert({
        account_id: accountId,
        created_by: userId,
        name,
        subject: typeof b.subject === 'string' ? b.subject.slice(0, 300) : '',
        html: typeof b.html === 'string' ? b.html : '',
        audience: cleanAudience(b.audience),
      })
      .select('id')
      .single()
    if (error) return NextResponse.json({ error: 'Could not create the campaign.' }, { status: 500 })
    return NextResponse.json({ id: data.id })
  } catch (err) {
    return toErrorResponse(err)
  }
}
