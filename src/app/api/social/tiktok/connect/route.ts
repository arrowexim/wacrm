import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { makeTiktokState, tiktokAuthUrl } from '@/lib/social/tiktok'
import { siteUrl } from '@/lib/social/threads'
import { appFor } from '@/lib/social/platform-apps'

export async function GET() {
  try {
    const { accountId } = await requireRole('admin')
    const { data } = await supabaseAdmin().from('social_tiktok').select('client_key, client_secret_encrypted').eq('account_id', accountId).maybeSingle()
    const app = appFor('tiktok', data?.client_key as string | null, data?.client_secret_encrypted as string | null)
    if (!app) {
      return NextResponse.redirect(`${siteUrl()}/social?tab=settings&tiktok=error&reason=${encodeURIComponent('Save the TikTok Client key and secret first')}`)
    }
    return NextResponse.redirect(tiktokAuthUrl(app.id, makeTiktokState(accountId)))
  } catch (err) {
    return toErrorResponse(err)
  }
}
