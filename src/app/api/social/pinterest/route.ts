import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { decrypt, encrypt } from '@/lib/whatsapp/encryption'
import { checkRateLimit, RATE_LIMITS } from '@/lib/rate-limit'
import { createPinterestBoard, pinterestBoards, pinterestRedirectUri } from '@/lib/social/pinterest'
import { sharedApp } from '@/lib/social/platform-apps'

/** Pinterest status, and its boards when connected. Never returns the secret or token. */
export async function GET() {
  try {
    const { accountId } = await requireRole('admin')
    const { data } = await supabaseAdmin()
      .from('social_pinterest')
      .select('app_id, app_secret_encrypted, username, board_id, board_name, default_link, token_encrypted, status, token_expires_at, last_error')
      .eq('account_id', accountId)
      .maybeSingle()
    let boards: { id: string; name: string }[] = []
    let boardsError: string | null = null
    if (data?.status === 'connected' && data.token_encrypted) {
      try {
        boards = await pinterestBoards(decrypt(data.token_encrypted as string))
      } catch (e) {
        boardsError = e instanceof Error ? e.message : 'Could not load boards'
      }
    }
    return NextResponse.json({
      app_id: data?.app_id ?? '',
      has_secret: !!data?.app_secret_encrypted,
      username: data?.username ?? null,
      board_id: data?.board_id ?? null,
      board_name: data?.board_name ?? null,
      default_link: data?.default_link ?? '',
      status: data?.status ?? 'not_connected',
      token_expires_at: data?.token_expires_at ?? null,
      last_error: data?.last_error ?? boardsError,
      boards,
      redirect_uri: pinterestRedirectUri(),
      shared_app: !!sharedApp('pinterest'),
    })
  } catch (err) {
    return toErrorResponse(err)
  }
}

/** PATCH { app_id?, app_secret?, board_id?, new_board?, default_link? } */
export async function PATCH(request: Request) {
  try {
    const { accountId, userId } = await requireRole('admin')
    const limit = checkRateLimit(`pinterest-app:${userId}`, RATE_LIMITS.adminAction)
    if (!limit.success) return NextResponse.json({ error: 'Too many changes, try again in a minute' }, { status: 429 })
    const b = (await request.json().catch(() => null)) as Record<string, unknown> | null
    const db = supabaseAdmin()
    const patch: Record<string, unknown> = { account_id: accountId, updated_at: new Date().toISOString() }
    if (typeof b?.app_id === 'string') {
      const id = b.app_id.trim()
      if (id && !/^\d{5,25}$/.test(id)) return NextResponse.json({ error: 'The Pinterest App ID is a number' }, { status: 400 })
      patch.app_id = id || null
    }
    if (typeof b?.app_secret === 'string' && b.app_secret.trim()) {
      const sec = b.app_secret.trim()
      if (!/^[A-Za-z0-9._-]{16,120}$/.test(sec)) return NextResponse.json({ error: 'That does not look like a Pinterest app secret key' }, { status: 400 })
      patch.app_secret_encrypted = encrypt(sec)
    }
    if (typeof b?.default_link === 'string') {
      const l = b.default_link.trim()
      if (l && !/^https:\/\/\S+$/.test(l)) return NextResponse.json({ error: 'The link must start with https://' }, { status: 400 })
      patch.default_link = l || null
    }
    if (typeof b?.board_id === 'string' || typeof b?.new_board === 'string') {
      const { data } = await db.from('social_pinterest').select('token_encrypted').eq('account_id', accountId).maybeSingle()
      if (!data?.token_encrypted) return NextResponse.json({ error: 'Connect Pinterest first' }, { status: 400 })
      const token = decrypt(data.token_encrypted as string)
      if (typeof b?.new_board === 'string' && b.new_board.trim()) {
        const board = await createPinterestBoard(token, b.new_board.trim())
        patch.board_id = board.id
        patch.board_name = board.name
      } else {
        const board = (await pinterestBoards(token)).find((x) => x.id === b?.board_id)
        if (!board) return NextResponse.json({ error: 'Pick a board from the list' }, { status: 400 })
        patch.board_id = board.id
        patch.board_name = board.name
      }
    }
    const { error } = await db.from('social_pinterest').upsert(patch, { onConflict: 'account_id' })
    if (error) throw error
    return NextResponse.json({ ok: true })
  } catch (err) {
    if (err instanceof Error && !('status' in err) && /Pinterest|board/i.test(err.message)) return NextResponse.json({ error: err.message }, { status: 400 })
    return toErrorResponse(err)
  }
}

export async function DELETE() {
  try {
    const { accountId } = await requireRole('admin')
    const { error } = await supabaseAdmin()
      .from('social_pinterest')
      .update({ token_encrypted: null, refresh_encrypted: null, username: null, token_expires_at: null, refresh_expires_at: null, status: 'not_connected', last_error: null, updated_at: new Date().toISOString() })
      .eq('account_id', accountId)
    if (error) throw error
    return NextResponse.json({ ok: true })
  } catch (err) {
    return toErrorResponse(err)
  }
}
