import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { syncStats } from '@/lib/ads/service'

export const maxDuration = 120

export async function POST() {
  try {
    const { accountId } = await requireRole('agent')
    return NextResponse.json({ updated: await syncStats(supabaseAdmin(), accountId) })
  } catch (err) {
    return toErrorResponse(err)
  }
}
