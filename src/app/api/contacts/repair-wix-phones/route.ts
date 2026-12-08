import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { readCredentials } from '@/lib/channels/sync'
import { repairWixPhonesPage } from '@/lib/contacts/wix-phone-repair'

export const maxDuration = 120

/**
 * POST /api/contacts/repair-wix-phones  (admin+)
 * Body: { channelId, offset?, apply?: boolean, fallbackDial?: string }
 *
 * One page (up to 1000 Wix contacts) of the wrong-country-code repair.
 * apply=false (default) only reports what would change.
 */
export async function POST(request: Request) {
  try {
    const { accountId } = await requireRole('admin')
    const b = (await request.json().catch(() => null)) as {
      channelId?: unknown
      offset?: unknown
      apply?: unknown
      fallbackDial?: unknown
    } | null
    const offset = Math.max(0, Math.floor(Number(b?.offset ?? 0)) || 0)
    const fallbackDial =
      typeof b?.fallbackDial === 'string' && /^\d{1,4}$/.test(b.fallbackDial) ? b.fallbackDial : null
    const db = supabaseAdmin()
    let q = db.from('sales_channels').select('id, credentials_enc, external_id').eq('account_id', accountId).eq('kind', 'wix')
    if (typeof b?.channelId === 'string') q = q.eq('id', b.channelId)
    const { data: chans } = await q.limit(1)
    const ch = chans?.[0]
    if (!ch) return NextResponse.json({ error: 'No connected Wix site.' }, { status: 400 })
    const creds = { apiKey: readCredentials(ch.credentials_enc as string).apiKey, siteId: ch.external_id as string }
    const r = await repairWixPhonesPage(db, accountId, creds, offset, { apply: b?.apply === true, fallbackDial })
    return NextResponse.json(r)
  } catch (err) {
    return toErrorResponse(err)
  }
}
