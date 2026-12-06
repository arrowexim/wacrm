// ============================================================
// Short "thanks / ok" messages need no written answer.
//
// Since Oct 2026 Meta bills every reply sent in the customer service
// window, but emoji reactions are free. When a customer only says
// "thanks", "ok", 👍 and the like, the auto-reply bot reacts to that
// message instead of spending a paid reply.
// ============================================================

const ACK_PHRASES = new Set([
  'ok', 'okay', 'okey', 'okk', 'okkk', 'k', 'kk', 'oki', 'okie',
  'thanks', 'thank you', 'thankyou', 'thanku', 'thank u', 'thanx', 'thnx',
  'thx', 'ty', 'tq', 'tnx', 'thanks a lot', 'thank you so much',
  'thanks so much', 'many thanks', 'thank you very much', 'ok thanks',
  'ok thank you', 'okay thanks', 'okay thank you', 'thanks ok', 'noted',
  'noted thanks', 'got it', 'got it thanks', 'alright', 'all right', 'fine',
  'sure', 'great', 'perfect', 'cool', 'nice', 'good', 'welcome',
  'you are welcome', 'youre welcome', 'np', 'no problem', 'yes ok',
  'great thanks', 'perfect thanks', 'cool thanks', 'nice thanks',
  'merci', 'gracias', 'obrigado', 'obrigada', 'danke', 'shukran',
])

/** Reaction used for acknowledgements. */
export const ACK_REACTION_EMOJI = '👍'

/**
 * True when the text is only a short acknowledgement (or only emoji) that
 * the bot can answer with a free reaction instead of a paid reply.
 */
export function isSimpleAcknowledgement(text: string | null | undefined): boolean {
  if (!text) return false
  const trimmed = text.trim()
  if (trimmed.length === 0 || trimmed.length > 40) return false

  // Emoji-only messages (👍, 🙏, ❤️, 😊 …).
  const withoutEmoji = trimmed.replace(
    /[\p{Extended_Pictographic}\p{Emoji_Modifier}‍️\s]/gu,
    '',
  )
  if (withoutEmoji.length === 0) return true

  const normalized = trimmed
    .toLowerCase()
    .replace(/[\p{Extended_Pictographic}\p{Emoji_Modifier}‍️]/gu, ' ')
    .replace(/[^\p{L}\p{N}\s]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
  return ACK_PHRASES.has(normalized)
}
