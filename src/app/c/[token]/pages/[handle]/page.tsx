// Public About and Contact pages.
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { Storefront } from '@/components/site/storefront'
import { storeFor, storeMeta } from '@/lib/site/public'

export const dynamic = 'force-dynamic'
type P = { params: Promise<{ token: string; handle: string }>; searchParams: Promise<{ theme?: string | string[] }> }
const PAGES = { about: 'About us', contact: 'Contact' } as const

export async function generateMetadata({ params }: P): Promise<Metadata> {
  const { token, handle } = await params
  return storeMeta(await storeFor(token), PAGES[handle as keyof typeof PAGES])
}

export default async function StorePage({ params, searchParams }: P) {
  const { token, handle } = await params
  if (!(handle in PAGES)) notFound()
  const { theme } = await searchParams
  const data = await storeFor(token, typeof theme === 'string' ? theme : null)
  if (!data) notFound()
  return <Storefront data={data} template={handle as 'about' | 'contact'} base={`/c/${token}`} />
}
