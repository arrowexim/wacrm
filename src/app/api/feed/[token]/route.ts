import { supabaseAdmin } from '@/lib/automations/admin-client'
import { loadFeed } from '@/lib/channels/feed-data'
import { feedReader, feedXml } from '@/lib/channels/product-feed'
import { isShareToken } from '@/lib/share'

/**
 * Public product feed for Google Merchant Center and Meta Commerce
 * Manager. The long random token in the address is the only key.
 */
export async function GET(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token: raw } = await params
  const token = raw.replace(/\.xml$/, '')
  if (!isShareToken(token)) return new Response('Not found', { status: 404 })
  const db = supabaseAdmin()
  const { data: feed } = await db
    .from('product_feeds')
    .select('account_id, enabled, brand, last_read_at')
    .eq('token', token)
    .maybeSingle()
  if (!feed?.enabled) return new Response('Not found', { status: 404 })
  const { data: acc } = await db.from('accounts').select('name').eq('id', feed.account_id).maybeSingle()
  const brand = (feed.brand as string | null)?.trim() || (acc?.name as string | undefined) || 'Store'
  try {
    const built = await loadFeed(db, feed.account_id as string, brand)
    const reader = feedReader(request.headers.get('user-agent'))
    const last = feed.last_read_at ? new Date(feed.last_read_at as string).getTime() : 0
    if (reader && Date.now() - last > 10 * 60_000) {
      await db.from('product_feeds').update({ last_read_at: new Date().toISOString(), last_reader: reader }).eq('token', token)
    }
    const site = (process.env.NEXT_PUBLIC_SITE_URL || 'https://crm.arrowexim.com').replace(/\/$/, '')
    return new Response(feedXml(built.items, { title: brand, link: site }), {
      headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'no-store' },
    })
  } catch (err) {
    console.error('[feed] failed', err)
    return new Response('Feed temporarily unavailable', { status: 503 })
  }
}
