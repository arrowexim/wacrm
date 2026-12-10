import { NextResponse } from 'next/server'
import { getCurrentAccount } from '@/lib/auth/account'
import { hasMinRole } from '@/lib/auth/roles'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { encrypt } from '@/lib/whatsapp/encryption'
import { exchangeYoutubeCode, readYoutubeState, youtubeChannel } from '@/lib/social/youtube'
import { siteUrl } from '@/lib/social/threads'
import { youtubeApp } from '@/lib/social/service'

export async function GET(request: Request) {
  const back = (ok: boolean, reason?: string) =>
    NextResponse.redirect(`${siteUrl()}/social?tab=settings&youtube=${ok ? 'connected' : 'error'}${reason ? `&reason=${encodeURIComponent(reason.slice(0, 200))}` : ''}`)
  try {
    const q = new URL(request.url).searchParams
    if (q.get('error')) return back(false, q.get('error_description') || q.get('error') || 'Google sign-in was cancelled')
    const accountId = readYoutubeState(q.get('state') ?? '')
    const code = q.get('code') ?? ''
    if (!accountId || !code) return back(false, 'The sign-in link expired. Try Connect YouTube again.')
    const me = await getCurrentAccount().catch(() => null)
    if (!me || me.accountId !== accountId || !hasMinRole(me.role, 'admin')) return back(false, 'Sign in to the CRM as an admin, then try again.')

    const db = supabaseAdmin()
    const { data } = await db.from('social_youtube').select('client_id, client_secret_encrypted').eq('account_id', accountId).maybeSingle()
    const app = await youtubeApp(db, accountId, data)
    if (!app) return back(false, 'Save a Google Client ID and secret first')
    const t = await exchangeYoutubeCode(app.id, app.secret, code)
    if (!t.refresh) return back(false, 'Google did not give long-term access. Remove the app at myaccount.google.com/permissions and connect again.')
    let channel: { id: string; title: string } | null = null
    let note: string | null = null
    try {
      channel = await youtubeChannel(t.access)
      if (!channel) note = 'This Google account has no YouTube channel yet. Create one at youtube.com, then reconnect.'
    } catch (e) {
      note = e instanceof Error ? e.message : null
    }
    const { error } = await db.from('social_youtube').upsert(
      {
        account_id: accountId,
        email: t.email,
        channel_id: channel?.id ?? null,
        channel_title: channel?.title ?? null,
        refresh_encrypted: encrypt(t.refresh),
        status: 'connected',
        last_error: note,
        connected_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'account_id' },
    )
    if (error) throw error
    return back(true)
  } catch (err) {
    return back(false, err instanceof Error ? err.message : 'Could not connect YouTube')
  }
}
