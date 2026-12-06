// ============================================================
// Country-code opt-out for the AI auto-reply bot.
//
// `AI_AUTOREPLY_SKIP_PREFIXES` is a comma-separated list of phone
// prefixes (country codes, digits only, e.g. "91" or "91,971"). Inbound
// messages from contacts whose number starts with one of them are left
// for a human — the bot stays silent. Unset/empty = reply to everyone.
// ============================================================

export function parseSkipPrefixes(raw: string | undefined | null): string[] {
  if (!raw) return []
  return raw
    .split(',')
    .map((p) => p.replace(/\D/g, ''))
    .filter((p) => p.length > 0)
}

export function isPhoneSkipped(
  phone: string | null | undefined,
  prefixes: string[],
): boolean {
  if (!phone || prefixes.length === 0) return false
  const digits = phone.replace(/\D/g, '').replace(/^00/, '')
  return prefixes.some((p) => digits.startsWith(p))
}
