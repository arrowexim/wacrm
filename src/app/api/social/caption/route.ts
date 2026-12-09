import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from '@/lib/rate-limit'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { loadSettings, writeCaption } from '@/lib/social/service'

export const maxDuration = 60

/** POST { topic?, product_id?, draft?, action? } → { caption } written or reworked by AI. */
export async function POST(request: Request) {
  try {
    const { accountId, userId } = await requireRole('agent')
    const limit = checkRateLimit(`social-caption:${userId}`, RATE_LIMITS.aiDraft)
    if (!limit.success) return rateLimitResponse(limit)
    const b = (await request.json().catch(() => null)) as { topic?: unknown; product_id?: unknown; draft?: unknown; action?: unknown } | null
    const db = supabaseAdmin()
    let product = null
    if (typeof b?.product_id === 'string' && /^[0-9a-f-]{36}$/i.test(b.product_id)) {
      const { data } = await db.from('products').select('name, description, price, price_currency, page_url').eq('id', b.product_id).eq('account_id', accountId).maybeSingle()
      if (data) product = { name: data.name as string, description: data.description as string | null, price: data.price as number | null, currency: data.price_currency as string | null, url: data.page_url as string | null }
    }
    const topic = typeof b?.topic === 'string' ? b.topic : ''
    const draft = typeof b?.draft === 'string' ? b.draft : ''
    const action = b?.action === 'improve' || b?.action === 'shorter' || b?.action === 'hashtags' ? b.action : 'write'
    if (!product && !topic.trim() && !draft.trim()) return NextResponse.json({ error: 'Say what the post is about, write a few words, or pick a product' }, { status: 400 })
    try {
      const caption = await writeCaption(db, accountId, { topic, draft, action, product, settings: await loadSettings(db, accountId) })
      return NextResponse.json({ caption })
    } catch (err) {
      return NextResponse.json({ error: err instanceof Error ? err.message : 'AI could not write a caption' }, { status: 400 })
    }
  } catch (err) {
    return toErrorResponse(err)
  }
}
