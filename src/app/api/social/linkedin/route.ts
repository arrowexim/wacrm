import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { encrypt } from '@/lib/whatsapp/encryption'
import { checkRateLimit, RATE_LIMITS } from '@/lib/rate-limit'
import { linkedinRedirectUri } from '@/lib/social/linkedin'
import { sharedApp } from '@/lib/social/platform-apps'

/** LinkedIn connection status. Never returns the secret or token. */
export async function GET() {
  try {
    const { accountId } = await requireRole('admin')
    const { data } = await supabaseAdmin()
      .from('social_linkedin')
      .select('client_id, client_secret_encrypted, member_name, org_urn, org_name, post_as, scopes, status, token_expires_at, last_error')
      .eq('account_id', accountId)
      .maybeSingle()
    return NextResponse.json({
      client_id: data?.client_id ?? '',
      has_secret: !!data?.client_secret_encrypted,
      member_name: data?.member_name ?? null,
      org_urn: data?.org_urn ?? null,
      org_name: data?.org_name ?? null,
      post_as: data?.post_as ?? 'member',
      can_post_as_org: /w_organization_social/.test(String(data?.scopes ?? '')),
      status: data?.status ?? 'not_connected',
      token_expires_at: data?.token_expires_at ?? null,
      last_error: data?.last_error ?? null,
      redirect_uri: linkedinRedirectUri(),
      shared_app: !!sharedApp('linkedin'),
    })
  } catch (err) {
    return toErrorResponse(err)
  }
}

/** PATCH { client_id?, client_secret?, post_as? } */
export async function PATCH(request: Request) {
  try {
    const { accountId, userId } = await requireRole('admin')
    const limit = checkRateLimit(`linkedin-app:${userId}`, RATE_LIMITS.adminAction)
    if (!limit.success) return NextResponse.json({ error: 'Too many changes, try again in a minute' }, { status: 429 })
    const b = (await request.json().catch(() => null)) as { client_id?: unknown; client_secret?: unknown; post_as?: unknown } | null
    const patch: Record<string, unknown> = { account_id: accountId, updated_at: new Date().toISOString() }
    if (typeof b?.client_id === 'string') {
      const id = b.client_id.trim()
      if (id && !/^[A-Za-z0-9]{8,40}$/.test(id)) return NextResponse.json({ error: 'That does not look like a LinkedIn Client ID' }, { status: 400 })
      patch.client_id = id || null
    }
    if (typeof b?.client_secret === 'string' && b.client_secret.trim()) {
      const sec = b.client_secret.trim()
      if (!/^[A-Za-z0-9._=+-]{10,120}$/.test(sec)) return NextResponse.json({ error: 'That does not look like a LinkedIn Client Secret' }, { status: 400 })
      patch.client_secret_encrypted = encrypt(sec)
    }
    if (b?.post_as === 'member' || b?.post_as === 'organization') patch.post_as = b.post_as
    const { error } = await supabaseAdmin().from('social_linkedin').upsert(patch, { onConflict: 'account_id' })
    if (error) throw error
    return NextResponse.json({ ok: true })
  } catch (err) {
    return toErrorResponse(err)
  }
}

/** Disconnect (keeps the Client ID and secret). */
export async function DELETE() {
  try {
    const { accountId } = await requireRole('admin')
    const { error } = await supabaseAdmin()
      .from('social_linkedin')
      .update({ token_encrypted: null, refresh_encrypted: null, member_urn: null, member_name: null, org_urn: null, org_name: null, scopes: null, token_expires_at: null, status: 'not_connected', last_error: null, updated_at: new Date().toISOString() })
      .eq('account_id', accountId)
    if (error) throw error
    return NextResponse.json({ ok: true })
  } catch (err) {
    return toErrorResponse(err)
  }
}
