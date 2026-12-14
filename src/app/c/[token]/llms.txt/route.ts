// llms.txt for a store: a plain summary AI assistants can read (GEO).
import { storeFor, storeOrigin } from '@/lib/site/public'
import { llmsTxt, storeUrl } from '@/lib/site/seo'

export const dynamic = 'force-dynamic'

export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const data = await storeFor(token)
  if (!data || data.locked || !data.content.seo.llms) return new Response('Not found', { status: 404 })
  const { origin, base } = await storeOrigin(token)
  return new Response(llmsTxt(data, (p) => storeUrl(origin, base, p)), {
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=3600' },
  })
}
