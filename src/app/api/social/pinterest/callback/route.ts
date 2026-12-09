import { NextResponse } from 'next/server'
import { getCurrentAccount } from '@/lib/auth/account'
import { hasMinRole } from '@/lib/auth/roles'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { decrypt, encrypt } from '@/lib/whatsapp/encryption'
import { exchangePinterestCode, pinterestBoards, pinterestUser, readPinterestState } from '@/lib/social/pinterest'
import { siteUrl } from '@/lib/social/threads'
import { appFor } from '@/lib/social/platform-apps'

export async function GET(request: Request) {
  const back = (ok: boolean, reason?: string) =>
    NextResponse.redirect(`${siteUrl()}/social?tab=settings&pinterest=${ok ? 'connected' : 'error'}${reason ? `&reason=${encodeURIComponent(reason.slice(0, 200))}` : ''}`)
  try {
    const q = new URL(request.url).searchParams
    if (q.get('error')) return back(false, q.get('error_description') || q.get('error') || 'Pinterest sign-in was cancelled')
    const accountId = readPinterestState(q.get('state') ?? '')
    const code = q.get('code') ?? ''
    if (!accountId || !code) return back(false, 'The sign-in link expired. Try Connect Pinterest again.')
    const me = await getCurrentAccount().catch(() => null)
    if (!me || me.accountId !== accountId || !hasMinRole(me.role, 'admin')) return back(false, 'Sign in to the CRM as an admin, then try again.')

    const db = supabaseAdmin()
    const { data } = await db.from('social_pinterest').select('app_id, app_secret_encrypted, board_id').eq('account_id', accountId).maybeSingle()
    const app = appFor('pinterest', data?.app_id as string | null, data?.app_secret_encrypted as string | null)
    if (!app) return back(false, 'Save the Pinterest App ID and secret key first')
    const t = await exchangePinterestCode(app.id, app.secret, code)
    const user = await pinterestUser(t.token)
    let board: { id: string; name: string } | null = null
    if (!data?.board_id) {
      try {
        board = (await pinterestBoards(t.token))[0] ?? null
      } catch {
        /* pick one later in Settings */
      }
    }
    const { error } = await db
      .from('social_pinterest')
      .upsert({
        account_id: accountId,
        username: user.username,
        ...(board ? { board_id: board.id, board_name: board.name } : {}),
        token_encrypted: encrypt(t.token),
        refresh_encrypted: t.refresh ? encrypt(t.refresh) : null,
        token_expires_at: t.expiresAt,
        refresh_expires_at: t.refreshExpiresAt,
        status: 'connected',
        last_error: null,
        connected_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }, { onConflict: 'account_id' })
    if (error) throw error
    return back(true)
  } catch (err) {
    return back(false, err instanceof Error ? err.message : 'Could not connect Pinterest')
  }
}
