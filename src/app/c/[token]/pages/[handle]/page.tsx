// Public pages: built-in About and Contact, and your own pages.
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { Storefront } from '@/components/site/storefront'
import { PasswordPage } from '@/components/site/password-page'
import { storeFor, storeMeta, storeOrigin } from '@/lib/site/public'
import { breadcrumbJsonLd, ldScript, storeUrl } from '@/lib/site/seo'
import { richToText } from '@/lib/site/richtext'

export const dynamic = 'force-dynamic'
type P = { params: Promise<{ token: string; handle: string }>; searchParams: Promise<{ theme?: string | string[]; lang?: string | string[] }> }
const BUILT_IN = { about: 'About us', contact: 'Contact' } as const

export async function generateMetadata({ params, searchParams }: P): Promise<Metadata> {
  const { token, handle } = await params
  const { lang } = await searchParams
  const data = await storeFor(token, null, typeof lang === 'string' ? lang : null)
  if (handle in BUILT_IN) return storeMeta(data, BUILT_IN[handle as keyof typeof BUILT_IN])
  const pg = data?.content.pages.find((p) => p.handle === handle)
  return storeMeta(data, pg ? pg.seo_title || pg.title : undefined, pg ? pg.seo_description || richToText(pg.body) : undefined)
}

export default async function StorePage({ params, searchParams }: P) {
  const { token, handle } = await params
  const { theme, lang } = await searchParams
  const data = await storeFor(token, typeof theme === 'string' ? theme : null, typeof lang === 'string' ? lang : null)
  if (!data) notFound()
  if (data.locked) return <PasswordPage token={token} title={data.content.prefs.title || data.title} message={data.content.prefs.password_message} />
  if (handle in BUILT_IN) return <Storefront data={data} template={handle as 'about' | 'contact'} base={data.base ?? `/c/${token}`} />
  const page = data.content.pages.find((p) => p.handle === handle)
  if (!page) notFound()
  const { origin, base } = await storeOrigin(token)

  const ld = breadcrumbJsonLd(data, [[page.title, `/pages/${encodeURIComponent(page.handle)}`]], (x) => storeUrl(origin, base, x))

  return (

    <>

      {ld.length > 0 && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldScript(ld) }} />}

      <Storefront data={data} template="page" base={data.base ?? `/c/${token}`} page={page} />

    </>

  )
}
