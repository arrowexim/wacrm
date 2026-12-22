/** Signed-in areas of the app. middleware.ts sends signed-out visitors of these to /login. */
export const PROTECTED_PATHS = ['/home', '/social', '/ads', '/dashboard', '/inbox', '/mail', '/contacts', '/broadcasts', '/email-campaigns', '/automations', '/agents', '/notifications', '/settings', '/export', '/app', '/products', '/leads', '/tasks', '/channels', '/invoices', '/finance', '/buyers', '/analytics', '/brief', '/share', '/outbox', '/site-editor', '/theme-demo', '/apps', '/store', '/help']

/** Where sign-in lands anyway: no need to remember these. */
const HOME_PATHS: ReadonlySet<string> = new Set(['/home', '/app'])

/**
 * A post-login destination from `?next=`, accepted only when it is a
 * path on this site that is allowed to resume a sign-in: the Claude
 * connector's authorize step, or a signed-in page of the app. Anything
 * else → null, so the parameter can't become an open redirect.
 */
export function safeNextPath(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== 'string') return null;
  if (!raw.startsWith('/') || raw.startsWith('//') || raw.includes('\\')) return null;
  if (raw.startsWith('/api/mcp/oauth/authorize?')) return raw;
  let url: URL;
  try {
    url = new URL(raw, 'http://x');
  } catch {
    return null;
  }
  // Compare the resolved path, so "/inbox/../api/…" can't slip through.
  if (url.origin !== 'http://x') return null;
  if (HOME_PATHS.has(url.pathname)) return null;
  const ok = PROTECTED_PATHS.some((p) => url.pathname === p || url.pathname.startsWith(`${p}/`));
  return ok ? `${url.pathname}${url.search}` : null;
}
