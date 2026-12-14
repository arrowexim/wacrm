// POST { account? }  fetch new mail now for one mailbox, or all of this business's mailboxes.
import { NextResponse } from 'next/server'
import { getCurrentAccount, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { checkRateLimit, rateLimitResponse } from '@/lib/rate-limit'
import { MAIL_ACCOUNT_COLS, syncMailAccount, type MailAccountRow } from '@/lib/mail/sync'
import { runMailAgents } from '@/lib/mail/agent'

export const runtime = 'nodejs'
export const maxDuration = 120

export async function POST(request: Request) {
  try {
    const ctx = await getCurrentAccount()
    const limit = checkRateLimit(`mail-sync:${ctx.accountId}`, { limit: 6, windowMs: 60_000 })
    if (!limit.success) return rateLimitResponse(limit)
    const b = (await request.json().catch(() => ({}))) as { account?: string }
    const db = supabaseAdmin()
    let q = db.from('mail_accounts').select(MAIL_ACCOUNT_COLS).eq('account_id', ctx.accountId).neq('status', 'paused')
    if (b.account && /^[0-9a-f-]{36}$/i.test(b.account)) q = q.eq('id', b.account)
    const { data } = await q
    const started = Date.now()
    let added = 0
    let drafted = 0
    let sent = 0
    const errors: string[] = []
    for (const row of (data ?? []) as MailAccountRow[]) {
      const left = 90_000 - (Date.now() - started)
      if (left < 8_000) break
      const r = await syncMailAccount(db, row, left - 5_000)
      added += r.added
      if (r.error) errors.push(`${row.address}: ${r.error}`)
      const more = 90_000 - (Date.now() - started)
      if (more > 30_000) {
        const a = await runMailAgents(db, row, more - 8_000).catch(() => null)
        if (a) { drafted += a.drafted; sent += a.sent; if (a.error) errors.push(`Agent: ${a.error}`) }
      }
    }
    return NextResponse.json({ added, errors, drafted, sent })
  } catch (err) {
    return toErrorResponse(err)
  }
}
