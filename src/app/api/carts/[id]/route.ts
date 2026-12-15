// One abandoned cart: stop or resume its flow, mark it recovered or lost,
// or send a message now ({ send: 'whatsapp' | 'email', step? }).
import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from '@/lib/rate-limit'
import { addCartEvent, CART_COLS, deliverStep, dueAt, effectiveSteps, DEFAULT_EMAIL, type CartRow, type CartStep } from '@/lib/leads/carts'

async function load(id: string, accountId: string) {
  const db = supabaseAdmin()
  const { data } = await db.from('cart_recoveries').select(CART_COLS).eq('id', id).eq('account_id', accountId).maybeSingle()
  return { db, row: data as CartRow | null }
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireRole('agent')
    const { id } = await params
    const { action } = (await request.json().catch(() => ({}))) as { action?: string }
    const { db, row } = await load(id, ctx.accountId)
    if (!row) return NextResponse.json({ error: 'Cart not found' }, { status: 404 })
    const now = new Date().toISOString()
    let patch: Record<string, unknown>
    if (action === 'stop') {
      patch = { status: 'stopped', next_at: null, events: addCartEvent(row, { kind: 'stopped' }) }
    } else if (action === 'resume') {
      const { data: cap } = await db.from('lead_capture').select('cart_steps, cart_template, cart_language, cart_delay_hours').eq('account_id', ctx.accountId).maybeSingle()
      const steps = cap ? effectiveSteps(cap as never) : []
      const next = steps[row.step] ? dueAt(row.cart_at ?? row.created_at, steps[row.step]) : null
      const at = next && next < now ? now : next
      patch = { status: row.last_sent_at ? 'reminded' : 'open', next_at: at, events: addCartEvent(row, { kind: 'resumed' }) }
    } else if (action === 'recovered') {
      patch = { status: 'recovered', next_at: null, recovered_at: now, recovered_total: row.total, events: addCartEvent(row, { kind: 'recovered', text: 'Marked by hand' }) }
      if (row.lead_id) await db.from('leads').update({ status: 'won', next_followup_at: null }).eq('id', row.lead_id).not('status', 'in', '(won,lost)')
    } else if (action === 'lost') {
      patch = { status: 'lost', next_at: null, events: addCartEvent(row, { kind: 'lost', text: 'Marked by hand' }) }
    } else return NextResponse.json({ error: 'Unknown action' }, { status: 400 })
    const { error } = await db.from('cart_recoveries').update({ ...patch, updated_at: now }).eq('id', id)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ ok: true })
  } catch (err) {
    return toErrorResponse(err)
  }
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireRole('agent')
    const rl = checkRateLimit(`cart-send:${ctx.userId}`, RATE_LIMITS.adminAction)
    if (!rl.success) return rateLimitResponse(rl)
    const { id } = await params
    const b = (await request.json().catch(() => ({}))) as { send?: string }
    const channel = b.send === 'email' ? 'email' : b.send === 'whatsapp' ? 'whatsapp' : null
    if (!channel) return NextResponse.json({ error: 'Choose WhatsApp or email' }, { status: 400 })
    const { db, row } = await load(id, ctx.accountId)
    if (!row) return NextResponse.json({ error: 'Cart not found' }, { status: 404 })
    if (row.status === 'recovered') return NextResponse.json({ error: 'This cart is already paid' }, { status: 400 })
    const { data: cap } = await db.from('lead_capture').select('cart_steps, cart_template, cart_language, cart_delay_hours').eq('account_id', ctx.accountId).maybeSingle()
    const steps = cap ? effectiveSteps(cap as never) : []
    // The flow's own message for this channel: the current step if it matches, else the first of that kind.
    const step: CartStep =
      (steps[row.step]?.channel === channel ? steps[row.step] : steps.find((s) => s.channel === channel)) ??
      { delay_hours: 0, channel, template: null, language: null, subject: DEFAULT_EMAIL.subject, body: DEFAULT_EMAIL.body, code: '' }
    try {
      await deliverStep(db, row, step)
    } catch (err) {
      return NextResponse.json({ error: err instanceof Error ? err.message : String(err) }, { status: 400 })
    }
    const now = new Date().toISOString()
    await db
      .from('cart_recoveries')
      .update({ status: 'reminded', last_sent_at: now, error: null, updated_at: now, events: addCartEvent(row, { kind: 'sent', channel, text: 'Sent by hand' }) })
      .eq('id', id)
    return NextResponse.json({ ok: true })
  } catch (err) {
    return toErrorResponse(err)
  }
}
