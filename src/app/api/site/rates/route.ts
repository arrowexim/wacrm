import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { CURRENCIES } from '@/lib/site/markets'

export const dynamic = 'force-dynamic'

/** Today's exchange rates from US dollars, for the currencies the store can show. */
export async function GET() {
  try {
    await requireRole('admin')
    const res = await fetch('https://open.er-api.com/v6/latest/USD', { cache: 'no-store', signal: AbortSignal.timeout(10_000) })
    const b = (await res.json().catch(() => null)) as { result?: string; rates?: Record<string, number>; time_last_update_utc?: string } | null
    if (!res.ok || b?.result !== 'success' || !b.rates) return NextResponse.json({ error: 'Could not get today’s rates. Enter them yourself.' }, { status: 502 })
    const rates = Object.fromEntries(CURRENCIES.filter((c) => typeof b.rates![c] === 'number').map((c) => [c, b.rates![c]]))
    return NextResponse.json({ rates, updated: b.time_last_update_utc ?? null })
  } catch (err) {
    return toErrorResponse(err)
  }
}
