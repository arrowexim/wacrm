import { afterEach, describe, expect, it, vi } from 'vitest'
import { runAssistant } from './run'
import { describeAction } from './tools'

const config = { provider: 'anthropic', model: 'claude-test', apiKey: 'k' } as never

function reply(body: unknown) {
  return { ok: true, status: 200, json: async () => body } as Response
}

afterEach(() => vi.unstubAllGlobals())

describe('Ask AI loop', () => {
  it('runs read tools and returns the final answer', async () => {
    const calls: unknown[] = []
    vi.stubGlobal('fetch', vi.fn(async (_u: string, init: RequestInit) => {
      calls.push(JSON.parse(String(init.body)))
      return calls.length === 1
        ? reply({ stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't1', name: 'find_tasks', input: { due: 'overdue' } }], usage: { input_tokens: 10, output_tokens: 5 } })
        : reply({ stop_reason: 'end_turn', content: [{ type: 'text', text: 'You have no overdue tasks.' }], usage: { input_tokens: 20, output_tokens: 7 } })
    }))
    const chain: Record<string, unknown> = {}
    for (const m of ['select', 'eq', 'is', 'order', 'limit', 'lt', 'lte']) chain[m] = () => chain
    chain.then = (res: (v: unknown) => void) => res({ data: [], error: null })
    const db = { from: () => chain } as never
    const r = await runAssistant(db, 'acc', config, 'sys', [{ role: 'user', content: 'What is overdue?' }])
    expect(r.text).toBe('You have no overdue tasks.')
    expect(r.steps).toEqual(['find_tasks'])
    expect(r.proposals).toEqual([])
    expect(r.usage.totalTokens).toBe(42)
  })

  it('never runs an action: it comes back as a proposal', async () => {
    let n = 0
    vi.stubGlobal('fetch', vi.fn(async () => {
      n++
      return n === 1
        ? reply({ stop_reason: 'tool_use', content: [{ type: 'text', text: 'I can mark it won.' }, { type: 'tool_use', id: 'a1', name: 'update_lead', input: { lead_id: 'x', status: 'won' } }] })
        : reply({ stop_reason: 'end_turn', content: [{ type: 'text', text: 'Tap Confirm to save it.' }] })
    }))
    const db = { from: () => { throw new Error('must not touch the database') } } as never
    const r = await runAssistant(db, 'acc', config, 'sys', [{ role: 'user', content: 'mark Ama won' }])
    expect(r.proposals).toHaveLength(1)
    expect(r.proposals[0]).toMatchObject({ tool: 'update_lead', summary: 'Update lead: status → won' })
    expect(r.text).toContain('Tap Confirm')
  })

  it('needs Claude', async () => {
    await expect(runAssistant({} as never, 'a', { provider: 'openai', model: 'x', apiKey: 'k' } as never, 's', [{ role: 'user', content: 'hi' }])).rejects.toThrow(/needs Claude/)
  })

  it('describes actions for the Confirm card', () => {
    expect(describeAction('send_whatsapp_message', { text: 'Hi Ama' })).toBe('Send on WhatsApp: "Hi Ama"')
    expect(describeAction('create_lead', { name: 'Ama', country: 'Ghana' })).toBe('New lead: Ama, Ghana')
  })
})
