import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { encrypt } from '@/lib/whatsapp/encryption'
import { checkRateLimit, RATE_LIMITS } from '@/lib/rate-limit'
import { PRIVACY, tiktokCreatorInfo, tiktokMediaPrefix, tiktokRedirectUri } from '@/lib/social/tiktok'
import { sharedApp } from '@/lib/social/platform-apps'
import { siteUrl } from '@/lib/social/threads'
import { tiktokFor } from '@/lib/social/service'

/** TikTok status, and the audiences the account allows. Never returns the secret or token. */
export async function GET() {
  try {
    const { accountId } = await requireRole('admin')
    const db = supabaseAdmin()
    const { data } = await db
      .from('social_tiktok')
      .select('client_key, client_secret_encrypted, display_name, post_mode, privacy_level, verify_file, status, last_error')
      .eq('account_id', accountId)
      .maybeSingle()
    let privacyOptions: string[] = []
    let username: string | null = null
    let infoError: string | null = null
    if (data?.status === 'connected') {
      try {
        const tt = await tiktokFor(db, accountId)
        if (tt) {
          const info = await tiktokCreatorInfo(tt.token)
          privacyOptions = info.privacy_level_options ?? []
          username = info.creator_username ?? null
        }
      } catch (e) {
        infoError = e instanceof Error ? e.message : 'Could not reach TikTok'
      }
    }
    return NextResponse.json({
      client_key: data?.client_key ?? '',
      has_secret: !!data?.client_secret_encrypted,
      name: data?.display_name ?? null,
      username,
      post_mode: data?.post_mode ?? 'inbox',
      privacy_level: data?.privacy_level ?? null,
      privacy_options: privacyOptions,
      verify_file: data?.verify_file ?? '',
      status: data?.status ?? 'not_connected',
      last_error: data?.last_error ?? infoError,
      redirect_uri: tiktokRedirectUri(),
      media_prefix: tiktokMediaPrefix(),
      site_prefix: `${siteUrl()}/`,
      shared_app: !!sharedApp('tiktok'),
    })
  } catch (err) {
    return toErrorResponse(err)
  }
}

/** PATCH { client_key?, client_secret?, post_mode?, privacy_level?, verify_file?, verify_content? } */
export async function PATCH(request: Request) {
  try {
    const { accountId, userId } = await requireRole('admin')
    const limit = checkRateLimit(`tiktok-app:${userId}`, RATE_LIMITS.adminAction)
    if (!limit.success) return NextResponse.json({ error: 'Too many changes, try again in a minute' }, { status: 429 })
    const b = (await request.json().catch(() => null)) as Record<string, unknown> | null
    const patch: Record<string, unknown> = { account_id: accountId, updated_at: new Date().toISOString() }
    if (typeof b?.client_key === 'string') {
      const k = b.client_key.trim()
      if (k && !/^[A-Za-z0-9]{8,40}$/.test(k)) return NextResponse.json({ error: 'That does not look like a TikTok Client key' }, { status: 400 })
      patch.client_key = k || null
    }
    if (typeof b?.client_secret === 'string' && b.client_secret.trim()) {
      const sec = b.client_secret.trim()
      if (!/^[A-Za-z0-9_-]{16,120}$/.test(sec)) return NextResponse.json({ error: 'That does not look like a TikTok Client secret' }, { status: 400 })
      patch.client_secret_encrypted = encrypt(sec)
    }
    if (b?.post_mode === 'inbox' || b?.post_mode === 'direct') patch.post_mode = b.post_mode
    if (typeof b?.privacy_level === 'string') {
      if (b.privacy_level && !(PRIVACY as readonly string[]).includes(b.privacy_level)) return NextResponse.json({ error: 'Pick an audience from the list' }, { status: 400 })
      patch.privacy_level = b.privacy_level || null
    }
    if (typeof b?.verify_file === 'string') {
      const name = b.verify_file.trim().split('/').pop() ?? ''
      const content = typeof b.verify_content === 'string' ? b.verify_content.trim() : ''
      if (name && !/^tiktok[A-Za-z0-9_-]{4,80}\.txt$/.test(name)) return NextResponse.json({ error: 'The file name should look like tiktokXXXX.txt' }, { status: 400 })
      if (name && (!content || content.length > 500)) return NextResponse.json({ error: 'Paste the text inside the file too' }, { status: 400 })
      patch.verify_file = name || null
      patch.verify_content = name ? content : null
    }
    const { error } = await supabaseAdmin().from('social_tiktok').upsert(patch, { onConflict: 'account_id' })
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
      .from('social_tiktok')
      .update({ token_encrypted: null, refresh_encrypted: null, open_id: null, display_name: null, token_expires_at: null, refresh_expires_at: null, status: 'not_connected', last_error: null, updated_at: new Date().toISOString() })
      .eq('account_id', accountId)
    if (error) throw error
    return NextResponse.json({ ok: true })
  } catch (err) {
    return toErrorResponse(err)
  }
}
