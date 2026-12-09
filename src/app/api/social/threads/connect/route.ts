import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { makeState, siteUrl, threadsAuthUrl } from '@/lib/social/threads'
import { appFor } from '@/lib/social/platform-apps'

/** Sends the admin to Threads to approve the CRM. */
export async function GET() {
  try {
    const { accountId } = await requireRole('admin')
    const { data } = await supabaseAdmin().from('social_threads').select('app_id, app_secret_encrypted').eq('account_id', accountId).maybeSingle()
    const app = appFor('threads', data?.app_id as string | null, data?.app_secret_encrypted as string | null)
    if (!app) {
      return NextResponse.redirect(`${siteUrl()}/social?tab=settings&threads=error&reason=${encodeURIComponent('Save the Threads App ID and secret first')}`)
    }
    return NextResponse.redirect(threadsAuthUrl(app.id, makeState(accountId)))
  } catch (err) {
    return toErrorResponse(err)
  }
}
