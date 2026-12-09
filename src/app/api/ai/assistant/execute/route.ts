import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from '@/lib/rate-limit'
import { supabaseAdmin } from '@/lib/ai/admin-client'
import { executeAction } from '@/lib/ai/assistant/execute'

/** POST /api/ai/assistant/execute  (agent+) — { tool, input } the user confirmed. */
export async function POST(request: Request) {
  try {
    const { accountId, userId } = await requireRole('agent')
    const limit = checkRateLimit(`ai-assistant-exec:${userId}`, RATE_LIMITS.aiDraft)
    if (!limit.success) return rateLimitResponse(limit)
    const body = (await request.json().catch(() => null)) as { tool?: unknown; input?: unknown } | null
    if (typeof body?.tool !== 'string' || !body.input || typeof body.input !== 'object') {
      return NextResponse.json({ error: 'Nothing to do' }, { status: 400 })
    }
    try {
      const r = await executeAction(supabaseAdmin(), { accountId, userId }, body.tool, body.input as Record<string, unknown>)
      return NextResponse.json(r)
    } catch (err) {
      return NextResponse.json({ error: err instanceof Error ? err.message : 'Could not do that' }, { status: 400 })
    }
  } catch (err) {
    return toErrorResponse(err)
  }
}
