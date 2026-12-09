import { NextResponse } from 'next/server'
import { getCurrentAccount } from '@/lib/auth/account'
import { hasMinRole } from '@/lib/auth/roles'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { decrypt, encrypt } from '@/lib/whatsapp/encryption'
import { exchangeCode, readState, siteUrl } from '@/lib/social/threads'
import { appFor } from '@/lib/social/platform-apps'

/** Threads sends the admin back here with ?code&state after approval. */
export async function GET(request: Request) {
  const back = (ok: boolean, reason?: string) =>
    NextResponse.redirect(`${siteUrl()}/social?tab=settings&threads=${ok ? 'connected' : 'error'}${reason ? `&reason=${encodeURIComponent(reason.slice(0, 200))}` : ''}`)
  try {
    const q = new URL(request.url).searchParams
    if (q.get('error')) return back(false, q.get('error_description') || q.get('error') || 'Threads sign-in was cancelled')
    const accountId = readState(q.get('state') ?? '')
    const code = (q.get('code') ?? '').replace(/#_$/, '')
    if (!accountId || !code) return back(false, 'The sign-in link expired. Try Connect Threads again.')
    const me = await getCurrentAccount().catch(() => null)
    if (!me || me.accountId !== accountId || !hasMinRole(me.role, 'admin')) return back(false, 'Sign in to the CRM as an admin, then try again.')

    const db = supabaseAdmin()
    const { data } = await db.from('social_threads').select('app_id, app_secret_encrypted').eq('account_id', accountId).maybeSingle()
    const app = appFor('threads', data?.app_id as string | null, data?.app_secret_encrypted as string | null)
    if (!app) return back(false, 'Save the Threads App ID and secret first')
    const t = await exchangeCode(app.id, app.secret, code)
    const { error } = await db
      .from('social_threads')
      .upsert({
        account_id: accountId,
        threads_user_id: t.userId,
        username: t.username,
        token_encrypted: encrypt(t.token),
        token_expires_at: t.expiresAt,
        status: 'connected',
        last_error: null,
        connected_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }, { onConflict: 'account_id' })
    if (error) throw error
    return back(true)
  } catch (err) {
    return back(false, err instanceof Error ? err.message : 'Could not connect Threads')
  }
}
