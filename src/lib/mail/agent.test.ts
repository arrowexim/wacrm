import { describe, expect, it } from 'vitest'
import { agentLimits, autoSendBlock, cleanRules, DEFAULT_RULES, isMachineMail, parseTriage, type Triage } from './agent'

const t = (o: Partial<Triage> = {}): Triage => ({ category: 'lead', priority: 'normal', summary: 's', needsReply: true, reply: 'Hello', confidence: 0.9, ...o })
// 10:00 in Kolkata
const noon = new Date('2026-12-15T04:30:00Z')
const base = { agent: { mode: 'auto' as const }, rules: DEFAULT_RULES, planAuto: true, from: 'a@buyer.com', text: 'price please', known: true, sentToday: 0, now: noon }

describe('mail agents', () => {
  it('cleans rules and keeps safe defaults', () => {
    const r = cleanRules({ maxPerDay: 9999, minConfidence: 0.1, timeZone: 'Nope/Zone', allowDomains: '@a.com, b.com', autoCategories: ['lead', 'bogus'] })
    expect(r.maxPerDay).toBe(500)
    expect(r.minConfidence).toBe(0.5)
    expect(r.timeZone).toBe('Asia/Kolkata')
    expect(r.allowDomains).toEqual(['a.com', 'b.com'])
    expect(r.autoCategories).toEqual(['lead'])
    expect(cleanRules(null).reviewWords).toContain('refund')
  })
  it('reads the model JSON even with extra text', () => {
    const p = parseTriage('Sure!\n```json\n{"category":"Order","priority":"high","summary":"wants 10","needs_reply":true,"reply":"Hi","confidence":0.92}\n```')
    expect(p).toMatchObject({ category: 'order', priority: 'high', reply: 'Hi', confidence: 0.92 })
    expect(parseTriage('no json')).toBeNull()
    expect(parseTriage('{"category":"weird","confidence":7}')?.category).toBe('other')
  })
  it('skips machine mail', () => {
    expect(isMachineMail('no-reply@shop.com', 'Your receipt')).toBe(true)
    expect(isMachineMail('mailer-daemon@x.com', 'x')).toBe(true)
    expect(isMachineMail('anna@buyer.com', 'Automatic reply: away')).toBe(true)
    expect(isMachineMail('anna@buyer.com', 'Price for 10 bundles')).toBe(false)
  })
  it('sends on its own only when every rule passes', () => {
    expect(autoSendBlock({ ...base, t: t() })).toBeNull()
    expect(autoSendBlock({ ...base, agent: { mode: 'review' }, t: t() })).toMatch(/review/)
    expect(autoSendBlock({ ...base, planAuto: false, t: t() })).toMatch(/plan/)
    expect(autoSendBlock({ ...base, t: t({ confidence: 0.5 }) })).toMatch(/sure/)
    expect(autoSendBlock({ ...base, t: t({ category: 'invoice' }) })).toMatch(/invoice/)
    expect(autoSendBlock({ ...base, text: 'I want a REFUND', t: t() })).toMatch(/refund/)
    expect(autoSendBlock({ ...base, sentToday: 25, t: t() })).toMatch(/limit/)
    expect(autoSendBlock({ ...base, now: new Date('2026-12-15T20:00:00Z'), t: t() })).toMatch(/hours/)
    expect(autoSendBlock({ ...base, rules: { ...DEFAULT_RULES, knownOnly: true }, known: false, t: t() })).toMatch(/contacts/)
    expect(autoSendBlock({ ...base, rules: { ...DEFAULT_RULES, allowDomains: ['vip.com'] }, t: t() })).toMatch(/allowed/)
  })
  it('gives more agents on higher plans', () => {
    expect(agentLimits('starter', 'active')).toMatchObject({ agents: 1, auto: false })
    expect(agentLimits('growth', 'active')).toMatchObject({ agents: 3, auto: true })
    expect(agentLimits('pro', 'active')).toMatchObject({ agents: 10, auto: true })
    expect(agentLimits('starter', 'active', true).agents).toBe(25)
  })
})
