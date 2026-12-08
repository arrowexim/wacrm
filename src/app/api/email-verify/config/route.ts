import { NextResponse } from 'next/server'
import {
  getCurrentAccount,
  requireRole,
  toErrorResponse,
} from '@/lib/auth/account'
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from '@/lib/rate-limit'
import { encrypt, decrypt } from '@/lib/whatsapp/encryption'
import { mvCredits, VerifierError } from '@/lib/email-verify/millionverifier'

export const runtime = 'nodejs'

/**
 * GET /api/email-verify/config
 *
 * Whether a MillionVerifier key is saved, its live credit balance, and
 * the contact counts per email status. The key itself is never returned.
 */
export async function GET() {
  try {
    const { supabase, accountId } = await getCurrentAccount()

    const { data, error } = await supabase
      .from('email_verifier_configs')
      .select('provider, is_active, api_key, updated_at')
      .eq('account_id', accountId)
      .maybeSingle()
    if (error) {
      console.error('[email-verify/config GET] fetch error:', error)
      return NextResponse.json({ error: 'Could not load verifier settings.' }, { status: 500 })
    }

    const counts = await statusCounts(supabase, accountId)

    if (!data) return NextResponse.json({ configured: false, counts })

    let credits: Awaited<ReturnType<typeof mvCredits>> | null = null
    let creditsError: string | null = null
    try {
      credits = await mvCredits(decrypt(data.api_key))
    } catch (err) {
      creditsError = err instanceof VerifierError ? err.message : 'Could not read credits.'
    }

    return NextResponse.json({
      configured: true,
      has_key: !!data.api_key,
      provider: data.provider,
      is_active: data.is_active,
      updated_at: data.updated_at,
      credits,
      credits_error: creditsError,
      counts,
    })
  } catch (err) {
    return toErrorResponse(err)
  }
}

/**
 * POST /api/email-verify/config  (admin+)
 * Body: { api_key?: string, is_active?: boolean }
 *
 * A new key is checked against MillionVerifier's credits endpoint
 * before it is stored, AES-256-GCM-encrypted.
 */
export async function POST(request: Request) {
  try {
    const { supabase, accountId, userId } = await requireRole('admin')

    const limit = checkRateLimit(`email-verify-config:${userId}`, RATE_LIMITS.adminAction)
    if (!limit.success) return rateLimitResponse(limit)

    const body = await request.json().catch(() => null)
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid request.' }, { status: 400 })
    }
    const rawKey = typeof body.api_key === 'string' ? body.api_key.trim() : ''
    const isActive = body.is_active === undefined ? true : body.is_active === true

    const { data: existing } = await supabase
      .from('email_verifier_configs')
      .select('id')
      .eq('account_id', accountId)
      .maybeSingle()

    if (!rawKey && !existing) {
      return NextResponse.json({ error: 'Paste your MillionVerifier API key.' }, { status: 400 })
    }

    let credits = null
    if (rawKey) {
      try {
        credits = await mvCredits(rawKey)
      } catch (err) {
        const message =
          err instanceof VerifierError ? err.message : 'Could not check the key with MillionVerifier.'
        return NextResponse.json({ error: message }, { status: 400 })
      }
    }

    const patch: Record<string, unknown> = { is_active: isActive, provider: 'millionverifier' }
    if (rawKey) patch.api_key = encrypt(rawKey)

    const { error } = existing
      ? await supabase.from('email_verifier_configs').update(patch).eq('account_id', accountId)
      : await supabase
          .from('email_verifier_configs')
          .insert({ ...patch, account_id: accountId, created_by: userId })
    if (error) {
      console.error('[email-verify/config POST] save error:', error)
      return NextResponse.json({ error: 'Could not save verifier settings.' }, { status: 500 })
    }

    return NextResponse.json({ ok: true, credits })
  } catch (err) {
    return toErrorResponse(err)
  }
}

/** DELETE /api/email-verify/config (admin+) — remove the saved key. */
export async function DELETE() {
  try {
    const { supabase, accountId } = await requireRole('admin')
    const { error } = await supabase
      .from('email_verifier_configs')
      .delete()
      .eq('account_id', accountId)
    if (error) {
      console.error('[email-verify/config DELETE] error:', error)
      return NextResponse.json({ error: 'Could not remove the key.' }, { status: 500 })
    }
    return NextResponse.json({ ok: true })
  } catch (err) {
    return toErrorResponse(err)
  }
}

type Supa = Awaited<ReturnType<typeof getCurrentAccount>>['supabase']

async function statusCounts(supabase: Supa, accountId: string) {
  const base = () =>
    supabase
      .from('contacts')
      .select('id', { count: 'exact', head: true })
      .eq('account_id', accountId)
      .not('email', 'is', null)
      .neq('email', '')

  const [total, unchecked, valid, invalid, catchAll, risky, unknown] = await Promise.all([
    base(),
    base().is('email_status', null),
    base().eq('email_status', 'valid'),
    base().eq('email_status', 'invalid'),
    base().eq('email_status', 'catch_all'),
    base().eq('email_status', 'risky'),
    base().eq('email_status', 'unknown'),
  ])
  return {
    with_email: total.count ?? 0,
    unchecked: unchecked.count ?? 0,
    valid: valid.count ?? 0,
    invalid: invalid.count ?? 0,
    catch_all: catchAll.count ?? 0,
    risky: risky.count ?? 0,
    unknown: unknown.count ?? 0,
  }
}
