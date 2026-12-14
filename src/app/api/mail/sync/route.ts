// POST { account? }  fetch new mail now for one mailbox, or all of this business's mailboxes.
import { NextResponse } from 'next/server'
import { getCurrentAccount, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { checkRateLimit, rateLimitResponse } from '@/lib/rate-limit'
import { MAIL_ACCOUNT_COLS, syncMailAccount, type MailAccountRow } from '@/lib/mail/sync'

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
    const errors: string[] = []
    for (const row of (data ?? []) as MailAccountRow[]) {
      const left = 90_000 - (Date.now() - started)
      if (left < 8_000) break
      const r = await syncMailAccount(db, row, left - 5_000)
      added += r.added
      if (r.error) errors.push(`${row.address}: ${r.error}`)
    }
    return NextResponse.json({ added, errors })
  } catch (err) {
    return toErrorResponse(err)
  }
}
