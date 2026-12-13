// The store as an installable app: shoppers tap "Add to home screen"
// (or Install) and the store opens like an app, with its own icon.
import { NextResponse } from 'next/server'
import { storeFor } from '@/lib/site/public'

export const dynamic = 'force-dynamic'

export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const data = await storeFor(token)
  if (!data) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const base = data.base ?? `/c/${token}`
  const name = (data.content.prefs.title || data.title).slice(0, 45)
  const [bg, , btn] = data.doc.theme.schemes[0] ?? ['#ffffff', '#111111', '#111111']
  const icon = data.doc.theme.favicon
  return NextResponse.json(
    {
      id: `${base || '/'}`,
      name,
      short_name: name.slice(0, 12),
      description: (data.content.prefs.description || `Shop ${name}`).slice(0, 160),
      start_url: `${base || ''}/?source=app`,
      scope: `${base || ''}/`,
      display: 'standalone',
      background_color: bg,
      theme_color: btn,
      icons: [
        { src: `${base}/app-icon.svg`, sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
        ...(icon ? [{ src: icon, sizes: '192x192', purpose: 'any' }] : []),
      ],
    },
    { headers: { 'content-type': 'application/manifest+json', 'cache-control': 'public, max-age=3600' } },
  )
}
