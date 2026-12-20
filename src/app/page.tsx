import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { Landing, type LandingPlan } from '@/components/marketing/landing'

// orchidbird.com: signed-in people go to their apps, everyone else sees the homepage.
export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: { absolute: 'OrchidBird: your business in your pocket' },
  description: 'WhatsApp inbox, leads, quotations, invoices, online store, social posts, ads and an AI assistant in one app for small businesses. 14-day free trial.',
  alternates: { canonical: 'https://orchidbird.com' },
  robots: { index: true, follow: true },
}

async function loadPlans(): Promise<LandingPlan[]> {
  try {
    const { data } = await supabaseAdmin().from('platform_plans').select('key, name, blurb, features, price_usd, active, sort').eq('active', true).order('sort')
    return (data ?? []).map((p) => ({
      key: p.key as string,
      name: p.name as string,
      blurb: (p.blurb as string | null) ?? null,
      features: Array.isArray(p.features) ? (p.features as string[]) : [],
      price_usd: p.price_usd == null ? null : Number(p.price_usd),
    }))
  } catch {
    return []
  }
}

export default async function RootPage() {
  const supabase = await createClient()
  const { data } = await supabase.auth.getUser()
  if (data.user) redirect('/home')
  return <Landing plans={await loadPlans()} />
}
