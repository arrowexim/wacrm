// GET   the merge plan: products with the same name (one per marketplace).
// POST  { confirm: true }  merge them: duplicates are archived, stock and links move to one product.
import { NextResponse } from 'next/server'
import { getCurrentAccount, requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from '@/lib/rate-limit'
import { applyMerge, loadPlan } from '@/lib/inventory/merge'

export const runtime = 'nodejs'
export const maxDuration = 120

export async function GET() {
  try {
    const { accountId } = await getCurrentAccount()
    const groups = await loadPlan(supabaseAdmin(), accountId)
    return NextResponse.json({ groups, duplicates: groups.reduce((s, g) => s + g.merge.length, 0) })
  } catch (err) {
    return toErrorResponse(err)
  }
}

export async function POST(request: Request) {
  try {
    const ctx = await requireRole('admin')
    const rl = checkRateLimit(`products-merge:${ctx.userId}`, RATE_LIMITS.adminAction)
    if (!rl.success) return rateLimitResponse(rl)
    const b = (await request.json().catch(() => null)) as { confirm?: boolean } | null
    if (b?.confirm !== true) return NextResponse.json({ error: 'Confirm first.' }, { status: 400 })
    const db = supabaseAdmin()
    const groups = await loadPlan(db, ctx.accountId)
    const res = await applyMerge(db, ctx.accountId, groups)
    return NextResponse.json({ ok: true, ...res })
  } catch (err) {
    return toErrorResponse(err)
  }
}
