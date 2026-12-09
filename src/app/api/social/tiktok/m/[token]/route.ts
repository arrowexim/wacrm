import { supabaseAdmin } from '@/lib/automations/admin-client'
import { readTiktokMediaToken } from '@/lib/social/tiktok'

/**
 * Public, signed photo links TikTok pulls posts from, plus the URL-prefix
 * verification file TikTok asks for (saved in Social → Settings → TikTok).
 */
export async function GET(_req: Request, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params
  if (/^tiktok[A-Za-z0-9_-]{4,80}\.txt$/.test(token)) {
    const { data } = await supabaseAdmin().from('social_tiktok').select('verify_content').eq('verify_file', token).limit(1).maybeSingle()
    if (!data?.verify_content) return new Response('Not found', { status: 404 })
    return new Response(data.verify_content as string, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } })
  }
  const url = readTiktokMediaToken(token)
  if (!url) return new Response('Not found', { status: 404 })
  const res = await fetch(url, { signal: AbortSignal.timeout(30_000) }).catch(() => null)
  const type = res?.headers.get('content-type') ?? ''
  if (!res?.ok || !res.body || !/^image\//.test(type)) return new Response('Not found', { status: 404 })
  return new Response(res.body, {
    headers: { 'Content-Type': type, 'Cache-Control': 'public, max-age=86400', ...(res.headers.get('content-length') ? { 'Content-Length': res.headers.get('content-length')! } : {}) },
  })
}
