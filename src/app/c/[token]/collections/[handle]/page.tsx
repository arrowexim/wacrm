// Public collection page: all products, or one category.
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { Storefront } from '@/components/site/storefront'
import { storeFor, storeMeta } from '@/lib/site/public'

export const dynamic = 'force-dynamic'
type P = { params: Promise<{ token: string; handle: string }> }

export async function generateMetadata({ params }: P): Promise<Metadata> {
  const { token, handle } = await params
  const data = await storeFor(token)
  return storeMeta(data, handle === 'all' ? 'All products' : data?.collections.find((c) => c.handle === handle)?.name)
}

export default async function StoreCollection({ params }: P) {
  const { token, handle } = await params
  const data = await storeFor(token)
  if (!data || (handle !== 'all' && !data.collections.some((c) => c.handle === handle))) notFound()
  return <Storefront data={data} template="collection" base={`/c/${token}`} collection={handle} />
}
