import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { makeState, siteUrl, threadsAuthUrl } from '@/lib/social/threads'

/** Sends the admin to Threads to approve the CRM. */
export async function GET() {
  try {
    const { accountId } = await requireRole('admin')
    const { data } = await supabaseAdmin().from('social_threads').select('app_id, app_secret_encrypted').eq('account_id', accountId).maybeSingle()
    if (!data?.app_id || !data.app_secret_encrypted) {
      return NextResponse.redirect(`${siteUrl()}/social?tab=settings&threads=error&reason=${encodeURIComponent('Save the Threads App ID and secret first')}`)
    }
    return NextResponse.redirect(threadsAuthUrl(data.app_id as string, makeState(accountId)))
  } catch (err) {
    return toErrorResponse(err)
  }
}
