import { NextResponse } from 'next/server'
import { getCurrentAccount } from '@/lib/auth/account'
import { hasMinRole } from '@/lib/auth/roles'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { decrypt, encrypt } from '@/lib/whatsapp/encryption'
import { exchangeLinkedinCode, linkedinMember, linkedinOrganizations, readLinkedinState } from '@/lib/social/linkedin'
import { siteUrl } from '@/lib/social/threads'
import { appFor } from '@/lib/social/platform-apps'

/** LinkedIn sends the admin back here with ?code&state. */
export async function GET(request: Request) {
  const back = (ok: boolean, reason?: string) =>
    NextResponse.redirect(`${siteUrl()}/social?tab=settings&linkedin=${ok ? 'connected' : 'error'}${reason ? `&reason=${encodeURIComponent(reason.slice(0, 200))}` : ''}`)
  try {
    const q = new URL(request.url).searchParams
    if (q.get('error')) return back(false, q.get('error_description') || q.get('error') || 'LinkedIn sign-in was cancelled')
    const st = readLinkedinState(q.get('state') ?? '')
    const code = q.get('code') ?? ''
    if (!st || !code) return back(false, 'The sign-in link expired. Try Connect LinkedIn again.')
    const me = await getCurrentAccount().catch(() => null)
    if (!me || me.accountId !== st.accountId || !hasMinRole(me.role, 'admin')) return back(false, 'Sign in to the CRM as an admin, then try again.')

    const db = supabaseAdmin()
    const { data } = await db.from('social_linkedin').select('client_id, client_secret_encrypted, post_as').eq('account_id', st.accountId).maybeSingle()
    const app = appFor('linkedin', data?.client_id as string | null, data?.client_secret_encrypted as string | null)
    if (!app) return back(false, 'Save the LinkedIn Client ID and secret first')
    const t = await exchangeLinkedinCode(app.id, app.secret, code)
    const member = await linkedinMember(t.token)
    let org: { urn: string; name: string } | null = null
    if (/rw_organization_admin/.test(t.scopes)) {
      try {
        org = (await linkedinOrganizations(t.token))[0] ?? null
      } catch {
        /* no company Page access: post as the member */
      }
    }
    const { error } = await db
      .from('social_linkedin')
      .upsert({
        member_urn: member.urn,
        member_name: member.name,
        org_urn: org?.urn ?? null,
        org_name: org?.name ?? null,
        account_id: st.accountId,
        post_as: org ? 'organization' : 'member',
        scopes: t.scopes,
        token_encrypted: encrypt(t.token),
        refresh_encrypted: t.refresh ? encrypt(t.refresh) : null,
        token_expires_at: t.expiresAt,
        status: 'connected',
        last_error: null,
        connected_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }, { onConflict: 'account_id' })
    if (error) throw error
    return back(true)
  } catch (err) {
    return back(false, err instanceof Error ? err.message : 'Could not connect LinkedIn')
  }
}
