// ============================================================
// Live INR per USD, cached once per day in fx_rates.
// Source: open.er-api.com (free, no key). Falls back to the latest
// stored rate, then to FX_INR_PER_USD_FALLBACK.
// ============================================================

type Db = { from: (t: string) => any } // eslint-disable-line @typescript-eslint/no-explicit-any

export interface FxRate {
  inr_per_usd: number
  day: string
  source: string
}

const today = () => new Date().toISOString().slice(0, 10)

export async function fetchLiveInrPerUsd(): Promise<number> {
  const ctrl = new AbortController()
  const t = setTimeout(() => ctrl.abort(), 8_000)
  try {
    const res = await fetch('https://open.er-api.com/v6/latest/USD', { signal: ctrl.signal, cache: 'no-store' })
    const data = (await res.json()) as { result?: string; rates?: Record<string, number> }
    const inr = data?.rates?.INR
    if (!res.ok || data?.result !== 'success' || typeof inr !== 'number' || inr <= 0) {
      throw new Error(`FX source returned ${res.status}`)
    }
    return inr
  } finally {
    clearTimeout(t)
  }
}

export async function getInrPerUsd(db: Db): Promise<FxRate> {
  const day = today()
  const { data: cached } = await db.from('fx_rates').select('day, inr_per_usd, source').eq('day', day).maybeSingle()
  if (cached) return { day: cached.day, inr_per_usd: Number(cached.inr_per_usd), source: cached.source }

  try {
    const rate = await fetchLiveInrPerUsd()
    await db.from('fx_rates').upsert({ day, inr_per_usd: rate, source: 'open.er-api.com' })
    return { day, inr_per_usd: rate, source: 'open.er-api.com' }
  } catch (err) {
    console.warn('[fx] live rate failed:', err)
    const { data: last } = await db
      .from('fx_rates')
      .select('day, inr_per_usd, source')
      .order('day', { ascending: false })
      .limit(1)
      .maybeSingle()
    if (last) return { day: last.day, inr_per_usd: Number(last.inr_per_usd), source: `${last.source} (last known)` }
    const fallback = Number(process.env.FX_INR_PER_USD_FALLBACK) || 85
    return { day, inr_per_usd: fallback, source: 'fallback' }
  }
}
