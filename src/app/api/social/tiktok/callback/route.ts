import { NextResponse } from 'next/server'
import { getCurrentAccount } from '@/lib/auth/account'
import { hasMinRole } from '@/lib/auth/roles'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { encrypt } from '@/lib/whatsapp/encryption'
import { exchangeTiktokCode, readTiktokState, tiktokUser } from '@/lib/social/tiktok'
import { siteUrl } from '@/lib/social/threads'
import { appFor } from '@/lib/social/platform-apps'

export async function GET(request: Request) {
  const back = (ok: boolean, reason?: string) =>
    NextResponse.redirect(`${siteUrl()}/social?tab=settings&tiktok=${ok ? 'connected' : 'error'}${reason ? `&reason=${encodeURIComponent(reason.slice(0, 200))}` : ''}`)
  try {
    const q = new URL(request.url).searchParams
    if (q.get('error')) return back(false, q.get('error_description') || q.get('error') || 'TikTok sign-in was cancelled')
    const accountId = readTiktokState(q.get('state') ?? '')
    const code = q.get('code') ?? ''
    if (!accountId || !code) return back(false, 'The sign-in link expired. Try Connect TikTok again.')
    const me = await getCurrentAccount().catch(() => null)
    if (!me || me.accountId !== accountId || !hasMinRole(me.role, 'admin')) return back(false, 'Sign in to the CRM as an admin, then try again.')

    const db = supabaseAdmin()
    const { data } = await db.from('social_tiktok').select('client_key, client_secret_encrypted').eq('account_id', accountId).maybeSingle()
    const app = appFor('tiktok', data?.client_key as string | null, data?.client_secret_encrypted as string | null)
    if (!app) return back(false, 'Save the TikTok Client key and secret first')
    const t = await exchangeTiktokCode(app.id, app.secret, code)
    const user = await tiktokUser(t.token).catch(() => ({ openId: t.openId, name: 'TikTok' }))
    const { error } = await db.from('social_tiktok').upsert(
      {
        account_id: accountId,
        open_id: user.openId ?? t.openId,
        display_name: user.name,
        token_encrypted: encrypt(t.token),
        refresh_encrypted: t.refresh ? encrypt(t.refresh) : null,
        token_expires_at: t.expiresAt,
        refresh_expires_at: t.refreshExpiresAt,
        status: 'connected',
        last_error: null,
        connected_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'account_id' },
    )
    if (error) throw error
    return back(true)
  } catch (err) {
    return back(false, err instanceof Error ? err.message : 'Could not connect TikTok')
  }
}
