import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { decrypt, encrypt } from '@/lib/whatsapp/encryption'
import { checkRateLimit, RATE_LIMITS } from '@/lib/rate-limit'
import { googleAccessToken, googleLocations, googleRedirectUri, type GbpLocation } from '@/lib/social/google-business'
import { appFor, sharedApp } from '@/lib/social/platform-apps'

async function locationsFor(row: { client_id: string | null; client_secret_encrypted: string | null; refresh_encrypted: string }): Promise<GbpLocation[]> {
  const app = appFor('google', row.client_id, row.client_secret_encrypted)
  if (!app) throw new Error('No Google app set up')
  const token = await googleAccessToken(app.id, app.secret, decrypt(row.refresh_encrypted))
  return googleLocations(token)
}

/** Google Business status, and its locations when connected. Never returns secrets. */
export async function GET() {
  try {
    const { accountId } = await requireRole('admin')
    const { data } = await supabaseAdmin()
      .from('social_google')
      .select('client_id, client_secret_encrypted, refresh_encrypted, email, location_name, location_title, default_link, status, last_error')
      .eq('account_id', accountId)
      .maybeSingle()
    let locations: GbpLocation[] = []
    let locError: string | null = null
    if (data?.status === 'connected' && data.refresh_encrypted) {
      try {
        locations = await locationsFor(data as never)
      } catch (e) {
        locError = e instanceof Error ? e.message : 'Could not load locations'
      }
    }
    return NextResponse.json({
      client_id: data?.client_id ?? '',
      has_secret: !!data?.client_secret_encrypted,
      email: data?.email ?? null,
      location_name: data?.location_name ?? null,
      location_title: data?.location_title ?? null,
      default_link: data?.default_link ?? '',
      status: data?.status ?? 'not_connected',
      last_error: data?.last_error ?? locError,
      locations,
      redirect_uri: googleRedirectUri(),
      shared_app: !!sharedApp('google'),
    })
  } catch (err) {
    return toErrorResponse(err)
  }
}

/** PATCH { client_id?, client_secret?, location_name?, default_link? } */
export async function PATCH(request: Request) {
  try {
    const { accountId, userId } = await requireRole('admin')
    const limit = checkRateLimit(`google-gbp:${userId}`, RATE_LIMITS.adminAction)
    if (!limit.success) return NextResponse.json({ error: 'Too many changes, try again in a minute' }, { status: 429 })
    const b = (await request.json().catch(() => null)) as Record<string, unknown> | null
    const db = supabaseAdmin()
    const patch: Record<string, unknown> = { account_id: accountId, updated_at: new Date().toISOString() }
    if (typeof b?.client_id === 'string') {
      const id = b.client_id.trim()
      if (id && !/^[\w.-]+\.apps\.googleusercontent\.com$/.test(id)) return NextResponse.json({ error: 'The Client ID ends with .apps.googleusercontent.com' }, { status: 400 })
      patch.client_id = id || null
    }
    if (typeof b?.client_secret === 'string' && b.client_secret.trim()) {
      const sec = b.client_secret.trim()
      if (!/^[\w-]{20,80}$/.test(sec)) return NextResponse.json({ error: 'That does not look like a Google client secret' }, { status: 400 })
      patch.client_secret_encrypted = encrypt(sec)
    }
    if (typeof b?.default_link === 'string') {
      const l = b.default_link.trim()
      if (l && !/^https:\/\/\S+$/.test(l)) return NextResponse.json({ error: 'The link must start with https://' }, { status: 400 })
      patch.default_link = l || null
    }
    if (typeof b?.location_name === 'string') {
      const { data } = await db.from('social_google').select('client_id, client_secret_encrypted, refresh_encrypted').eq('account_id', accountId).maybeSingle()
      if (!data?.refresh_encrypted) return NextResponse.json({ error: 'Connect Google first' }, { status: 400 })
      const loc = (await locationsFor(data as never)).find((l) => l.name === b.location_name)
      if (!loc) return NextResponse.json({ error: 'Pick a location from the list' }, { status: 400 })
      patch.gbp_account = loc.account
      patch.location_name = loc.name
      patch.location_title = loc.title
    }
    const { error } = await db.from('social_google').upsert(patch, { onConflict: 'account_id' })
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
      .from('social_google')
      .update({ refresh_encrypted: null, email: null, status: 'not_connected', last_error: null, updated_at: new Date().toISOString() })
      .eq('account_id', accountId)
    if (error) throw error
    return NextResponse.json({ ok: true })
  } catch (err) {
    return toErrorResponse(err)
  }
}
