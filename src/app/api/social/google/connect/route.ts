import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { googleAuthUrl, makeGoogleState } from '@/lib/social/google-business'
import { siteUrl } from '@/lib/social/threads'
import { appFor } from '@/lib/social/platform-apps'

export async function GET() {
  try {
    const { accountId } = await requireRole('admin')
    const { data } = await supabaseAdmin().from('social_google').select('client_id, client_secret_encrypted').eq('account_id', accountId).maybeSingle()
    const app = appFor('google', data?.client_id as string | null, data?.client_secret_encrypted as string | null)
    if (!app) {
      return NextResponse.redirect(`${siteUrl()}/social?tab=settings&google=error&reason=${encodeURIComponent('Save the Google Client ID and secret first')}`)
    }
    return NextResponse.redirect(googleAuthUrl(app.id, makeGoogleState(accountId)))
  } catch (err) {
    return toErrorResponse(err)
  }
}
