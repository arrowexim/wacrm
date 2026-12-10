import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { hasMinRole } from '@/lib/auth/roles'
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from '@/lib/rate-limit'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { DAYS, gbpDeleteReply, gbpInfo, gbpPerformance, gbpReply, gbpReviews, gbpUpdateInfo, reviewBelongs, type GbpHours } from '@/lib/social/google-business'
import { googleFor, writeReviewReply } from '@/lib/social/service'

export const maxDuration = 60

/** GET ?part=reviews|info|insights[&page=token][&days=7|30|90] */
export async function GET(request: Request) {
  try {
    const { accountId } = await requireRole('agent')
    const q = new URL(request.url).searchParams
    const part = q.get('part') ?? 'reviews'
    let g
    try {
      g = await googleFor(supabaseAdmin(), accountId)
    } catch (e) {
      return NextResponse.json({ ready: false, error: e instanceof Error ? e.message : 'Google Business is not ready' })
    }
    try {
      if (part === 'info') return NextResponse.json({ ready: true, location: g.title, info: await gbpInfo(g.token, g.location) })
      if (part === 'insights') {
        const days = [7, 30, 90].includes(Number(q.get('days'))) ? Number(q.get('days')) : 30
        return NextResponse.json({ ready: true, location: g.title, insights: await gbpPerformance(g.token, g.location, days) })
      }
      return NextResponse.json({ ready: true, location: g.title, ...(await gbpReviews(g.token, g.account, g.location, q.get('page'))) })
    } catch (e) {
      return NextResponse.json({ ready: true, error: e instanceof Error ? e.message : 'Google did not answer' })
    }
  } catch (err) {
    return toErrorResponse(err)
  }
}

/**
 * POST { action: 'reply', review, comment } | { action: 'delete_reply', review }
 *      | { action: 'ai_reply', reviewer, stars, comment }
 *      | { action: 'info', phone?, website?, description?, hours? }   (admin)
 */
export async function POST(request: Request) {
  try {
    const { accountId, userId, role } = await requireRole('agent')
    const b = (await request.json().catch(() => null)) as Record<string, unknown> | null
    const action = b?.action
    const db = supabaseAdmin()
    if (action === 'ai_reply') {
      const limit = checkRateLimit(`gbp-ai:${userId}`, RATE_LIMITS.aiDraft)
      if (!limit.success) return rateLimitResponse(limit)
      try {
        const text = await writeReviewReply(db, accountId, {
          reviewer: String(b?.reviewer ?? '').slice(0, 100),
          stars: Math.min(5, Math.max(0, Number(b?.stars) || 0)),
          comment: String(b?.comment ?? ''),
        })
        return NextResponse.json({ text })
      } catch (e) {
        return NextResponse.json({ error: e instanceof Error ? e.message : 'AI could not write a reply' }, { status: 400 })
      }
    }
    const limit = checkRateLimit(`gbp-write:${userId}`, RATE_LIMITS.adminAction)
    if (!limit.success) return rateLimitResponse(limit)
    const g = await googleFor(db, accountId).catch((e: Error) => e)
    if (g instanceof Error) return NextResponse.json({ error: g.message }, { status: 400 })
    try {
      if (action === 'reply' || action === 'delete_reply') {
        const review = String(b?.review ?? '')
        if (!reviewBelongs(review, g.account, g.location)) return NextResponse.json({ error: 'That review is not on your business' }, { status: 400 })
        if (action === 'delete_reply') {
          await gbpDeleteReply(g.token, review)
          return NextResponse.json({ ok: true })
        }
        const comment = String(b?.comment ?? '').trim()
        if (!comment) return NextResponse.json({ error: 'Write a reply first' }, { status: 400 })
        return NextResponse.json({ ok: true, reply: await gbpReply(g.token, review, comment) })
      }
      if (action === 'info') {
        if (!hasMinRole(role, 'admin')) return NextResponse.json({ error: 'Only admins can change the business profile' }, { status: 403 })
        const p: { phone?: string; website?: string; description?: string; hours?: GbpHours[] } = {}
        if (typeof b?.phone === 'string') p.phone = b.phone.trim().slice(0, 30)
        if (typeof b?.website === 'string') {
          const w = b.website.trim()
          if (w && !/^https?:\/\/\S+$/.test(w)) return NextResponse.json({ error: 'The website must start with https://' }, { status: 400 })
          p.website = w
        }
        if (typeof b?.description === 'string') p.description = b.description.trim()
        if (Array.isArray(b?.hours)) {
          const ok = (t: unknown) => typeof t === 'string' && /^([01]\d|2[0-4]):[0-5]\d$/.test(t)
          p.hours = (b.hours as Record<string, unknown>[])
            .filter((h) => (DAYS as readonly string[]).includes(String(h.day)) && ok(h.open) && ok(h.close))
            .map((h) => ({ day: String(h.day), open: String(h.open), close: String(h.close) }))
        }
        await gbpUpdateInfo(g.token, g.location, p)
        return NextResponse.json({ ok: true, info: await gbpInfo(g.token, g.location) })
      }
      return NextResponse.json({ error: 'Unknown action' }, { status: 400 })
    } catch (e) {
      return NextResponse.json({ error: e instanceof Error ? e.message : 'Google did not accept that' }, { status: 400 })
    }
  } catch (err) {
    return toErrorResponse(err)
  }
}
