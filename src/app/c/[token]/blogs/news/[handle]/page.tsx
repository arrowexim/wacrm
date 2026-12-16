// Public blog post.
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { Storefront } from '@/components/site/storefront'
import { PasswordPage } from '@/components/site/password-page'
import { storeFor, storeMeta, storeOrigin } from '@/lib/site/public'
import { breadcrumbJsonLd, ldScript, storeUrl } from '@/lib/site/seo'
import { richToText } from '@/lib/site/richtext'

export const dynamic = 'force-dynamic'
type P = { params: Promise<{ token: string; handle: string }>; searchParams: Promise<{ theme?: string | string[]; lang?: string | string[] }> }

export async function generateMetadata({ params, searchParams }: P): Promise<Metadata> {
  const { token, handle } = await params
  const { lang } = await searchParams
  const data = await storeFor(token, null, typeof lang === 'string' ? lang : null)
  const post = data?.content.posts.find((p) => p.handle === handle)
  return storeMeta(data, post ? post.seo_title || post.title : undefined, post ? post.seo_description || post.excerpt || richToText(post.body) : undefined, post?.image)
}

export default async function StoreArticle({ params, searchParams }: P) {
  const { token, handle } = await params
  const { theme, lang } = await searchParams
  const data = await storeFor(token, typeof theme === 'string' ? theme : null, typeof lang === 'string' ? lang : null)
  if (!data) notFound()
  if (data.locked) return <PasswordPage token={token} title={data.content.prefs.title || data.title} message={data.content.prefs.password_message} />
  const post = data.content.posts.find((p) => p.handle === handle)
  if (!post) notFound()
  const { origin, base } = await storeOrigin(token)

  const ld = breadcrumbJsonLd(data, [['Blog', '/blogs/news'], [post.title, `/blogs/news/${encodeURIComponent(post.handle)}`]], (x) => storeUrl(origin, base, x))

  return (

    <>

      {ld.length > 0 && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldScript(ld) }} />}

      <Storefront data={data} template="article" base={data.base ?? `/c/${token}`} post={post} />

    </>

  )
}
