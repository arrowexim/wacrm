import { NextResponse } from 'next/server'
import { getCurrentAccount } from '@/lib/auth/account'
import { hasMinRole } from '@/lib/auth/roles'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { decrypt, encrypt } from '@/lib/whatsapp/encryption'
import { exchangeGoogleCode, googleLocations, readGoogleState } from '@/lib/social/google-business'
import { siteUrl } from '@/lib/social/threads'
import { appFor } from '@/lib/social/platform-apps'

export async function GET(request: Request) {
  const back = (ok: boolean, reason?: string) =>
    NextResponse.redirect(`${siteUrl()}/social?tab=settings&google=${ok ? 'connected' : 'error'}${reason ? `&reason=${encodeURIComponent(reason.slice(0, 200))}` : ''}`)
  try {
    const q = new URL(request.url).searchParams
    if (q.get('error')) return back(false, q.get('error_description') || q.get('error') || 'Google sign-in was cancelled')
    const accountId = readGoogleState(q.get('state') ?? '')
    const code = q.get('code') ?? ''
    if (!accountId || !code) return back(false, 'The sign-in link expired. Try Connect Google again.')
    const me = await getCurrentAccount().catch(() => null)
    if (!me || me.accountId !== accountId || !hasMinRole(me.role, 'admin')) return back(false, 'Sign in to the CRM as an admin, then try again.')

    const db = supabaseAdmin()
    const { data } = await db.from('social_google').select('client_id, client_secret_encrypted, location_name').eq('account_id', accountId).maybeSingle()
    const app = appFor('google', data?.client_id as string | null, data?.client_secret_encrypted as string | null)
    if (!app) return back(false, 'Save the Google Client ID and secret first')
    const t = await exchangeGoogleCode(app.id, app.secret, code)
    if (!t.refresh) return back(false, 'Google did not give long-term access. Remove the app at myaccount.google.com/permissions and connect again.')
    let loc: { account: string; name: string; title: string } | null = null
    let note: string | null = null
    if (!data?.location_name) {
      try {
        loc = (await googleLocations(t.access))[0] ?? null
      } catch (e) {
        note = e instanceof Error ? e.message : null // usually: Business Profile API access not granted yet
      }
    }
    const { error } = await db
      .from('social_google')
      .upsert({
        account_id: accountId,
        email: t.email,
        refresh_encrypted: encrypt(t.refresh),
        ...(loc ? { gbp_account: loc.account, location_name: loc.name, location_title: loc.title } : {}),
        status: 'connected',
        last_error: note,
        connected_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }, { onConflict: 'account_id' })
    if (error) throw error
    return back(true)
  } catch (err) {
    return back(false, err instanceof Error ? err.message : 'Could not connect Google')
  }
}
