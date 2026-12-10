import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { makeYoutubeState, youtubeAuthUrl } from '@/lib/social/youtube'
import { siteUrl } from '@/lib/social/threads'
import { youtubeApp } from '@/lib/social/service'

export async function GET() {
  try {
    const { accountId } = await requireRole('admin')
    const db = supabaseAdmin()
    const { data } = await db.from('social_youtube').select('client_id, client_secret_encrypted').eq('account_id', accountId).maybeSingle()
    const app = await youtubeApp(db, accountId, data)
    if (!app) return NextResponse.redirect(`${siteUrl()}/social?tab=settings&youtube=error&reason=${encodeURIComponent('Save a Google Client ID and secret first')}`)
    return NextResponse.redirect(youtubeAuthUrl(app.id, makeYoutubeState(accountId)))
  } catch (err) {
    return toErrorResponse(err)
  }
}
