import { describe, expect, it } from 'vitest'
import { AI_CONNECTORS, connectorFor } from './connectors'
import { normalizeOpenAiCompatibleBaseUrl } from './providers/openai-compatible'

describe('AI connectors', () => {
  it('have unique ids and valid https base URLs', () => {
    expect(new Set(AI_CONNECTORS.map((c) => c.id)).size).toBe(AI_CONNECTORS.length)
    for (const c of AI_CONNECTORS) if (c.baseUrl) expect(() => normalizeOpenAiCompatibleBaseUrl(c.baseUrl!)).not.toThrow()
  })
  it('match a saved config', () => {
    expect(connectorFor('anthropic', null)?.id).toBe('anthropic')
    expect(connectorFor('openai_compatible', 'https://api.deepseek.com/v1/')?.id).toBe('deepseek')
    expect(connectorFor('openai_compatible', 'https://my.vllm.example/v1')?.id).toBe('custom')
  })
})
