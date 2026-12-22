// Public product page.
import type { Metadata } from 'next'
import { notFound, permanentRedirect } from 'next/navigation'
import { findProduct, productSlug } from '@/lib/site/data'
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
  const p = (data ? findProduct(data.products, id) : undefined)
  return storeMeta(data, p?.name, p?.description)
}

export default async function StoreProduct({ params, searchParams }: P) {
  const { token, id } = await params
  const { theme, lang } = await searchParams
  const data = await storeFor(token, typeof theme === 'string' ? theme : null, typeof lang === 'string' ? lang : null)
  const product = (data ? findProduct(data.products, id) : undefined)
  if (!data || !product) notFound()
  if (data.locked) return <PasswordPage token={token} title={data.content.prefs.title || data.title} message={data.content.prefs.password_message} />
  const { origin, base } = await storeOrigin(token)
  // Old addresses (the plain id) move to the readable one for good.
  const slug = productSlug(product)
  if (decodeURIComponent(id).toLowerCase() !== slug) {
    const qs = new URLSearchParams()
    if (typeof theme === 'string') qs.set('theme', theme)
    if (typeof lang === 'string') qs.set('lang', lang)
    permanentRedirect(`${data.base ?? `/c/${token}`}/products/${slug}${qs.size ? `?${qs}` : ''}`)
  }
  const abs = (p: string) => storeUrl(origin, base, p)
  const ld = [...productJsonLd(data, product.id, abs, 'USD'), ...breadcrumbJsonLd(data, productTrail(data, product.id), abs)]
  return (
    <>
      {ld.length > 0 && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldScript(ld) }} />}
      <Storefront data={data} template="product" base={data.base ?? `/c/${token}`} product={product} />
    </>
  )
}
