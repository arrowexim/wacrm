// Public store home page, from the account's website theme.
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { Storefront } from '@/components/site/storefront'
import { storeFor, storeMeta } from '@/lib/site/public'

export const dynamic = 'force-dynamic'
type P = { params: Promise<{ token: string }> }

export async function generateMetadata({ params }: P): Promise<Metadata> {
  const { token } = await params
  return storeMeta(await storeFor(token))
}

export default async function StoreHome({ params }: P) {
  const { token } = await params
  const data = await storeFor(token)
  if (!data) notFound()
  return <Storefront data={data} template="home" base={`/c/${token}`} />
}
