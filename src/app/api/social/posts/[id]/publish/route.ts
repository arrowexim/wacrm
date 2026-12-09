import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { postProblems, publishPost } from '@/lib/social/service'

export const maxDuration = 120

/** POST — publish a draft, scheduled or failed post right now. */
export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params
    const { accountId } = await requireRole('agent')
    const db = supabaseAdmin()
    const { data: post } = await db.from('social_posts').select('id, status, caption, media, networks').eq('id', id).eq('account_id', accountId).maybeSingle()
    if (!post) return NextResponse.json({ error: 'Post not found' }, { status: 404 })
    if (post.status === 'published') return NextResponse.json({ error: 'Already published' }, { status: 400 })
    const problems = postProblems(post.caption as string, post.media as never, post.networks as never)
    if (problems.length) return NextResponse.json({ error: problems.join('. ') }, { status: 400 })
    await db.from('social_posts').update({ status: 'scheduled', scheduled_at: new Date().toISOString() }).eq('id', id)
    return NextResponse.json({ post: await publishPost(db, id) })
  } catch (err) {
    return toErrorResponse(err)
  }
}
