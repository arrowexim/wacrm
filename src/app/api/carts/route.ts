// Abandoned carts: the list with its numbers, the recovery flow settings,
// and "Check now" (reads the stores and sends what is due).
import { NextResponse } from 'next/server'
import { getCurrentAccount, requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from '@/lib/rate-limit'
import { newShareToken } from '@/lib/share'
import { CART_COLS, cartStats, cleanSteps, effectiveSteps, runCartRecovery, DEFAULT_EMAIL, MAX_STEPS, STEP_DELAYS } from '@/lib/leads/carts'

const SETTINGS = 'cart_enabled, cart_template, cart_language, cart_delay_hours, cart_default_dial, cart_steps, cart_min_total, cart_website'

export async function GET() {
  try {
    const { accountId } = await getCurrentAccount()
    const db = supabaseAdmin()
    const since = new Date(Date.now() - 60 * 86400_000).toISOString()
    const [carts, cap, templates, box, channels] = await Promise.all([
      db.from('cart_recoveries').select(CART_COLS).eq('account_id', accountId).gte('created_at', since).order('created_at', { ascending: false }).limit(500),
      db.from('lead_capture').select(SETTINGS).eq('account_id', accountId).maybeSingle(),
      db.from('message_templates').select('name, language, body_text').eq('account_id', accountId).eq('status', 'Approved').order('name'),
      db.from('mail_accounts').select('address').eq('account_id', accountId).order('created_at', { ascending: true }).limit(1).maybeSingle(),
      db.from('sales_channels').select('id, name, kind').eq('account_id', accountId),
    ])
    if (carts.error || cap.error) return NextResponse.json({ missing: true, carts: [], stats: cartStats([]) })
    const s = cap.data as Record<string, unknown> | null
    const rows = carts.data ?? []
    return NextResponse.json({
      carts: rows,
      stats: cartStats(rows as never),
      settings: {
        enabled: Boolean(s?.cart_enabled),
        steps: s ? effectiveSteps(s as never) : [],
        min_total: Number(s?.cart_min_total ?? 0),
        website: s?.cart_website !== false,
        default_dial: (s?.cart_default_dial as string) ?? '1',
      },
      templates: (templates.data ?? []).map((t) => ({ name: t.name, language: t.language, body: String(t.body_text ?? '').slice(0, 400) })),
      mailbox: box.data?.address ?? null,
      channels: channels.data ?? [],
      defaults: { email: DEFAULT_EMAIL, max_steps: MAX_STEPS, delays: STEP_DELAYS },
    })
  } catch (err) {
    return toErrorResponse(err)
  }
}

/** Save the flow: { enabled?, steps?, min_total?, website?, default_dial? } */
export async function PATCH(request: Request) {
  try {
    const ctx = await requireRole('admin')
    const rl = checkRateLimit(`carts:${ctx.userId}`, RATE_LIMITS.adminAction)
    if (!rl.success) return rateLimitResponse(rl)
    const b = (await request.json().catch(() => ({}))) as Record<string, unknown>
    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() }
    if (typeof b.enabled === 'boolean') patch.cart_enabled = b.enabled
    if (typeof b.website === 'boolean') patch.cart_website = b.website
    if (b.min_total !== undefined) {
      const n = Number(b.min_total)
      if (!Number.isFinite(n) || n < 0 || n > 1_000_000) return NextResponse.json({ error: 'Minimum cart value is not a number' }, { status: 400 })
      patch.cart_min_total = Math.round(n * 100) / 100
    }
    if (typeof b.default_dial === 'string') {
      if (!/^\d{1,4}$/.test(b.default_dial)) return NextResponse.json({ error: 'Country code is 1 to 4 digits' }, { status: 400 })
      patch.cart_default_dial = b.default_dial
    }
    const db = supabaseAdmin()
    if (b.steps !== undefined) {
      const steps = cleanSteps(b.steps)
      const names = steps.filter((s) => s.channel === 'whatsapp').map((s) => s.template).filter(Boolean) as string[]
      if (steps.some((s) => s.channel === 'whatsapp' && !s.template)) return NextResponse.json({ error: 'Pick a WhatsApp template for every WhatsApp step' }, { status: 400 })
      if (names.length) {
        const { data: ok } = await db.from('message_templates').select('name, language').eq('account_id', ctx.accountId).eq('status', 'Approved').in('name', names)
        const lang = new Map((ok ?? []).map((t) => [t.name as string, t.language as string]))
        const bad = names.find((n) => !lang.has(n))
        if (bad) return NextResponse.json({ error: `"${bad}" is not an approved WhatsApp template` }, { status: 400 })
        for (const s of steps) if (s.channel === 'whatsapp' && s.template) s.language = lang.get(s.template) ?? s.language
      }
      patch.cart_steps = steps
      // Keep the older single-reminder fields in step for anything that still reads them.
      const first = steps.find((s) => s.channel === 'whatsapp')
      patch.cart_template = first?.template ?? null
      patch.cart_language = first?.language ?? null
      patch.cart_delay_hours = Math.min(72, steps[0]?.delay_hours ?? 1)
    }
    const { data: cur } = await db.from('lead_capture').select('account_id').eq('account_id', ctx.accountId).maybeSingle()
    const { error } = cur
      ? await db.from('lead_capture').update(patch).eq('account_id', ctx.accountId)
      : await db.from('lead_capture').insert({ account_id: ctx.accountId, token: newShareToken(), ...patch })
    if (error) return NextResponse.json({ error: /column/.test(error.message) ? 'Run migration 113 first.' : error.message }, { status: 500 })
    return NextResponse.json({ ok: true })
  } catch (err) {
    return toErrorResponse(err)
  }
}

/** Check now: read the stores and send whatever is due. */
export async function POST() {
  try {
    const ctx = await requireRole('admin')
    const rl = checkRateLimit(`carts-run:${ctx.userId}`, RATE_LIMITS.adminAction)
    if (!rl.success) return rateLimitResponse(rl)
    const r = await runCartRecovery(supabaseAdmin(), ctx.accountId)
    return NextResponse.json({ ok: true, ...r })
  } catch (err) {
    return toErrorResponse(err)
  }
}
