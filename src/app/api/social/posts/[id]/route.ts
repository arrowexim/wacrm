import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { cleanMedia, cleanNetworks, postProblems } from '@/lib/social/service'
import { cleanTiktokChoice } from '@/lib/social/tiktok'
import { cleanYoutubeChoice } from '@/lib/social/youtube'

const EDITABLE = ['draft', 'scheduled', 'failed']

/** PATCH { caption?, media?, networks?, scheduled_at?, status?: 'draft'|'scheduled' } — only before it's published. */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params
    const { accountId } = await requireRole('agent')
    const db = supabaseAdmin()
    const { data: post } = await db.from('social_posts').select('id, status, caption, media, networks, options').eq('id', id).eq('account_id', accountId).maybeSingle()
    if (!post) return NextResponse.json({ error: 'Post not found' }, { status: 404 })
    if (!EDITABLE.includes(post.status as string)) return NextResponse.json({ error: 'This post is already published' }, { status: 400 })
    const b = (await request.json().catch(() => null)) as Record<string, unknown> | null
    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() }
    if (typeof b?.caption === 'string') patch.caption = b.caption.slice(0, 5000)
    if (b?.media !== undefined) patch.media = cleanMedia(b.media)
    if (b?.networks !== undefined) patch.networks = cleanNetworks(b.networks)
    if (b?.options !== undefined) {
      const o = b.options as Record<string, unknown> | null
      const tiktok = cleanTiktokChoice(o?.tiktok)
      const youtube = cleanYoutubeChoice(o?.youtube)
      patch.options = { ...(tiktok ? { tiktok } : {}), ...(youtube ? { youtube } : {}) }
    }
    if (b?.scheduled_at !== undefined) {
      const t = Date.parse(String(b.scheduled_at))
      if (Number.isNaN(t)) return NextResponse.json({ error: 'Bad time' }, { status: 400 })
      patch.scheduled_at = new Date(t).toISOString()
    }
    if (b?.status === 'draft' || b?.status === 'scheduled') {
      patch.status = b.status
      if (b.status === 'scheduled') {
        const problems = postProblems(
          (patch.caption as string) ?? (post.caption as string),
          (patch.media as never) ?? (post.media as never),
          (patch.networks as never) ?? (post.networks as never),
          (patch.options as never) ?? (post.options as never),
        )
        if (problems.length) return NextResponse.json({ error: problems.join('. ') }, { status: 400 })
      }
    }
    const { error } = await db.from('social_posts').update(patch).eq('id', id)
    if (error) throw error
    return NextResponse.json({ ok: true })
  } catch (err) {
    return toErrorResponse(err)
  }
}

/** DELETE — removes it from the CRM (drafts, scheduled or failed posts only). */
export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params
    const { accountId } = await requireRole('agent')
    const db = supabaseAdmin()
    const { data: post } = await db.from('social_posts').select('status').eq('id', id).eq('account_id', accountId).maybeSingle()
    if (!post) return NextResponse.json({ error: 'Post not found' }, { status: 404 })
    if (!EDITABLE.includes(post.status as string)) {
      return NextResponse.json({ error: 'Published posts stay here as a record; delete them on Facebook or Instagram.' }, { status: 400 })
    }
    await db.from('social_posts').delete().eq('id', id)
    return NextResponse.json({ ok: true })
  } catch (err) {
    return toErrorResponse(err)
  }
}
