import { NextResponse } from 'next/server'
import { getCurrentAccount, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { coachPicks } from '@/lib/leads/lead-ops'

/** The AI deal coach: today's best leads to work on, with why and what to send. */
export async function GET() {
  try {
    const { accountId } = await getCurrentAccount()
    const picks = await coachPicks(supabaseAdmin(), accountId, 5)
    return NextResponse.json({
      picks: picks.map((p) => ({
        id: p.lead.id,
        name: p.lead.name || p.lead.company || p.lead.phone || 'Lead',
        phone: p.lead.phone,
        score: p.lead.score,
        reasons: p.reasons,
        next_step: p.lead.ai_next_step,
        draft: p.lead.ai_draft,
      })),
    })
  } catch (err) {
    return toErrorResponse(err)
  }
}
