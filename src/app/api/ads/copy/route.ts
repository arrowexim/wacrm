import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { cleanCountries, writeAdCopy, type AdNetwork } from '@/lib/ads/service'
import type { Goal } from '@/lib/ads/meta-ads'

export const maxDuration = 60

export async function POST(request: Request) {
  try {
    const { supabase, accountId } = await requireRole('agent')
    const b = (await request.json().catch(() => null)) as { promote?: string; goal?: Goal; network?: AdNetwork; countries?: unknown } | null
    if (!b?.promote?.trim()) return NextResponse.json({ error: 'Say what the ad promotes' }, { status: 400 })
    const copy = await writeAdCopy(supabase, accountId, {
      promote: b.promote,
      goal: b.goal ?? 'traffic',
      network: b.network ?? 'meta',
      countries: cleanCountries(b.countries),
    })
    return NextResponse.json(copy)
  } catch (err) {
    if (err instanceof Error && /AI/.test(err.message)) return NextResponse.json({ error: err.message }, { status: 400 })
    return toErrorResponse(err)
  }
}
