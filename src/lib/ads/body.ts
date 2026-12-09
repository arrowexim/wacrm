import { cleanCountries, GOALS, AD_NETWORKS, type AdNetwork } from '@/lib/ads/service'
import type { Goal } from '@/lib/ads/meta-ads'

const https = (v: unknown) => (typeof v === 'string' && /^https:\/\/\S+$/.test(v.trim()) ? v.trim().slice(0, 1000) : null)
const text = (v: unknown, n: number) => (typeof v === 'string' ? v.trim().slice(0, n) || null : null)

/** Clean campaign fields from a request body (only the ones present). */
export function campaignFields(b: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  if (typeof b.network === 'string' && (AD_NETWORKS as string[]).includes(b.network)) out.network = b.network as AdNetwork
  if (typeof b.goal === 'string' && (GOALS as string[]).includes(b.goal)) out.goal = b.goal as Goal
  if (b.name !== undefined) out.name = text(b.name, 120) ?? 'Campaign'
  if (b.promote !== undefined) out.promote = text(b.promote, 1500)
  if (b.daily_budget !== undefined) {
    const n = Number(b.daily_budget)
    out.daily_budget = Number.isFinite(n) && n > 0 ? Math.min(Math.round(n * 100) / 100, 1_000_000) : 0
  }
  if (b.currency !== undefined) out.currency = text(b.currency, 3)?.toUpperCase() ?? null
  if (b.countries !== undefined) out.countries = cleanCountries(b.countries)
  if (b.age_min !== undefined) out.age_min = Math.min(65, Math.max(18, Number(b.age_min) || 21))
  if (b.headline !== undefined) out.headline = text(b.headline, 120)
  if (b.primary_text !== undefined) out.primary_text = text(b.primary_text, 2000)
  if (b.description !== undefined) out.description = text(b.description, 120)
  if (b.keywords !== undefined) out.keywords = Array.isArray(b.keywords) ? b.keywords.map((k) => String(k).trim().toLowerCase()).filter(Boolean).slice(0, 50) : []
  if (b.media !== undefined)
    out.media = Array.isArray(b.media)
      ? b.media
          .map((m) => ({ url: https((m as { url?: unknown })?.url), type: (m as { type?: unknown })?.type === 'video' ? 'video' : 'image' }))
          .filter((m) => m.url)
          .slice(0, 10)
      : []
  if (b.link_url !== undefined) out.link_url = https(b.link_url)
  if (b.app_store_url !== undefined) out.app_store_url = https(b.app_store_url)
  return out
}
