// The store's customer account: sign in with an emailed code, see orders, keep an address.
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { checkoutLink, storeBase } from '@/lib/site/public'
import { StoreAccount } from '@/components/site/store-account'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Your account', robots: { index: false } }

export default async function AccountPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ next?: string | string[] }> }) {
  const { token } = await params
  const sp = await searchParams
  const link = await checkoutLink(token)
  if (!link) notFound()
  const home = (await storeBase(token)) || '/'
  return <StoreAccount token={token} store={link.title} home={home} next={sp.next === 'checkout' || sp.next === 'wholesale' ? sp.next : null} />
}
