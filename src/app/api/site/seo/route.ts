// SEO & GEO page data: what the health checks need, and the store's public addresses.
import { NextResponse } from 'next/server'
import { getCurrentAccount, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { loadStore } from '@/lib/site/data'

export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    const { accountId } = await getCurrentAccount()
    const db = supabaseAdmin()
    const { data: link } = await db.from('catalogue_links').select('token, enabled, title, whatsapp, store_content').eq('account_id', accountId).maybeSingle()
    const app = (process.env.NEXT_PUBLIC_APP_URL || 'https://crm.arrowexim.com').replace(/\/$/, '')
    let domain: string | null = null
    const doms = await db.from('store_domains').select('domain, is_primary, verified_at').eq('account_id', accountId)
    if (!doms.error) {
      const ok = (doms.data ?? []).filter((d) => d.verified_at)
      domain = (ok.find((d) => d.is_primary) ?? ok[0])?.domain ?? null
    }
    if (!link) return NextResponse.json({ products: 0, withDesc: 0, withImg: 0, posts: 0, domain, storeUrl: null })
    const store = await loadStore(db, { account_id: accountId, title: link.title, whatsapp: link.whatsapp, store_content: link.store_content })
    const products = store.products
    const base = domain ? `https://${domain}` : `${app}/c/${link.token}`
    return NextResponse.json(
      {
        products: products.length,
        withDesc: products.filter((p) => p.description.trim().length >= 50).length,
        withImg: products.filter((p) => p.image).length,
        posts: store.content.posts.filter((p) => p.published).length,
        domain,
        enabled: link.enabled,
        storeUrl: base,
      },
      { headers: { 'Cache-Control': 'no-store' } },
    )
  } catch (err) {
    return toErrorResponse(err)
  }
}
