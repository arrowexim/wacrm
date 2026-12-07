// Public booking page: buyers book a video call or visit in the
// business's open hours. Times show in the buyer's own time zone.
import { notFound } from 'next/navigation'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { captureByToken } from '@/lib/leads/capture-data'
import { freeSlots } from '@/lib/leads/booking'
import { BookingForm } from '@/components/capture/booking-form'

export const dynamic = 'force-dynamic'

export default async function BookingPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const db = supabaseAdmin()
  const cap = await captureByToken(db, token)
  if (!cap?.booking_enabled) notFound()
  const now = new Date()
  const until = new Date(now.getTime() + (cap.booking_ahead_days + 1) * 24 * 3600 * 1000).toISOString()
  const { data: taken } = await db.from('bookings').select('starts_at').eq('account_id', cap.account_id).eq('status', 'booked').gte('starts_at', now.toISOString()).lte('starts_at', until)
  const days = freeSlots(cap, now, (taken ?? []).map((t) => t.starts_at as string))
  return <BookingForm token={token} business={cap.business} kinds={cap.booking_kinds} minutes={cap.booking_minutes} days={days} />
}
