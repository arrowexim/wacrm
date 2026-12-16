// Public product page.
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { Storefront } from '@/components/site/storefront'
import { PasswordPage } from '@/components/site/password-page'
import { storeFor, storeMeta, storeOrigin } from '@/lib/site/public'
import { breadcrumbJsonLd, ldScript, productJsonLd, productTrail, storeUrl } from '@/lib/site/seo'

export const dynamic = 'force-dynamic'
type P = { params: Promise<{ token: string; id: string }>; searchParams: Promise<{ theme?: string | string[]; lang?: string | string[] }> }

export async function generateMetadata({ params, searchParams }: P): Promise<Metadata> {
  const { token, id } = await params
  const { lang } = await searchParams
  const data = await storeFor(token, null, typeof lang === 'string' ? lang : null)
  const p = data?.products.find((x) => x.id === id)
  return storeMeta(data, p?.name, p?.description)
}

export default async function StoreProduct({ params, searchParams }: P) {
  const { token, id } = await params
  const { theme, lang } = await searchParams
  const data = await storeFor(token, typeof theme === 'string' ? theme : null, typeof lang === 'string' ? lang : null)
  const product = data?.products.find((x) => x.id === id)
  if (!data || !product) notFound()
  if (data.locked) return <PasswordPage token={token} title={data.content.prefs.title || data.title} message={data.content.prefs.password_message} />
  const { origin, base } = await storeOrigin(token)
  const abs = (p: string) => storeUrl(origin, base, p)
  const ld = [...productJsonLd(data, product.id, abs, 'USD'), ...breadcrumbJsonLd(data, productTrail(data, product.id), abs)]
  return (
    <>
      {ld.length > 0 && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldScript(ld) }} />}
      <Storefront data={data} template="product" base={data.base ?? `/c/${token}`} product={product} />
    </>
  )
}
