import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from '@/lib/rate-limit'
import { loadAiConfig } from '@/lib/ai/config'
import { generateReply } from '@/lib/ai/generate'
import { logAiUsage } from '@/lib/ai/usage'
import { supabaseAdmin } from '@/lib/ai/admin-client'
import { AiError } from '@/lib/ai/types'
import { cleanContent } from '@/lib/site/content'
import { cleanDoc } from '@/lib/site/doc'
import { usesHairCatalog } from '@/lib/account/hair-catalog'
import { loadStore } from '@/lib/site/data'
import { batches, collectStrings, languageOf, parseTranslations, TRANSLATE_SITE_PROMPT } from '@/lib/site/markets'

export const maxDuration = 120
/** Batches per request; the editor calls again until nothing is left. */
const PER_CALL = 3

/**
 * POST /api/site/translate  (admin)
 * Body: { lang, redo?: boolean }
 * Translates the live store's text that has no translation yet (or all of
 * it with redo, on the first call), a few batches per call, and saves.
 * Returns { done, remaining, total }.
 */
export async function POST(request: Request) {
  try {
    const { accountId, userId } = await requireRole('admin')
    const limit = checkRateLimit(`site-translate:${userId}`, RATE_LIMITS.aiDraftAccount)
    if (!limit.success) return rateLimitResponse(limit)
    const b = (await request.json().catch(() => null)) as { lang?: unknown; redo?: unknown } | null
    const lang = languageOf(typeof b?.lang === 'string' ? b.lang : null)
    if (!lang) return NextResponse.json({ error: 'Pick a language.' }, { status: 400 })

    const db = supabaseAdmin()
    const config = await loadAiConfig(db, accountId, { requireActive: false }).catch(() => null)
    if (!config) return NextResponse.json({ error: 'Add your AI key in Settings → AI to translate.', code: 'ai_not_configured' }, { status: 400 })

    const { data: link, error } = await db.from('catalogue_links').select('title, whatsapp, site, store_content').eq('account_id', accountId).maybeSingle()
    if (error || !link) return NextResponse.json({ error: error?.message ?? 'Set up your store first.' }, { status: error ? 500 : 400 })
    const raw = (link.store_content ?? {}) as { prefs?: { password_hash?: string } }
    const content = cleanContent(link.store_content, raw.prefs?.password_hash ?? '')
    if (!content.markets.languages.includes(lang.code)) return NextResponse.json({ error: `Turn on ${lang.name} and save first.` }, { status: 400 })

    const store = await loadStore(db, { account_id: accountId, title: link.title, whatsapp: link.whatsapp })
    const all = collectStrings(cleanDoc(link.site, { title: store.title, hair: await usesHairCatalog(db, accountId) }), content, {
      products: store.products,
      collections: store.collections,
      priceRows: store.priceRows,
    })
    all.push(store.sampleKit.label)
    const texts = [...new Set(all)]
    const map = b?.redo === true ? {} : { ...(content.markets.translations[lang.code] ?? {}) }
    const missing = texts.filter((t) => !map[t])

    let done = 0
    try {
      for (const batch of batches(missing).slice(0, PER_CALL)) {
        const r = await generateReply({
          config,
          systemPrompt: TRANSLATE_SITE_PROMPT,
          messages: [{ role: 'user', content: `Target language: ${lang.name}\n\n${JSON.stringify(batch)}` }],
          maxTokens: 8000,
        })
        void logAiUsage(db, { accountId, conversationId: null, mode: 'draft', provider: config.provider, model: config.model, usage: r.usage })
        const out = parseTranslations(r.text, batch.length)
        if (!out) {
          if (!done) return NextResponse.json({ error: 'The AI answer could not be read. Try again.' }, { status: 502 })
          break
        }
        batch.forEach((t, i) => {
          if (out[i]?.trim()) map[t] = out[i].trim()
        })
        done += batch.length
      }
    } catch (err) {
      if (err instanceof AiError && !done) return NextResponse.json({ error: err.message, code: err.code }, { status: err.status })
      if (!(err instanceof AiError)) throw err
    }

    // Keep only translations of text the store still has.
    const keep = new Set(texts)
    const translations = { ...content.markets.translations, [lang.code]: Object.fromEntries(Object.entries(map).filter(([k]) => keep.has(k))) }
    const next = cleanContent({ ...content, markets: { ...content.markets, translations } }, content.prefs.password_hash)
    const { error: saveErr } = await db.from('catalogue_links').update({ store_content: next, updated_at: new Date().toISOString() }).eq('account_id', accountId)
    if (saveErr) return NextResponse.json({ error: saveErr.message }, { status: 500 })
    const left = texts.filter((t) => !next.markets.translations[lang.code]?.[t]).length
    return NextResponse.json({ done, remaining: left, total: texts.length })
  } catch (err) {
    return toErrorResponse(err)
  }
}
