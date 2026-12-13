// Public store search: /search?q=curly
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { Storefront } from '@/components/site/storefront'
import { PasswordPage } from '@/components/site/password-page'
import { storeFor, storeMeta } from '@/lib/site/public'
import { cleanQuery } from '@/lib/site/search'

export const dynamic = 'force-dynamic'
type P = { params: Promise<{ token: string }>; searchParams: Promise<{ q?: string | string[]; theme?: string | string[]; lang?: string | string[] }> }

export async function generateMetadata({ params, searchParams }: P): Promise<Metadata> {
  const { token } = await params
  const { lang } = await searchParams
  const meta = storeMeta(await storeFor(token, null, typeof lang === 'string' ? lang : null), 'Search')
  return { ...meta, robots: { index: false } }
}

export default async function StoreSearch({ params, searchParams }: P) {
  const { token } = await params
  const { q, theme, lang } = await searchParams
  const data = await storeFor(token, typeof theme === 'string' ? theme : null, typeof lang === 'string' ? lang : null)
  if (!data) notFound()
  if (data.locked) return <PasswordPage token={token} title={data.content.prefs.title || data.title} message={data.content.prefs.password_message} />
  return <Storefront data={data} template="collection" base={data.base ?? `/c/${token}`} collection="all" query={cleanQuery(q)} />
}
