import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { encrypt } from '@/lib/whatsapp/encryption'
import { checkRateLimit, RATE_LIMITS } from '@/lib/rate-limit'
import { YT_PRIVACY, youtubeRedirectUri } from '@/lib/social/youtube'
import { youtubeApp } from '@/lib/social/service'

/** YouTube status. Never returns the secret or token. */
export async function GET() {
  try {
    const { accountId } = await requireRole('admin')
    const db = supabaseAdmin()
    const { data } = await db
      .from('social_youtube')
      .select('client_id, client_secret_encrypted, email, channel_id, channel_title, privacy, status, last_error')
      .eq('account_id', accountId)
      .maybeSingle()
    const app = await youtubeApp(db, accountId, data)
    return NextResponse.json({
      client_id: data?.client_id ?? '',
      has_secret: !!data?.client_secret_encrypted,
      has_key: !!app,
      key_from: data?.client_id && data?.client_secret_encrypted ? 'own' : app?.shared ? 'shared' : app ? 'google' : null,
      email: data?.email ?? null,
      channel: data?.channel_title ?? null,
      channel_id: data?.channel_id ?? null,
      privacy: data?.privacy ?? 'public',
      status: data?.status ?? 'not_connected',
      last_error: data?.last_error ?? null,
      redirect_uri: youtubeRedirectUri(),
    })
  } catch (err) {
    return toErrorResponse(err)
  }
}

/** PATCH { client_id?, client_secret?, privacy? } */
export async function PATCH(request: Request) {
  try {
    const { accountId, userId } = await requireRole('admin')
    if (!checkRateLimit(`youtube:${userId}`, RATE_LIMITS.adminAction).success) return NextResponse.json({ error: 'Too many changes, try again in a minute' }, { status: 429 })
    const b = (await request.json().catch(() => null)) as Record<string, unknown> | null
    const patch: Record<string, unknown> = { account_id: accountId, updated_at: new Date().toISOString() }
    if (typeof b?.client_id === 'string') {
      const id = b.client_id.trim()
      if (id && !/^[\w.-]+\.apps\.googleusercontent\.com$/.test(id)) return NextResponse.json({ error: 'That does not look like a Google Client ID (…apps.googleusercontent.com)' }, { status: 400 })
      patch.client_id = id || null
    }
    if (typeof b?.client_secret === 'string' && b.client_secret.trim()) {
      const sec = b.client_secret.trim()
      if (!/^[\w-]{10,100}$/.test(sec)) return NextResponse.json({ error: 'That does not look like a Google Client secret' }, { status: 400 })
      patch.client_secret_encrypted = encrypt(sec)
    }
    if (typeof b?.privacy === 'string') {
      if (!(YT_PRIVACY as readonly string[]).includes(b.privacy)) return NextResponse.json({ error: 'Pick public, unlisted or private' }, { status: 400 })
      patch.privacy = b.privacy
    }
    const { error } = await supabaseAdmin().from('social_youtube').upsert(patch, { onConflict: 'account_id' })
    if (error) throw error
    return NextResponse.json({ ok: true })
  } catch (err) {
    return toErrorResponse(err)
  }
}

export async function DELETE() {
  try {
    const { accountId } = await requireRole('admin')
    const { error } = await supabaseAdmin()
      .from('social_youtube')
      .update({ refresh_encrypted: null, channel_id: null, channel_title: null, email: null, status: 'not_connected', last_error: null, updated_at: new Date().toISOString() })
      .eq('account_id', accountId)
    if (error) throw error
    return NextResponse.json({ ok: true })
  } catch (err) {
    return toErrorResponse(err)
  }
}
