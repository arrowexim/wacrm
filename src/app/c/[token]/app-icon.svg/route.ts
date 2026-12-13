// App icon for the store's home-screen app: the store's first letter on
// its button colour (or its favicon, when it has one, framed the same way).
import { storeFor } from '@/lib/site/public'

export const dynamic = 'force-dynamic'

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
const hex = (s: string, d: string) => (/^#[0-9a-f]{3,8}$/i.test(s) ? s : d)

export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const data = await storeFor(token)
  if (!data) return new Response('Not found', { status: 404 })
  const name = data.content.prefs.title || data.title
  const scheme = data.doc.theme.schemes[0] ?? []
  const fill = hex(scheme[2] ?? '', '#111111')
  const ink = hex(scheme[3] ?? '', '#ffffff')
  const letter = esc((name.trim()[0] ?? 'S').toUpperCase())
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="112" fill="${fill}"/><text x="256" y="256" dy=".35em" text-anchor="middle" font-family="Georgia, serif" font-size="300" fill="${ink}">${letter}</text></svg>`
  return new Response(svg, { headers: { 'content-type': 'image/svg+xml', 'cache-control': 'public, max-age=3600' } })
}
