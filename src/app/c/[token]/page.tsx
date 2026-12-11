// Public store home page, from the account's website theme.
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { Storefront } from '@/components/site/storefront'
import { PasswordPage } from '@/components/site/password-page'
import { storeFor, storeMeta } from '@/lib/site/public'

export const dynamic = 'force-dynamic'
type P = { params: Promise<{ token: string }>; searchParams: Promise<{ theme?: string | string[] }> }

export async function generateMetadata({ params }: P): Promise<Metadata> {
  const { token } = await params
  return storeMeta(await storeFor(token))
}

export default async function StoreHome({ params, searchParams }: P) {
  const { token } = await params
  const { theme } = await searchParams
  const data = await storeFor(token, typeof theme === 'string' ? theme : null)
  if (!data) notFound()
  if (data.locked) return <PasswordPage token={token} title={data.content.prefs.title || data.title} message={data.content.prefs.password_message} />
  return <Storefront data={data} template="home" base={`/c/${token}`} />
}
