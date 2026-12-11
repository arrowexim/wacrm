// Public product page.
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { Storefront } from '@/components/site/storefront'
import { PasswordPage } from '@/components/site/password-page'
import { storeFor, storeMeta } from '@/lib/site/public'

export const dynamic = 'force-dynamic'
type P = { params: Promise<{ token: string; id: string }>; searchParams: Promise<{ theme?: string | string[] }> }

export async function generateMetadata({ params }: P): Promise<Metadata> {
  const { token, id } = await params
  const data = await storeFor(token)
  const p = data?.products.find((x) => x.id === id)
  return storeMeta(data, p?.name, p?.description)
}

export default async function StoreProduct({ params, searchParams }: P) {
  const { token, id } = await params
  const { theme } = await searchParams
  const data = await storeFor(token, typeof theme === 'string' ? theme : null)
  const product = data?.products.find((x) => x.id === id)
  if (!data || !product) notFound()
  if (data.locked) return <PasswordPage token={token} title={data.content.prefs.title || data.title} message={data.content.prefs.password_message} />
  return <Storefront data={data} template="product" base={`/c/${token}`} product={product} />
}
