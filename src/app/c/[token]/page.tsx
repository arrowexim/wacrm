// Public store home page, from the account's website theme.
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { Storefront } from '@/components/site/storefront'
import { PasswordPage } from '@/components/site/password-page'
import { storeFor, storeMeta, storeOrigin } from '@/lib/site/public'
import { homeJsonLd, ldScript, storeUrl } from '@/lib/site/seo'

export const dynamic = 'force-dynamic'
type P = { params: Promise<{ token: string }>; searchParams: Promise<{ theme?: string | string[]; lang?: string | string[] }> }

export async function generateMetadata({ params, searchParams }: P): Promise<Metadata> {
  const { token } = await params
  const { lang } = await searchParams
  return storeMeta(await storeFor(token, null, typeof lang === 'string' ? lang : null))
}

export default async function StoreHome({ params, searchParams }: P) {
  const { token } = await params
  const { theme, lang } = await searchParams
  const data = await storeFor(token, typeof theme === 'string' ? theme : null, typeof lang === 'string' ? lang : null)
  if (!data) notFound()
  if (data.locked) return <PasswordPage token={token} title={data.content.prefs.title || data.title} message={data.content.prefs.password_message} />
  const { origin, base } = await storeOrigin(token)
  const ld = homeJsonLd(data, (p) => storeUrl(origin, base, p))
  return (
    <>
      {ld.length > 0 && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldScript(ld) }} />}
      <Storefront data={data} template="home" base={data.base ?? `/c/${token}`} />
    </>
  )
}
