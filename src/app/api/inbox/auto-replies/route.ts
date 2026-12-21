import { NextResponse } from 'next/server'
import { getCurrentAccount, requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { cleanAutoReplies, isOpenNow } from '@/lib/inbox/auto-replies'
import { loadAutoReplies } from '@/lib/inbox/auto-replies-server'

// Automatic replies: STOP/START, welcome, business hours and away message.
//   GET  settings, whether you're open now, opted-out count, needs124
//   PUT  settings (admin)

export async function GET() {
  try {
    const { accountId } = await getCurrentAccount()
    const db = supabaseAdmin()
    const probe = await db.from('inbox_settings').select('account_id').limit(1)
    const settings = await loadAutoReplies(db, accountId)
    const { count } = await db.from('contacts').select('id', { count: 'exact', head: true }).eq('account_id', accountId).not('opted_out_at', 'is', null)
    return NextResponse.json({ settings, openNow: isOpenNow(settings), optedOut: count ?? 0, needs124: !!probe.error })
  } catch (e) {
    return toErrorResponse(e)
  }
}

export async function PUT(request: Request) {
  try {
    const { accountId } = await requireRole('admin')
    const settings = cleanAutoReplies(await request.json().catch(() => ({})))
    const { error } = await supabaseAdmin()
      .from('inbox_settings')
      .upsert({ account_id: accountId, auto_replies: settings, updated_at: new Date().toISOString() }, { onConflict: 'account_id' })
    if (error) return NextResponse.json({ error: /inbox_settings/.test(error.message) ? 'Run migration 124 first.' : 'Could not save.' }, { status: 500 })
    return NextResponse.json({ settings, openNow: isOpenNow(settings) })
  } catch (e) {
    return toErrorResponse(e)
  }
}
