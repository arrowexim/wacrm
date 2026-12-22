// ============================================================
// Live INR per USD, cached once per day in fx_rates.
// Source: open.er-api.com (free, no key). Falls back to the latest
// stored rate, then to FX_INR_PER_USD_FALLBACK.
// ============================================================

import { DEFAULT_CURRENCY } from '@/lib/currency'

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

let dayRates: { day: string; perUsd: Record<string, number> } | null = null

/** Every currency's rate per US dollar, fetched once a day per server. Null when the source is down. */
async function ratesPerUsd(): Promise<Record<string, number> | null> {
  const day = today()
  if (dayRates?.day === day) return dayRates.perUsd
  try {
    const res = await fetch('https://open.er-api.com/v6/latest/USD', { cache: 'no-store', signal: AbortSignal.timeout(8_000) })
    const b = (await res.json()) as { result?: string; rates?: Record<string, number> }
    if (!res.ok || b?.result !== 'success' || !b.rates) throw new Error(`FX source returned ${res.status}`)
    dayRates = { day, perUsd: b.rates }
    return b.rates
  } catch (err) {
    console.warn('[fx] rates failed:', err)
    return dayRates?.perUsd ?? null
  }
}

/** Rupees per 1 unit of a currency today. Null when its rate is not known. */
export async function getInrPer(db: Db, currency: string): Promise<number | null> {
  const cur = currency.toUpperCase()
  if (cur === 'INR') return 1
  const inrPerUsd = (await getInrPerUsd(db)).inr_per_usd
  if (cur === 'USD') return inrPerUsd
  const per = (await ratesPerUsd())?.[cur]
  return typeof per === 'number' && per > 0 ? inrPerUsd / per : null
}

/**
 * The currency money screens show for a workspace, and rupees per unit of it.
 * Amounts are saved with their rupee value, so if today's rate is not
 * available the screens show rupees, marked as rupees, instead of a guess.
 */
export async function workspaceMoney(db: Db, accountId: string): Promise<{ workspace: string; currency: string; inrPer: number }> {
  const { data } = await db.from('accounts').select('default_currency').eq('id', accountId).maybeSingle()
  const code = String(data?.default_currency ?? '').trim().toUpperCase()
  const workspace = /^[A-Z]{3}$/.test(code) ? code : DEFAULT_CURRENCY
  const inrPer = await getInrPer(db, workspace)
  return inrPer ? { workspace, currency: workspace, inrPer } : { workspace, currency: 'INR', inrPer: 1 }
}

/** An entry's worth in `currency`: exact when it was made in it, else through its saved rupee value. */
export function valueIn(e: { amount: number | string; currency: string; amount_inr: number | string }, currency: string, inrPer: number): number {
  const v = e.currency === currency ? Number(e.amount) : Number(e.amount_inr) / inrPer
  return Math.round((v || 0) * 100) / 100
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
