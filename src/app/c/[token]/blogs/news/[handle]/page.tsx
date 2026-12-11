// Public blog post.
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { Storefront } from '@/components/site/storefront'
import { PasswordPage } from '@/components/site/password-page'
import { storeFor, storeMeta } from '@/lib/site/public'
import { richToText } from '@/lib/site/richtext'

export const dynamic = 'force-dynamic'
type P = { params: Promise<{ token: string; handle: string }>; searchParams: Promise<{ theme?: string | string[] }> }

export async function generateMetadata({ params }: P): Promise<Metadata> {
  const { token, handle } = await params
  const data = await storeFor(token)
  const post = data?.content.posts.find((p) => p.handle === handle)
  return storeMeta(data, post ? post.seo_title || post.title : undefined, post ? post.seo_description || post.excerpt || richToText(post.body) : undefined, post?.image)
}

export default async function StoreArticle({ params, searchParams }: P) {
  const { token, handle } = await params
  const { theme } = await searchParams
  const data = await storeFor(token, typeof theme === 'string' ? theme : null)
  if (!data) notFound()
  if (data.locked) return <PasswordPage token={token} title={data.content.prefs.title || data.title} message={data.content.prefs.password_message} />
  const post = data.content.posts.find((p) => p.handle === handle)
  if (!post) notFound()
  return <Storefront data={data} template="article" base={`/c/${token}`} post={post} />
}
