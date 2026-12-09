import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { encrypt } from '@/lib/whatsapp/encryption'
import { checkRateLimit, RATE_LIMITS } from '@/lib/rate-limit'
import { threadsMetaCallbackUrl, threadsRedirectUri } from '@/lib/social/threads'
import { sharedApp } from '@/lib/social/platform-apps'

/** Threads connection status. Never returns the secret or token. */
export async function GET() {
  try {
    const { accountId } = await requireRole('admin')
    const { data } = await supabaseAdmin()
      .from('social_threads')
      .select('app_id, app_secret_encrypted, username, status, token_expires_at, last_error, connected_at')
      .eq('account_id', accountId)
      .maybeSingle()
    return NextResponse.json({
      app_id: data?.app_id ?? '',
      has_secret: !!data?.app_secret_encrypted,
      username: data?.username ?? null,
      status: data?.status ?? 'not_connected',
      token_expires_at: data?.token_expires_at ?? null,
      last_error: data?.last_error ?? null,
      redirect_uri: threadsRedirectUri(),
      meta_callback_url: threadsMetaCallbackUrl(),
      shared_app: !!sharedApp('threads'),
    })
  } catch (err) {
    return toErrorResponse(err)
  }
}

/** PATCH { app_id?, app_secret? } — the Threads app ID and secret. */
export async function PATCH(request: Request) {
  try {
    const { accountId, userId } = await requireRole('admin')
    const limit = checkRateLimit(`threads-app:${userId}`, RATE_LIMITS.adminAction)
    if (!limit.success) return NextResponse.json({ error: 'Too many changes, try again in a minute' }, { status: 429 })
    const b = (await request.json().catch(() => null)) as { app_id?: unknown; app_secret?: unknown } | null
    const patch: Record<string, unknown> = { account_id: accountId, updated_at: new Date().toISOString() }
    if (typeof b?.app_id === 'string') {
      const id = b.app_id.trim()
      if (id && !/^\d{6,20}$/.test(id)) return NextResponse.json({ error: 'The Threads App ID is a number' }, { status: 400 })
      patch.app_id = id || null
    }
    if (typeof b?.app_secret === 'string' && b.app_secret.trim()) {
      const sec = b.app_secret.trim()
      if (!/^[0-9a-f]{20,64}$/i.test(sec)) return NextResponse.json({ error: 'That does not look like a Threads app secret' }, { status: 400 })
      patch.app_secret_encrypted = encrypt(sec)
    }
    const { error } = await supabaseAdmin().from('social_threads').upsert(patch, { onConflict: 'account_id' })
    if (error) throw error
    return NextResponse.json({ ok: true })
  } catch (err) {
    return toErrorResponse(err)
  }
}

/** Disconnect Threads (keeps the app ID and secret). */
export async function DELETE() {
  try {
    const { accountId } = await requireRole('admin')
    const { error } = await supabaseAdmin()
      .from('social_threads')
      .update({ token_encrypted: null, threads_user_id: null, username: null, token_expires_at: null, status: 'not_connected', last_error: null, updated_at: new Date().toISOString() })
      .eq('account_id', accountId)
    if (error) throw error
    return NextResponse.json({ ok: true })
  } catch (err) {
    return toErrorResponse(err)
  }
}
