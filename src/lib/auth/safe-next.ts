/**
 * A post-login destination from `?next=`, accepted only when it is a
 * path on this site that is allowed to resume a sign-in (today: the
 * Claude connector's authorize step). Anything else → null, so the
 * parameter can't become an open redirect.
 */
export function safeNextPath(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== 'string') return null;
  if (!raw.startsWith('/') || raw.startsWith('//') || raw.includes('\\')) return null;
  return raw.startsWith('/api/mcp/oauth/authorize?') ? raw : null;
}
