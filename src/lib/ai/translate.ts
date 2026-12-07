// Translate chat text with the business's own AI key.

export const TRANSLATE_PROMPT = `You translate chat messages between a business and its customers.
Reply with JSON only: {"from": "<language of the input, in English, e.g. French>", "text": "<the translation>"}.
Keep the meaning, tone, names, numbers, prices, links and emojis exactly. Do not add anything.
If the input is already in the target language, return it unchanged.`

export function parseTranslation(raw: string): { from: string | null; text: string } | null {
  const m = raw.match(/\{[\s\S]*\}/)
  if (!m) return null
  try {
    const j = JSON.parse(m[0]) as { from?: unknown; text?: unknown }
    if (typeof j.text !== 'string' || !j.text.trim()) return null
    return { from: typeof j.from === 'string' && j.from.trim() ? j.from.trim().slice(0, 40) : null, text: j.text }
  } catch {
    return null
  }
}

/** The buyer's language from their recent messages, by asking the AI only when needed. */
export function translateRequest(text: string, to: string): string {
  return `Target language: ${to}\n\nText:\n${text.slice(0, 4000)}`
}
