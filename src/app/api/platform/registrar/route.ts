// The platform's domain reseller connection (Name.com). Platform owners only.
//   GET   status (never the token) and, when set up, the reseller balance
//   POST  { username?, token?, mode?, markup_pct?, min_margin_usd?, enabled? }
import { NextResponse } from 'next/server'
import { getCurrentAccount, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { isPlatformAdmin } from '@/lib/billing/billing'
import { encrypt } from '@/lib/whatsapp/encryption'
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from '@/lib/rate-limit'
import { accountBalance, hello, NamecomError } from '@/lib/domains/namecom'
import { loadRegistrar, readRegistrarRow } from '@/lib/domains/registrar'

async function admin() {
  const ctx = await getCurrentAccount()
  const { data: u } = await ctx.supabase.auth.getUser()
  return { ctx, ok: isPlatformAdmin(u.user?.email) }
}

export async function GET(request: Request) {
  try {
    const { ok } = await admin()
    if (!ok) return NextResponse.json({ error: 'Only the OrchidBird owner can see this.' }, { status: 403 })
    const db = supabaseAdmin()
    const { row, missing } = await readRegistrarRow(db)
    if (missing) return NextResponse.json({ missing: true })
    let balance: number | null = null
    let error: string | null = null
    // Only ask Name.com when asked (?check=1): every page load used to call it,
    // and Name.com rate-limits quickly after failed logins.
    const wantCheck = new URL(request.url).searchParams.get('check') === '1'
    const cfg = wantCheck ? await loadRegistrar(db, { evenIfOff: true }) : null
    if (cfg) {
      try {
        await hello(cfg)
        balance = await accountBalance(cfg).catch(() => null)
      } catch (e) {
        error = e instanceof Error ? e.message : 'Could not reach Name.com'
      }
    }
    const tok = !!row?.token_enc
    return NextResponse.json({
      username: row?.username ?? '',
      has_token: tok,
      mode: row?.mode ?? 'test',
      markup_pct: Number(row?.markup_pct ?? 30),
      min_margin_usd: Number(row?.min_margin_usd ?? 3),
      enabled: !!row?.enabled,
      balance,
      error,
    })
  } catch (err) {
    return toErrorResponse(err)
  }
}

export async function POST(request: Request) {
  try {
    const { ctx, ok } = await admin()
    if (!ok) return NextResponse.json({ error: 'Only the OrchidBird owner can change this.' }, { status: 403 })
    const limit = checkRateLimit(`registrar:${ctx.userId}`, RATE_LIMITS.adminAction)
    if (!limit.success) return rateLimitResponse(limit)
    const b = (await request.json().catch(() => null)) as Record<string, unknown> | null
    if (!b) return NextResponse.json({ error: 'Bad request.' }, { status: 400 })
    const db = supabaseAdmin()
    const { row, missing } = await readRegistrarRow(db)
    if (missing) return NextResponse.json({ error: 'Run migration 110 first.' }, { status: 409 })
    const patch: Record<string, unknown> = { id: 1, updated_at: new Date().toISOString() }
    if (typeof b.username === 'string') {
      const u = b.username.trim()
      if (u && !/^[^\s]{2,200}$/.test(u)) return NextResponse.json({ error: 'Check the Name.com username.' }, { status: 400 })
      patch.username = u || null
    }
    if (typeof b.token === 'string' && b.token.trim()) {
      const t = b.token.trim()
      if (!/^[A-Za-z0-9]{20,128}$/.test(t)) return NextResponse.json({ error: 'That does not look like a Name.com API token.' }, { status: 400 })
      patch.token_enc = encrypt(t)
    }
    if (b.mode === 'test' || b.mode === 'live') patch.mode = b.mode
    if (b.markup_pct !== undefined) {
      const n = Number(b.markup_pct)
      if (!Number.isFinite(n) || n < 0 || n > 500) return NextResponse.json({ error: 'Markup must be 0 to 500%.' }, { status: 400 })
      patch.markup_pct = n
    }
    if (b.min_margin_usd !== undefined) {
      const n = Number(b.min_margin_usd)
      if (!Number.isFinite(n) || n < 0 || n > 1000) return NextResponse.json({ error: 'Check the minimum margin.' }, { status: 400 })
      patch.min_margin_usd = n
    }
    if (typeof b.enabled === 'boolean') patch.enabled = b.enabled
    const { error } = row
      ? await db.from('platform_registrar').update(patch).eq('id', 1)
      : await db.from('platform_registrar').insert(patch)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    // Check the connection right away so a wrong token shows at once.
    const cfg = await loadRegistrar(db, { evenIfOff: true })
    let balance: number | null = null
    let check: string | null = null
    if (cfg) {
      try {
        await hello(cfg)
        // The login works; the balance is a bonus (some accounts may not see it).
        balance = await accountBalance(cfg).catch(() => null)
      } catch (e) {
        check = e instanceof NamecomError ? e.message : 'Could not reach Name.com'
      }
    }
    return NextResponse.json({ ok: true, balance, error: check })
  } catch (err) {
    return toErrorResponse(err)
  }
}
