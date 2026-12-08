import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { readCredentials } from '@/lib/channels/sync'
import { importWixContactsPage } from '@/lib/contacts/wix-contacts-import'

export const maxDuration = 120

/** GET → the connected Wix sites this account can import contacts from. */
export async function GET() {
  try {
    const { accountId } = await requireRole('admin')
    const { data } = await supabaseAdmin().from('sales_channels').select('id, name').eq('account_id', accountId).eq('kind', 'wix')
    return NextResponse.json({ sites: data ?? [] })
  } catch (err) {
    return toErrorResponse(err)
  }
}

/** POST { channelId, offset, dialCode } → imports one page (up to 1000) and says where to continue. */
export async function POST(request: Request) {
  try {
    const { accountId, userId } = await requireRole('admin')
    const b = (await request.json().catch(() => null)) as { channelId?: unknown; offset?: unknown; dialCode?: unknown } | null
    const offset = Math.max(0, Math.floor(Number(b?.offset ?? 0)) || 0)
    const dialCode = typeof b?.dialCode === 'string' ? b.dialCode.replace(/\D/g, '').slice(0, 4) : '91'
    const db = supabaseAdmin()
    const { data: ch } = await db
      .from('sales_channels')
      .select('id, credentials_enc, external_id')
      .eq('account_id', accountId)
      .eq('kind', 'wix')
      .eq('id', typeof b?.channelId === 'string' ? b.channelId : '')
      .maybeSingle()
    if (!ch) return NextResponse.json({ error: 'Connect your Wix site in Channels first' }, { status: 400 })
    const creds = { apiKey: readCredentials(ch.credentials_enc as string).apiKey, siteId: ch.external_id as string }
    try {
      const r = await importWixContactsPage(db, { accountId, userId }, creds, offset, dialCode)
      return NextResponse.json(r)
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Import failed'
      const perm = /403|permission|forbidden|unauthori/i.test(msg)
      return NextResponse.json(
        { error: perm ? 'Your Wix API key cannot read contacts. In Wix → API Keys, edit the key and add the "Contacts & Members" permission, then try again.' : msg },
        { status: 400 },
      )
    }
  } catch (err) {
    return toErrorResponse(err)
  }
}
