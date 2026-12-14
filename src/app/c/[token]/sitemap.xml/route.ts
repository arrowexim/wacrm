// sitemap.xml for a store: home, collections, products, pages and blog posts.
import { storeFor, storeOrigin } from '@/lib/site/public'
import { sitemapXml, storeUrl } from '@/lib/site/seo'

export const dynamic = 'force-dynamic'

export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const data = await storeFor(token)
  if (!data || data.locked) return new Response('Not found', { status: 404 })
  const { origin, base } = await storeOrigin(token)
  return new Response(sitemapXml(data, (p) => storeUrl(origin, base, p)), {
    headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=3600' },
  })
}
