// The store's wholesale page: trade buyers sign in, apply, and once the
// owner approves them, ask for quotes, samples and private-label packing.
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { storeFor } from '@/lib/site/public'
import { PasswordPage } from '@/components/site/password-page'
import { StoreWholesale } from '@/components/site/store-wholesale'
import { loadStoreSettings } from '@/lib/store/orders'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { checkoutLink } from '@/lib/site/public'
import { BUSINESS_TYPES } from '@/lib/store/wholesale'
import { PRESET_FONTS } from '@/lib/site/doc'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Wholesale', robots: { index: false } }

export default async function WholesalePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const [data, link] = await Promise.all([storeFor(token, null, null), checkoutLink(token)])
  if (!data || !link) notFound()
  if (data.locked) return <PasswordPage token={token} title={data.content.prefs.title || data.title} message={data.content.prefs.password_message} />
  const settings = await loadStoreSettings(supabaseAdmin(), link.accountId)
  if (!settings.customers.wholesale.on) notFound()
  const home = data.base ?? `/c/${token}`
  // What a buyer can ask a quote for: each product's options (ids, names, list price).
  const products = data.products.slice(0, 400).map((p) => ({ id: p.id, name: p.name, image: p.image, options: p.options.map((o) => ({ id: o.id, name: o.name, price: o.price })) }))
  return (
    <StoreWholesale
      token={token}
      store={data.content.prefs.title || data.title}
      home={home || '/'}
      intro={settings.customers.wholesale.intro}
      whatsapp={data.whatsapp}
      bulk={data.buyer?.bulk ?? []}
      types={[...BUSINESS_TYPES]}
      products={products}
      colors={data.doc.theme.schemes[0]}
      serif={data.doc.theme.heading_font === 'Serif' || data.doc.theme.heading_font === 'Classic' || (data.doc.theme.heading_font === 'Theme default' && PRESET_FONTS[data.doc.theme.preset].serif)}
    />
  )
}
