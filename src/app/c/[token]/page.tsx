// Public website / catalogue: the account's themed storefront, from one
// link the business shares. Shows nothing unless the link is on.

import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { isShareToken } from '@/lib/share'
import { loadStore } from '@/lib/site/data'
import { Storefront } from '@/components/site/storefront'

export const dynamic = 'force-dynamic'

type Link = { account_id: string; enabled: boolean; title: string | null; note: string | null; whatsapp: string | null; site?: unknown }

async function readLink(token: string): Promise<Link | null> {
  if (!isShareToken(token)) return null
  const db = supabaseAdmin()
  const full = await db.from('catalogue_links').select('account_id, enabled, title, note, whatsapp, site').eq('token', token).maybeSingle()
  // Before migration 101 there is no site column: show the default theme.
  if (full.error) {
    const { data } = await db.from('catalogue_links').select('account_id, enabled, title, note, whatsapp').eq('token', token).maybeSingle()
    return (data as Link | null) ?? null
  }
  return (full.data as Link | null) ?? null
}

export async function generateMetadata({ params }: { params: Promise<{ token: string }> }): Promise<Metadata> {
  const { token } = await params
  const link = await readLink(token)
  if (!link?.enabled) return { title: 'Catalogue' }
  const site = (link.site ?? {}) as { headline?: string; tagline?: string }
  return {
    title: site.headline || link.title || 'Catalogue',
    description: site.tagline || link.note || undefined,
    robots: { index: false },
  }
}

export default async function CataloguePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const link = await readLink(token)
  if (!link?.enabled) notFound()
  const data = await loadStore(supabaseAdmin(), link)
  return <Storefront data={data} />
}
