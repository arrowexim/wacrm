import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { captureByToken } from '@/lib/leads/capture-data'
import { parseSubmission, saveCaptureLead } from '@/lib/leads/capture'
import { isFreeSlot } from '@/lib/leads/booking'

const hits = new Map<string, number[]>()
function limited(key: string): boolean {
  const now = Date.now()
  const recent = (hits.get(key) ?? []).filter((t) => now - t < 10 * 60_000)
  recent.push(now)
  hits.set(key, recent)
  if (hits.size > 5000) hits.clear()
  return recent.length > 6
}

/** A buyer books a call or visit. The slot must still be free. */
export async function POST(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const db = supabaseAdmin()
  const cap = await captureByToken(db, token)
  if (!cap?.booking_enabled) return NextResponse.json({ error: 'Booking is closed.' }, { status: 404 })
  const ip = (request.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'unknown'
  if (limited(`b:${token}:${ip}`)) return NextResponse.json({ error: 'Too many tries. Please wait a few minutes.' }, { status: 429 })

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
  const parsed = parseSubmission(body)
  if (!parsed.ok) return parsed.bot ? NextResponse.json({ ok: true }) : NextResponse.json({ error: parsed.error }, { status: 400 })
  const kind = typeof body?.kind === 'string' && cap.booking_kinds.includes(body.kind) ? body.kind : cap.booking_kinds[0] ?? 'Call'
  const start = typeof body?.start === 'string' ? body.start : ''
  if (!start || Number.isNaN(Date.parse(start))) return NextResponse.json({ error: 'Please pick a time.' }, { status: 400 })

  const now = new Date()
  const until = new Date(now.getTime() + (cap.booking_ahead_days + 1) * 24 * 3600 * 1000).toISOString()
  const { data: taken } = await db.from('bookings').select('starts_at').eq('account_id', cap.account_id).eq('status', 'booked').gte('starts_at', now.toISOString()).lte('starts_at', until)
  if (!isFreeSlot(cap, now, (taken ?? []).map((t) => t.starts_at as string), start)) {
    return NextResponse.json({ error: 'That time was just taken. Please pick another.' }, { status: 409 })
  }
  const startsAt = new Date(start).toISOString()
  const endsAt = new Date(new Date(start).getTime() + cap.booking_minutes * 60_000).toISOString()
  const { data: booking, error } = await db
    .from('bookings')
    .insert({
      account_id: cap.account_id,
      name: parsed.value.name,
      phone: parsed.value.phone,
      email: parsed.value.email,
      kind,
      starts_at: startsAt,
      ends_at: endsAt,
      note: parsed.value.message,
    })
    .select('id')
    .single()
  if (error) {
    if (error.code === '23505') return NextResponse.json({ error: 'That time was just taken. Please pick another.' }, { status: 409 })
    console.error('[booking] insert failed', error)
    return NextResponse.json({ error: 'Something went wrong. Please try again.' }, { status: 500 })
  }

  const when = new Intl.DateTimeFormat('en-GB', { timeZone: cap.booking_timezone, weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(startsAt))
  try {
    const r = await saveCaptureLead(db, cap, parsed.value, 'booking', undefined, {
      summary: `${kind} booked for ${when} (${cap.booking_timezone})`,
      booking: { id: booking.id, kind, starts_at: startsAt },
    })
    await db.from('bookings').update({ lead_id: r.leadId }).eq('id', booking.id)
    await db.from('tasks').insert({
      account_id: cap.account_id,
      lead_id: r.leadId,
      title: `${kind} with ${parsed.value.name}`,
      notes: [parsed.value.phone, parsed.value.email, parsed.value.message].filter(Boolean).join('\n') || null,
      due_at: startsAt,
      priority: 'high',
      source: 'booking',
    })
  } catch (err) {
    console.error('[booking] lead failed', err)
  }
  return NextResponse.json({ ok: true, id: booking.id, starts_at: startsAt, ends_at: endsAt, kind, business: cap.business })
}
