// The AI model providers OrchidBird can use, ready to pick in Settings → AI.
// Every one runs on the buyer's own key. Most speak the OpenAI API, so they
// go through the "OpenAI-compatible" provider with a fixed base URL.
import type { AiProvider } from './types'

export interface AiConnector {
  id: string
  name: string
  maker: string
  provider: AiProvider
  /** Fixed base URL for OpenAI-compatible providers. */
  baseUrl?: string
  /** Where the user creates an API key. */
  keyUrl: string
  /** A sensible first model; "Load models" lists the rest from the account. */
  model: string
  mark: string
  color: string
  blurb: string
  tags: string[]
  featured?: boolean
}

export const AI_CONNECTORS: AiConnector[] = [
  { id: 'anthropic', name: 'Claude', maker: 'Anthropic', provider: 'anthropic', keyUrl: 'https://console.anthropic.com/settings/keys', model: 'claude-sonnet-5-5', mark: 'A', color: '#d97757', blurb: 'Careful, natural writing and strong reasoning. Great for buyer replies.', tags: ['Best writing', 'Safe'], featured: true },
  { id: 'openai', name: 'ChatGPT / GPT', maker: 'OpenAI', provider: 'openai', keyUrl: 'https://platform.openai.com/api-keys', model: 'gpt-6.2-sol', mark: 'O', color: '#10a37f', blurb: 'The GPT family behind ChatGPT. Fast, multilingual, widely used.', tags: ['Popular', 'Multilingual'], featured: true },
  { id: 'gemini', name: 'Gemini', maker: 'Google', provider: 'openai_compatible', baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai', keyUrl: 'https://aistudio.google.com/app/apikey', model: 'gemini-3.8-flash', mark: 'G', color: '#4285f4', blurb: 'Google’s models with a generous free tier in AI Studio.', tags: ['Free tier', 'Fast'], featured: true },
  { id: 'xai', name: 'Grok', maker: 'xAI', provider: 'openai_compatible', baseUrl: 'https://api.x.ai/v1', keyUrl: 'https://console.x.ai', model: '', mark: 'X', color: '#111111', blurb: 'xAI’s Grok models with real-time knowledge.', tags: ['Up to date'], featured: true },
  { id: 'deepseek', name: 'DeepSeek', maker: 'DeepSeek', provider: 'openai_compatible', baseUrl: 'https://api.deepseek.com/v1', keyUrl: 'https://platform.deepseek.com/api_keys', model: 'deepseek-chat', mark: 'D', color: '#4d6bfe', blurb: 'Very low cost per message with strong reasoning.', tags: ['Lowest cost'], featured: true },
  { id: 'mistral', name: 'Mistral', maker: 'Mistral AI', provider: 'openai_compatible', baseUrl: 'https://api.mistral.ai/v1', keyUrl: 'https://console.mistral.ai/api-keys', model: 'mistral-large-latest', mark: 'M', color: '#fa520f', blurb: 'European models, good in French, Spanish and German.', tags: ['EU hosted'], featured: true },
  { id: 'perplexity', name: 'Perplexity Sonar', maker: 'Perplexity', provider: 'openai_compatible', baseUrl: 'https://api.perplexity.ai', keyUrl: 'https://www.perplexity.ai/settings/api', model: 'sonar', mark: 'P', color: '#20808d', blurb: 'Answers with live web search built in.', tags: ['Web search'] },
  { id: 'groq', name: 'Groq', maker: 'Groq', provider: 'openai_compatible', baseUrl: 'https://api.groq.com/openai/v1', keyUrl: 'https://console.groq.com/keys', model: '', mark: 'Gq', color: '#f55036', blurb: 'Open models on very fast hardware, near-instant replies.', tags: ['Fastest', 'Open models'] },
  { id: 'openrouter', name: 'OpenRouter', maker: 'OpenRouter', provider: 'openai_compatible', baseUrl: 'https://openrouter.ai/api/v1', keyUrl: 'https://openrouter.ai/keys', model: 'openrouter/auto', mark: 'OR', color: '#6467f2', blurb: 'One key for hundreds of models from every major lab.', tags: ['Every model'] },
  { id: 'together', name: 'Together AI', maker: 'Together', provider: 'openai_compatible', baseUrl: 'https://api.together.xyz/v1', keyUrl: 'https://api.together.ai/settings/api-keys', model: '', mark: 'T', color: '#0f6fff', blurb: 'Llama, Qwen, DeepSeek and other open models.', tags: ['Open models'] },
  { id: 'fireworks', name: 'Fireworks AI', maker: 'Fireworks', provider: 'openai_compatible', baseUrl: 'https://api.fireworks.ai/inference/v1', keyUrl: 'https://fireworks.ai/account/api-keys', model: '', mark: 'F', color: '#6720ff', blurb: 'Fast hosting for open models.', tags: ['Open models'] },
  { id: 'cerebras', name: 'Cerebras', maker: 'Cerebras', provider: 'openai_compatible', baseUrl: 'https://api.cerebras.ai/v1', keyUrl: 'https://cloud.cerebras.ai', model: '', mark: 'C', color: '#f15a29', blurb: 'Wafer-scale chips: some of the fastest replies available.', tags: ['Fastest'] },
  { id: 'qwen', name: 'Qwen', maker: 'Alibaba Cloud', provider: 'openai_compatible', baseUrl: 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1', keyUrl: 'https://modelstudio.console.alibabacloud.com', model: 'qwen-plus', mark: 'Q', color: '#615ced', blurb: 'Alibaba’s Qwen models, strong in Asian languages.', tags: ['Multilingual'] },
  { id: 'moonshot', name: 'Kimi', maker: 'Moonshot AI', provider: 'openai_compatible', baseUrl: 'https://api.moonshot.ai/v1', keyUrl: 'https://platform.moonshot.ai/console/api-keys', model: '', mark: 'K', color: '#1f1f1f', blurb: 'Long-context Kimi models.', tags: ['Long context'] },
  { id: 'azure', name: 'Azure OpenAI', maker: 'Microsoft', provider: 'openai_compatible', keyUrl: 'https://portal.azure.com', model: '', mark: 'Az', color: '#0078d4', blurb: 'GPT models in your own Azure tenant. Paste your resource’s /openai/v1 URL.', tags: ['Enterprise'] },
  { id: 'custom', name: 'Any OpenAI-compatible API', maker: 'Custom', provider: 'openai_compatible', keyUrl: '', model: '', mark: '+', color: '#4f46e5', blurb: 'vLLM, LM Studio, Ollama behind HTTPS, or any other endpoint.', tags: ['Self-hosted'] },
]

/** Which catalogue entry matches a saved config (for the "Connected" badge). */
export function connectorFor(provider: AiProvider, baseUrl: string | null | undefined): AiConnector | null {
  if (provider === 'openai') return AI_CONNECTORS.find((c) => c.id === 'openai') ?? null
  if (provider === 'anthropic') return AI_CONNECTORS.find((c) => c.id === 'anthropic') ?? null
  const base = (baseUrl ?? '').trim().replace(/\/+$/, '').toLowerCase()
  if (!base) return null
  return AI_CONNECTORS.find((c) => c.baseUrl && base.startsWith(c.baseUrl.toLowerCase())) ?? AI_CONNECTORS.find((c) => c.id === 'custom') ?? null
}

/** AI assistants that can use OrchidBird through its MCP server. */
export interface McpClient { id: string; name: string; mark: string; color: string; steps: string[] }
export const MCP_CLIENTS: McpClient[] = [
  { id: 'claude', name: 'Claude', mark: 'A', color: '#d97757', steps: ['Open Claude → Settings → Connectors → Add custom connector.', 'Paste the server URL and press Add.', 'Sign in to OrchidBird when asked and allow access.'] },
  { id: 'chatgpt', name: 'ChatGPT', mark: 'O', color: '#10a37f', steps: ['Open ChatGPT → Settings → Apps & Connectors → Advanced → turn on Developer mode.', 'Create a connector and paste the server URL, with OAuth sign-in.', 'Sign in to OrchidBird when asked.'] },
  { id: 'claude-code', name: 'Claude Code', mark: '>_', color: '#d97757', steps: ['Make an API key with the mcp:full scope in Settings → API keys.', 'Run: claude mcp add --transport http orchidbird <server URL> --header "Authorization: Bearer <your key>"'] },
  { id: 'cursor', name: 'Cursor', mark: 'Cu', color: '#111111', steps: ['Make an API key with the mcp:full scope in Settings → API keys.', 'Cursor → Settings → MCP → Add server: type "http", the server URL, and an Authorization: Bearer header with your key.'] },
  { id: 'vscode', name: 'VS Code Copilot', mark: 'VS', color: '#0078d4', steps: ['Command palette → "MCP: Add Server" → HTTP.', 'Paste the server URL; sign in to OrchidBird when asked.'] },
  { id: 'gemini', name: 'Gemini CLI', mark: 'G', color: '#4285f4', steps: ['Make an API key with the mcp:full scope.', 'Add an "orchidbird" entry under mcpServers in ~/.gemini/settings.json with httpUrl set to the server URL and an Authorization header.'] },
]
