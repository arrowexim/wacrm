// ============================================================
// Ask AI: the Claude tool-use loop.
// Read tools run inside the loop; action tools stop the loop and come
// back as proposals for the user to confirm.
// ============================================================

import type { SupabaseClient } from '@supabase/supabase-js'
import { AiError, type AiConfig, type AiUsage } from '../types'
import { ACTION_NAMES, ACTION_TOOLS, READ_TOOLS, describeAction, runReadTool } from './tools'

const ANTHROPIC_URL = 'https://api.anthropic.com/v1/messages'
const MAX_STEPS = 8

export interface AssistantTurn {
  role: 'user' | 'assistant'
  content: string
}

export interface Proposal {
  id: string
  tool: string
  input: Record<string, unknown>
  summary: string
}

export interface AssistantResult {
  text: string
  proposals: Proposal[]
  usage: AiUsage
  steps: string[]
}

type Block =
  | { type: 'text'; text: string }
  | { type: 'tool_use'; id: string; name: string; input: Record<string, unknown> }
  | { type: 'tool_result'; tool_use_id: string; content: string; is_error?: boolean }

interface ApiMessage {
  role: 'user' | 'assistant'
  content: string | Block[]
}

export function assistantSystemPrompt(opts: { businessName: string; page: string; today: string; timezone: string }): string {
  return [
    `You are the built-in AI assistant of ${opts.businessName}'s CRM. The person talking to you is the business owner or a team member, not a customer.`,
    `Today is ${opts.today} (${opts.timezone}). They are looking at the "${opts.page}" page.`,
    'Answer using the CRM tools: look things up instead of guessing, and never invent numbers, names or prices. If the data is not there, say so.',
    'Keep answers short and practical: a direct answer first, then a few bullet points if needed. Use the currency shown in the data.',
    'To change anything (update a lead, add a lead or task, send a WhatsApp message) call the matching action tool. Action tools only PROPOSE the change: the user sees a Confirm button. Say clearly that it is waiting for their confirmation; never claim it is done.',
    'When you draft a message to a customer, write it ready to send, in the customer\'s language.',
    'Refer to leads, chats and orders by name, not by id.',
  ].join('\n')
}

async function callClaude(config: AiConfig, system: string, messages: ApiMessage[]) {
  const res = await fetch(ANTHROPIC_URL, {
    method: 'POST',
    headers: { 'x-api-key': config.apiKey, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({ model: config.model, max_tokens: 1500, system, tools: [...READ_TOOLS, ...ACTION_TOOLS], messages }),
    signal: AbortSignal.timeout(60_000),
  })
  const data = (await res.json().catch(() => null)) as {
    content?: Block[]
    stop_reason?: string
    usage?: { input_tokens?: number; output_tokens?: number }
    error?: { message?: string }
  } | null
  if (!res.ok || !data) {
    throw new AiError(data?.error?.message ?? `Claude returned ${res.status}`, { code: 'provider_error', status: res.status === 401 ? 400 : 502 })
  }
  return data
}

export async function runAssistant(
  db: SupabaseClient,
  accountId: string,
  config: AiConfig,
  system: string,
  history: AssistantTurn[],
): Promise<AssistantResult> {
  if (config.provider !== 'anthropic') {
    throw new AiError('Ask AI needs Claude. Choose Anthropic in Settings → AI.', { code: 'unsupported_provider', status: 400 })
  }
  const messages: ApiMessage[] = history
    .filter((m) => m.content.trim())
    .slice(-16)
    .map((m) => ({ role: m.role, content: m.content.slice(0, 8000) }))
  while (messages.length && messages[0].role !== 'user') messages.shift()
  if (!messages.length) throw new AiError('Ask a question first', { code: 'empty', status: 400 })

  const usage: AiUsage = { promptTokens: 0, completionTokens: 0, totalTokens: 0 }
  const steps: string[] = []
  const proposals: Proposal[] = []
  let text = ''

  for (let step = 0; step < MAX_STEPS; step++) {
    const res = await callClaude(config, system, messages)
    usage.promptTokens += res.usage?.input_tokens ?? 0
    usage.completionTokens += res.usage?.output_tokens ?? 0
    usage.totalTokens = usage.promptTokens + usage.completionTokens
    const blocks = res.content ?? []
    const said = blocks.filter((b): b is Extract<Block, { type: 'text' }> => b.type === 'text').map((b) => b.text).join('\n').trim()
    if (said) text = text ? `${text}\n\n${said}` : said
    const calls = blocks.filter((b): b is Extract<Block, { type: 'tool_use' }> => b.type === 'tool_use')
    if (res.stop_reason !== 'tool_use' || calls.length === 0) break

    messages.push({ role: 'assistant', content: blocks })
    const results: Block[] = []
    for (const c of calls) {
      if (ACTION_NAMES.has(c.name)) {
        proposals.push({ id: c.id, tool: c.name, input: c.input ?? {}, summary: describeAction(c.name, c.input ?? {}) })
        results.push({ type: 'tool_result', tool_use_id: c.id, content: 'Proposed. The user will see a Confirm button; it is NOT done yet.' })
        continue
      }
      steps.push(c.name)
      try {
        const out = await runReadTool(db, accountId, c.name, c.input ?? {})
        results.push({ type: 'tool_result', tool_use_id: c.id, content: JSON.stringify(out).slice(0, 30_000) })
      } catch (err) {
        results.push({ type: 'tool_result', tool_use_id: c.id, content: err instanceof Error ? err.message : 'Tool failed', is_error: true })
      }
    }
    messages.push({ role: 'user', content: results })
  }

  if (!text && proposals.length) text = 'Here is what I can do. Please confirm:'
  if (!text) text = "Sorry, I couldn't work that out. Try asking another way."
  return { text, proposals, usage, steps }
}
