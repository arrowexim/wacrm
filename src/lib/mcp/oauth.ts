// ============================================================
// OAuth 2.1 for the hosted MCP connector (Claude custom connector).
//
// Stateless by design: client ids (dynamic client registration) and
// authorization codes are HMAC-signed blobs, so no new table is
// needed. The access token handed back is an ordinary API key
// (`wacrm_live_…`) with the `mcp:full` scope, stored hashed in
// `api_keys` like any other key, so it shows in Settings → API keys
// and can be revoked there.
//
// Codes live 5 minutes and need the PKCE verifier (S256), so a code
// seen in a redirect is useless on its own.
// ============================================================

import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

const CODE_TTL_MS = 5 * 60_000;

function signingKey(): Buffer {
  const k = process.env.ENCRYPTION_KEY;
  if (!k) throw new Error('ENCRYPTION_KEY is not set');
  // Derive a separate key so MCP signatures never reuse the raw
  // encryption key material.
  return createHmac('sha256', Buffer.from(k, 'hex')).update('mcp-oauth-v1').digest();
}

function b64url(buf: Buffer | string): string {
  return Buffer.from(buf).toString('base64url');
}

/** Sign a JSON payload into `<payload>.<sig>`. */
export function signBlob(payload: Record<string, unknown>): string {
  const body = b64url(JSON.stringify(payload));
  const sig = createHmac('sha256', signingKey()).update(body).digest('base64url');
  return `${body}.${sig}`;
}

/** Verify and decode a signed blob; null if tampered or malformed. */
export function verifyBlob<T = Record<string, unknown>>(token: string): T | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const expected = createHmac('sha256', signingKey()).update(body).digest();
  let given: Buffer;
  try {
    given = Buffer.from(sig, 'base64url');
  } catch {
    return null;
  }
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    return JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as T;
  } catch {
    return null;
  }
}

// ---------- redirect URIs ----------

/** Only https redirects, plus http on localhost (desktop clients). */
export function isAllowedRedirect(uri: string): boolean {
  try {
    const u = new URL(uri);
    if (u.hash) return false;
    if (u.protocol === 'https:') return true;
    return u.protocol === 'http:' && (u.hostname === 'localhost' || u.hostname === '127.0.0.1');
  } catch {
    return false;
  }
}

// ---------- clients (dynamic registration) ----------

export interface ClientInfo {
  t: 'client';
  name: string;
  redirect_uris: string[];
}

export function registerClient(name: string, redirectUris: string[]): string {
  return signBlob({ t: 'client', name: name.slice(0, 80), redirect_uris: redirectUris });
}

export function readClient(clientId: string): ClientInfo | null {
  const c = verifyBlob<ClientInfo>(clientId);
  return c && c.t === 'client' && Array.isArray(c.redirect_uris) ? c : null;
}

// ---------- authorization codes ----------

export interface CodeInfo {
  t: 'code';
  account_id: string;
  user_id: string;
  client_name: string;
  redirect_uri: string;
  challenge: string;
  exp: number;
}

export function issueCode(c: Omit<CodeInfo, 't' | 'exp'>, now = Date.now()): string {
  return signBlob({ t: 'code', ...c, exp: now + CODE_TTL_MS });
}

export function readCode(code: string, now = Date.now()): CodeInfo | null {
  const c = verifyBlob<CodeInfo>(code);
  if (!c || c.t !== 'code' || typeof c.exp !== 'number' || c.exp < now) return null;
  return c;
}

/** PKCE S256: base64url(sha256(verifier)) must equal the challenge. */
export function pkceMatches(verifier: string, challenge: string): boolean {
  if (!/^[A-Za-z0-9._~-]{43,128}$/.test(verifier)) return false;
  const got = createHash('sha256').update(verifier).digest('base64url');
  return got.length === challenge.length && timingSafeEqual(Buffer.from(got), Buffer.from(challenge));
}

// ---------- consent form nonce (CSRF) ----------

export function consentNonce(userId: string, params: string, now = Date.now()): string {
  return signBlob({ t: 'consent', u: userId, p: createHash('sha256').update(params).digest('hex'), exp: now + 10 * 60_000 });
}

export function consentNonceOk(nonce: string, userId: string, params: string, now = Date.now()): boolean {
  const n = verifyBlob<{ t: string; u: string; p: string; exp: number }>(nonce);
  return !!n && n.t === 'consent' && n.u === userId && n.exp >= now && n.p === createHash('sha256').update(params).digest('hex');
}

// ---------- which accounts may connect ----------

/**
 * Rollout gate. Set MCP_OPEN_TO_ALL=true to let every account
 * connect; otherwise only the ids in MCP_ACCOUNT_IDS (comma list), or
 * — when that is unset — the first account created (the owner's).
 */
export function accountAllowed(accountId: string, firstAccountId: string | null): boolean {
  if (process.env.MCP_OPEN_TO_ALL === 'true') return true;
  const list = (process.env.MCP_ACCOUNT_IDS ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  if (list.length) return list.includes(accountId);
  return !!firstAccountId && firstAccountId === accountId;
}

/** Public origin of this deploy, for metadata documents. */
export function publicOrigin(request: Request): string {
  // MCP_BASE_URL keeps the Claude connector on the address it was added with.
  const env = process.env.MCP_BASE_URL?.trim() || process.env.NEXT_PUBLIC_SITE_URL?.trim() || process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (env) return env.replace(/\/+$/, '');
  const h = request.headers;
  const host = h.get('x-forwarded-host') ?? h.get('host');
  const proto = h.get('x-forwarded-proto') ?? 'https';
  return host ? `${proto}://${host}` : new URL(request.url).origin;
}
