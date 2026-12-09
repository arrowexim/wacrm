import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { tiktokCreatorInfo } from '@/lib/social/tiktok'
import { tiktokFor } from '@/lib/social/service'

/**
 * The connected TikTok creator, fetched fresh each time the composer shows
 * TikTok (TikTok asks for this): name, allowed audiences, interaction
 * settings and the longest video they may post.
 */
export async function GET() {
  try {
    const { accountId } = await requireRole('agent')
    const tt = await tiktokFor(supabaseAdmin(), accountId)
    if (!tt) return NextResponse.json({ connected: false })
    try {
      const i = await tiktokCreatorInfo(tt.token)
      return NextResponse.json({
        connected: true,
        mode: tt.mode,
        nickname: i.creator_nickname ?? null,
        username: i.creator_username ?? null,
        avatar: (i as { creator_avatar_url?: string }).creator_avatar_url ?? null,
        privacy_options: i.privacy_level_options ?? [],
        comment_disabled: !!i.comment_disabled,
        duet_disabled: !!i.duet_disabled,
        stitch_disabled: !!i.stitch_disabled,
        max_video_post_duration_sec: i.max_video_post_duration_sec ?? null,
      })
    } catch (e) {
      return NextResponse.json({ connected: true, mode: tt.mode, error: e instanceof Error ? e.message : 'TikTok is not available right now' })
    }
  } catch (err) {
    return toErrorResponse(err)
  }
}
