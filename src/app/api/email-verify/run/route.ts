import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { checkRateLimit, rateLimitResponse } from '@/lib/rate-limit'
import { decrypt } from '@/lib/whatsapp/encryption'
import { VerifierError } from '@/lib/email-verify/millionverifier'
import { mapLimit, verifyEmail } from '@/lib/email-verify/verify'

export const runtime = 'nodejs'
export const maxDuration = 120

const BATCH = 50
const CONCURRENCY = 5
const STALE_DAYS = 90

/**
 * POST /api/email-verify/run  (admin+)
 * Body: { mode?: 'unchecked' | 'stale' | 'all', contact_ids?: string[] }
 *
 * Verifies one batch of contacts and saves each result as it lands.
 * The settings panel calls this repeatedly until `remaining` is 0, so a
 * long list never hits a request timeout. Stops early (stopped: 'auth'
 * or 'credits') when MillionVerifier rejects the key or runs out of
 * credits, rather than marking every remaining contact "unknown".
 */
export async function POST(request: Request) {
  try {
    const { supabase, accountId, userId } = await requireRole('admin')

    const limit = checkRateLimit(`email-verify-run:${userId}`, { limit: 60, windowMs: 60_000 })
    if (!limit.success) return rateLimitResponse(limit)

    const body = (await request.json().catch(() => ({}))) as {
      mode?: string
      contact_ids?: unknown
      limit?: unknown
    }
    // Optional smaller batch, e.g. a 20-contact test run.
    const reqLimit = Number(body.limit)
    const batchSize =
      Number.isFinite(reqLimit) && reqLimit >= 1 ? Math.min(BATCH, Math.floor(reqLimit)) : BATCH
    const mode = body.mode === 'stale' || body.mode === 'all' ? body.mode : 'unchecked'
    const ids = Array.isArray(body.contact_ids)
      ? body.contact_ids.filter((v): v is string => typeof v === 'string').slice(0, 500)
      : null

    const { data: cfg } = await supabase
      .from('email_verifier_configs')
      .select('api_key, is_active')
      .eq('account_id', accountId)
      .maybeSingle()
    if (!cfg?.api_key) {
      return NextResponse.json(
        { error: 'Add your MillionVerifier API key in Settings → Email verification first.' },
        { status: 400 },
      )
    }
    if (!cfg.is_active) {
      return NextResponse.json({ error: 'Email verification is switched off.' }, { status: 400 })
    }

    let apiKey: string
    try {
      apiKey = decrypt(cfg.api_key)
    } catch {
      return NextResponse.json({ error: 'Re-enter your MillionVerifier API key.' }, { status: 400 })
    }

    const staleBefore = new Date(Date.now() - STALE_DAYS * 86_400_000).toISOString()
    // `since` is when the whole run began (the panel sends the same value
    // on every batch call); `email_verified_at < since` keeps an "all" run
    // from re-picking rows it already did in this pass.
    const sinceRaw = typeof (body as { since?: unknown }).since === 'string'
      ? Date.parse((body as { since: string }).since)
      : NaN
    const startedAt = new Date(Number.isFinite(sinceRaw) ? sinceRaw : Date.now()).toISOString()

    const scoped = (q: ReturnType<typeof contactsQuery>) => {
      if (ids) return q.in('id', ids).or(`email_verified_at.is.null,email_verified_at.lt.${startedAt}`)
      if (mode === 'stale') return q.or(`email_status.is.null,email_verified_at.lt.${staleBefore}`)
      if (mode === 'all') return q.or(`email_verified_at.is.null,email_verified_at.lt.${startedAt}`)
      return q.is('email_status', null)
    }
    function contactsQuery(select: string, head = false) {
      return supabase
        .from('contacts')
        .select(select, head ? { count: 'exact', head: true } : undefined)
        .eq('account_id', accountId)
        .not('email', 'is', null)
        .neq('email', '')
    }

    const { data: rows, error } = await scoped(contactsQuery('id, email'))
      .order('created_at', { ascending: true })
      .limit(batchSize)
    if (error) {
      console.error('[email-verify/run] fetch error:', error)
      return NextResponse.json({ error: 'Could not load contacts.' }, { status: 500 })
    }

    const batch = (rows ?? []) as unknown as { id: string; email: string }[]
    const counts = { valid: 0, invalid: 0, catch_all: 0, risky: 0, unknown: 0 }
    let paid = 0
    let processed = 0
    let stopped: 'auth' | 'credits' | null = null
    let stopMessage: string | null = null

    try {
      await mapLimit(batch, CONCURRENCY, async (row) => {
        const out = await verifyEmail(row.email, apiKey)
        const { error: upErr } = await supabase
          .from('contacts')
          .update({
            email_status: out.status,
            email_check_reason: out.reason,
            email_suggestion: out.suggestion,
            email_verified_at: new Date().toISOString(),
          })
          .eq('id', row.id)
          .eq('account_id', accountId)
        if (upErr) {
          console.error('[email-verify/run] update error:', upErr)
          return
        }
        counts[out.status] += 1
        if (out.paid) paid += 1
        processed += 1
      })
    } catch (err) {
      if (err instanceof VerifierError && (err.kind === 'auth' || err.kind === 'credits')) {
        stopped = err.kind
        stopMessage = err.message
      } else {
        throw err
      }
    }

    // Single-pass modes: when nothing more matches, we're done.
    let remaining = 0
    if (!stopped) {
      const { count } = await scoped(contactsQuery('id', true))
      remaining = count ?? 0
    }

    return NextResponse.json({
      processed,
      paid_checks: paid,
      counts,
      remaining,
      stopped,
      message: stopMessage,
    })
  } catch (err) {
    return toErrorResponse(err)
  }
}
