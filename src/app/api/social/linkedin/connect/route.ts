import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { linkedinAuthUrl, makeLinkedinState } from '@/lib/social/linkedin'
import { siteUrl } from '@/lib/social/threads'

/** GET ?org=1 → LinkedIn sign-in (with company Page scopes when org=1). */
export async function GET(request: Request) {
  try {
    const { accountId } = await requireRole('admin')
    const org = new URL(request.url).searchParams.get('org') === '1'
    const { data } = await supabaseAdmin().from('social_linkedin').select('client_id, client_secret_encrypted').eq('account_id', accountId).maybeSingle()
    if (!data?.client_id || !data.client_secret_encrypted) {
      return NextResponse.redirect(`${siteUrl()}/social?tab=settings&linkedin=error&reason=${encodeURIComponent('Save the LinkedIn Client ID and secret first')}`)
    }
    return NextResponse.redirect(linkedinAuthUrl(data.client_id as string, makeLinkedinState(accountId, org), org))
  } catch (err) {
    return toErrorResponse(err)
  }
}
