import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { ALERT_KINDS, DEFAULT_PREFS, isAlertKind, roleGets } from '@/lib/notifications/alert-rules'
import { pushConfigured } from '@/lib/notifications/fcm'

const COLS = 'muted_kinds, silent_kinds, push_enabled, quiet_enabled, quiet_start, quiet_end, quiet_allow_urgent, timezone'

export async function GET() {
  try {
    const ctx = await requireRole('viewer')
    const db = supabaseAdmin()
    const [{ data: prefs }, { data: devices }] = await Promise.all([
      db.from('notification_prefs').select(COLS).eq('account_id', ctx.accountId).eq('user_id', ctx.userId).maybeSingle(),
      db.from('push_devices').select('id, platform, label, last_seen_at').eq('account_id', ctx.accountId).eq('user_id', ctx.userId).order('last_seen_at', { ascending: false }),
    ])
    return NextResponse.json({
      prefs: { ...DEFAULT_PREFS, ...(prefs ?? {}) },
      kinds: ALERT_KINDS.map((k) => ({ ...k, forRole: roleGets(ctx.role, k.id) })),
      devices: devices ?? [],
      push_ready: pushConfigured(),
    })
  } catch (err) {
    return toErrorResponse(err)
  }
}

const kinds = (v: unknown) => (Array.isArray(v) ? [...new Set(v.filter(isAlertKind))] : [])
const minutes = (v: unknown, d: number) => (Number.isInteger(v) && (v as number) >= 0 && (v as number) < 1440 ? (v as number) : d)
const validTz = (tz: unknown) => {
  if (typeof tz !== 'string' || !tz) return DEFAULT_PREFS.timezone
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz })
    return tz
  } catch {
    return DEFAULT_PREFS.timezone
  }
}

export async function PUT(request: Request) {
  try {
    const ctx = await requireRole('viewer')
    const b = await request.json().catch(() => null)
    if (!b || typeof b !== 'object') return NextResponse.json({ error: 'Bad request' }, { status: 400 })
    const row = {
      account_id: ctx.accountId,
      user_id: ctx.userId,
      muted_kinds: kinds(b.muted_kinds),
      silent_kinds: kinds(b.silent_kinds),
      push_enabled: b.push_enabled !== false,
      quiet_enabled: b.quiet_enabled === true,
      quiet_start: minutes(b.quiet_start, DEFAULT_PREFS.quiet_start),
      quiet_end: minutes(b.quiet_end, DEFAULT_PREFS.quiet_end),
      quiet_allow_urgent: b.quiet_allow_urgent !== false,
      timezone: validTz(b.timezone),
      updated_at: new Date().toISOString(),
    }
    const { error } = await supabaseAdmin().from('notification_prefs').upsert(row, { onConflict: 'account_id,user_id' })
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ ok: true })
  } catch (err) {
    return toErrorResponse(err)
  }
}
