// robots.txt for a store: search engines and AI crawlers, from SEO & GEO.
import { storeFor, storeOrigin } from '@/lib/site/public'
import { robotsTxt, storeUrl } from '@/lib/site/seo'

export const dynamic = 'force-dynamic'

export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const data = await storeFor(token)
  if (!data) return new Response('User-agent: *\nDisallow: /\n', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8' } })
  const { origin, base, ownDomain } = await storeOrigin(token)
  const body = robotsTxt(data.content.seo, storeUrl(origin, base, '/sitemap.xml'), ownDomain && !data.locked)
  return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=3600' } })
}
