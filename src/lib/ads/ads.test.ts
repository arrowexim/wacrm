import { describe, expect, it, vi } from 'vitest'
import { createMetaCampaign, goalSpec, toMinor } from './meta-ads'
import { campaignProblems, cleanCountries } from './service'

const ok = (body: unknown) => ({ ok: true, status: 200, json: async () => body, arrayBuffer: async () => new ArrayBuffer(4) }) as unknown as Response

const base = {
  network: 'meta' as const, goal: 'whatsapp' as const, daily_budget: 150, countries: ['US'], headline: 'H', primary_text: 'T',
  media: [{ url: 'https://a.jpg', type: 'image' as const }], link_url: null, app_store_url: null, keywords: [],
}

describe('ads', () => {
  it('budgets go to Meta in paise/cents', () => {
    expect(toMinor(150)).toBe(15000)
    expect(toMinor(1.25)).toBe(125)
    expect(toMinor(300, 'JPY')).toBe(300)
  })
  it('maps goals to Meta objectives', () => {
    expect(goalSpec('whatsapp').objective).toBe('OUTCOME_ENGAGEMENT')
    expect(goalSpec('traffic').optimization).toBe('LINK_CLICKS')
    expect(goalSpec('app_installs').objective).toBe('OUTCOME_APP_PROMOTION')
  })
  it('says what a campaign still needs', () => {
    expect(campaignProblems(base)).toEqual([])
    expect(campaignProblems({ ...base, media: [], daily_budget: 0 })).toEqual(['Set a daily budget', 'Add an ad image'])
    expect(campaignProblems({ ...base, goal: 'traffic' })).toContain('Add the website link')
    expect(campaignProblems({ ...base, network: 'google', keywords: ['a'] })).toContain('Add at least 3 keywords')
  })
  it('cleans country codes', () => {
    expect(cleanCountries(['us', 'GB', 'xx1', 'US'])).toEqual(['US', 'GB'])
  })
  it('creates campaign → ad set → creative → ad, campaign paused', async () => {
    const calls: { url: string; body: string }[] = []
    const f = vi.fn(async (url: URL | string, init?: RequestInit) => {
      const u = String(url)
      calls.push({ url: u, body: String(init?.body ?? '') })
      if (u.endsWith('/campaigns')) return ok({ id: 'c1' })
      if (u.endsWith('/adsets')) return ok({ id: 's1' })
      if (u.endsWith('/adimages')) return ok({ images: { x: { hash: 'h1' } } })
      if (u.endsWith('/adcreatives')) return ok({ id: 'cr1' })
      if (u.endsWith('/ads')) return ok({ id: 'a1' })
      return ok({})
    })
    const r = await createMetaCampaign('tok', {
      act: 'act_1', pageId: 'p1', name: 'Hair', goal: 'whatsapp', dailyBudget: 150, countries: ['US', 'DE'], ageMin: 21,
      headline: 'H', primaryText: 'T', imageUrl: 'https://img/a.jpg', payer: 'ARROW EXIM',
    }, f as never)
    expect(r).toEqual({ campaign_id: 'c1', adset_id: 's1', creative_id: 'cr1', ad_id: 'a1' })
    const camp = new URLSearchParams(calls.find((c) => c.url.endsWith('/campaigns'))!.body)
    expect(camp.get('status')).toBe('PAUSED')
    const adset = new URLSearchParams(calls.find((c) => c.url.endsWith('/adsets'))!.body)
    expect(adset.get('daily_budget')).toBe('15000')
    expect(adset.get('destination_type')).toBe('WHATSAPP')
    expect(adset.get('dsa_payor')).toBe('ARROW EXIM')
  })
})
