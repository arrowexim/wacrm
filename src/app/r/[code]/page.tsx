// A buyer's referral link: sends their friend to the business's form
// (or quote page) with the referral code attached.
import { notFound, redirect } from 'next/navigation'
import { supabaseAdmin } from '@/lib/automations/admin-client'

export const dynamic = 'force-dynamic'

export default async function ReferralPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params
  if (!/^[A-Za-z0-9]{6,16}$/.test(code)) notFound()
  const db = supabaseAdmin()
  const { data: ref } = await db.from('referral_codes').select('account_id').eq('code', code).maybeSingle()
  if (!ref) notFound()
  const { data: cap } = await db.from('lead_capture').select('token, enabled, quote_enabled').eq('account_id', ref.account_id).maybeSingle()
  if (!cap?.enabled) notFound()
  redirect(`/${cap.quote_enabled ? 'q' : 'f'}/${cap.token}?ref=${code}`)
}
