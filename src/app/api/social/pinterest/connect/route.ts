import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { makePinterestState, pinterestAuthUrl } from '@/lib/social/pinterest'
import { siteUrl } from '@/lib/social/threads'

export async function GET() {
  try {
    const { accountId } = await requireRole('admin')
    const { data } = await supabaseAdmin().from('social_pinterest').select('app_id, app_secret_encrypted').eq('account_id', accountId).maybeSingle()
    if (!data?.app_id || !data.app_secret_encrypted) {
      return NextResponse.redirect(`${siteUrl()}/social?tab=settings&pinterest=error&reason=${encodeURIComponent('Save the Pinterest App ID and secret key first')}`)
    }
    return NextResponse.redirect(pinterestAuthUrl(data.app_id as string, makePinterestState(accountId)))
  } catch (err) {
    return toErrorResponse(err)
  }
}
