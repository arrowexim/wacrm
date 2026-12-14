// POST /api/ai/models (admin): list the models the account's key can use,
// straight from the provider, so the model box never goes stale.
// Body: { provider, base_url?, api_key? }. Without api_key, the saved key is
// used when it belongs to the same provider and endpoint. Keys are never returned.
import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from '@/lib/rate-limit'
import { decrypt } from '@/lib/whatsapp/encryption'
import { normalizeOpenAiCompatibleBaseUrl } from '@/lib/ai/providers/openai-compatible'
import { canReuseStoredAiKey } from '@/lib/ai/stored-key'
import { AiError, type AiProvider } from '@/lib/ai/types'

const SKIP = /(embed|whisper|tts|dall-e|image|moderation|audio|realtime|transcribe|search-preview|rerank|guard|vision-preview)/i

export async function POST(request: Request) {
  try {
    const { supabase, accountId, userId } = await requireRole('admin')
    const limit = checkRateLimit(`ai-models:${userId}`, RATE_LIMITS.adminAction)
    if (!limit.success) return rateLimitResponse(limit)
    const body = (await request.json().catch(() => null)) as { provider?: string; base_url?: string; api_key?: string } | null
    const provider = body?.provider as AiProvider
    if (provider !== 'openai' && provider !== 'anthropic' && provider !== 'openai_compatible') return NextResponse.json({ error: 'Pick a provider.' }, { status: 400 })
    let base = ''
    if (provider === 'openai_compatible') {
      try {
        base = normalizeOpenAiCompatibleBaseUrl(String(body?.base_url ?? ''))
      } catch (err) {
        return NextResponse.json({ error: err instanceof AiError ? err.message : 'Check the base URL.' }, { status: 400 })
      }
    }
    let key = typeof body?.api_key === 'string' ? body.api_key.trim() : ''
    if (!key) {
      const { data } = await supabase.from('ai_configs').select('provider, base_url, api_key').eq('account_id', accountId).maybeSingle()
      if (data?.api_key && canReuseStoredAiKey(data, provider, provider === 'openai_compatible' ? base : null)) key = decrypt(data.api_key)
    }
    if (!key) return NextResponse.json({ error: 'Paste the API key first.' }, { status: 400 })

    const url = provider === 'openai' ? 'https://api.openai.com/v1/models' : provider === 'anthropic' ? 'https://api.anthropic.com/v1/models?limit=100' : `${base}/models`
    const headers: Record<string, string> =
      provider === 'anthropic' ? { 'x-api-key': key, 'anthropic-version': '2023-06-01' } : { Authorization: `Bearer ${key}` }
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(15_000), redirect: 'error' }).catch(() => null)
    if (!res) return NextResponse.json({ error: 'Could not reach the provider.' }, { status: 502 })
    if (res.status === 401 || res.status === 403) return NextResponse.json({ error: 'The provider did not accept this key.' }, { status: 400 })
    if (!res.ok) return NextResponse.json({ error: `The provider answered ${res.status}. Type the model name instead.` }, { status: 502 })
    const j = (await res.json().catch(() => null)) as { data?: { id?: unknown; created?: unknown; created_at?: unknown }[]; models?: { id?: unknown; name?: unknown }[] } | null
    const rows = (j?.data ?? j?.models ?? []) as { id?: unknown; name?: unknown; created?: unknown; created_at?: unknown }[]
    const ids = rows
      .map((m) => ({ id: String(m.id ?? m.name ?? '').replace(/^models\//, ''), at: Number(m.created ?? (m.created_at ? Date.parse(String(m.created_at)) / 1000 : 0)) || 0 }))
      .filter((m) => m.id && m.id.length <= 120 && !SKIP.test(m.id))
      .sort((a, b) => b.at - a.at || a.id.localeCompare(b.id))
      .map((m) => m.id)
    return NextResponse.json({ models: [...new Set(ids)].slice(0, 300) })
  } catch (err) {
    return toErrorResponse(err)
  }
}
