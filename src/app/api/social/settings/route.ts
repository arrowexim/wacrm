import { NextResponse } from 'next/server'
import { getCurrentAccount, requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { DEFAULT_COMMENT_REPLY, cleanNetworks, loadSettings } from '@/lib/social/service'

export async function GET() {
  try {
    const { supabase, accountId } = await getCurrentAccount()
    return NextResponse.json({ settings: await loadSettings(supabase, accountId), defaultCommentReply: DEFAULT_COMMENT_REPLY })
  } catch (err) {
    return toErrorResponse(err)
  }
}

export async function PATCH(request: Request) {
  try {
    const { accountId } = await requireRole('admin')
    const b = (await request.json().catch(() => null)) as Record<string, unknown> | null
    const patch: Record<string, unknown> = { account_id: accountId, updated_at: new Date().toISOString() }
    for (const k of ['auto_enabled', 'auto_review', 'comment_leads']) if (typeof b?.[k] === 'boolean') patch[k] = b[k]
    if (typeof b?.auto_time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(b.auto_time)) patch.auto_time = b.auto_time
    if (typeof b?.auto_timezone === 'string' && b.auto_timezone.length < 60) {
      try {
        new Intl.DateTimeFormat('en', { timeZone: b.auto_timezone })
        patch.auto_timezone = b.auto_timezone
      } catch {
        return NextResponse.json({ error: 'Unknown time zone' }, { status: 400 })
      }
    }
    if (b?.auto_networks !== undefined) patch.auto_networks = cleanNetworks(b.auto_networks)
    for (const k of ['brand_voice', 'cta', 'comment_reply']) {
      if (typeof b?.[k] === 'string') patch[k] = (b[k] as string).trim().slice(0, 1000) || null
    }
    const { error } = await supabaseAdmin().from('social_settings').upsert(patch, { onConflict: 'account_id' })
    if (error) throw error
    return NextResponse.json({ ok: true })
  } catch (err) {
    return toErrorResponse(err)
  }
}
