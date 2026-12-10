// ============================================================
// OAuth token endpoint: exchanges an authorization code (+ PKCE
// verifier) for an access token. The token is a fresh API key with
// the `mcp:full` scope, stored hashed in `api_keys` — it appears in
// Settings → API keys as "Claude connector …" and is revoked there.
// ============================================================

import { NextResponse } from 'next/server';

import { generateApiKey } from '@/lib/api-keys/keys';
import { supabaseAdmin } from '@/lib/flows/admin-client';
import { pkceMatches, readClient, readCode } from '@/lib/mcp/oauth';
import { checkRateLimit } from '@/lib/rate-limit';
import { caller, trace } from '@/lib/mcp/trace';

const HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store',
  Pragma: 'no-cache',
};

function oauthError(error: string, description: string, status = 400) {
  trace('token', false, `${status} ${error}: ${description}`);
  return NextResponse.json({ error, error_description: description }, { status, headers: HEADERS });
}

async function readBody(request: Request): Promise<Record<string, string>> {
  const type = request.headers.get('content-type') ?? '';
  if (type.includes('application/json')) {
    const j = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    return Object.fromEntries(Object.entries(j ?? {}).filter(([, v]) => typeof v === 'string')) as Record<string, string>;
  }
  const text = await request.text().catch(() => '');
  return Object.fromEntries(new URLSearchParams(text));
}

export async function POST(request: Request) {
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
  if (!checkRateLimit(`mcp-token:${ip}`, { limit: 30, windowMs: 60_000 }).success) {
    return oauthError('slow_down', 'Too many requests', 429);
  }
  const b = await readBody(request);
  trace('token:request', true, `${caller(request)} ct=${request.headers.get('content-type') ?? ''} grant=${b.grant_type ?? ''} fields=${Object.keys(b).sort().join(',')} basic=${!!request.headers.get('authorization')}`);
  // Public clients may also send client_id via HTTP Basic.
  let clientId = b.client_id ?? '';
  const basic = request.headers.get('authorization');
  if (!clientId && basic?.toLowerCase().startsWith('basic ')) {
    clientId = decodeURIComponent(Buffer.from(basic.slice(6), 'base64').toString('utf8').split(':')[0] ?? '');
  }

  if (b.grant_type !== 'authorization_code') return oauthError('unsupported_grant_type', 'Only authorization_code is supported');
  const client = readClient(clientId);
  if (!client) return oauthError('invalid_client', 'Unknown client', 401);
  const code = readCode(b.code ?? '');
  if (!code) return oauthError('invalid_grant', 'The code is invalid or expired');
  if (code.redirect_uri !== b.redirect_uri || !client.redirect_uris.includes(code.redirect_uri)) {
    return oauthError('invalid_grant', 'redirect_uri does not match');
  }
  if (!pkceMatches(b.code_verifier ?? '', code.challenge)) return oauthError('invalid_grant', 'PKCE check failed');

  const db = supabaseAdmin();
  // The member must still belong to the account and still be admin+.
  const { data: profile } = await db.from('profiles').select('account_id, account_role').eq('user_id', code.user_id).maybeSingle();
  if (!profile || profile.account_id !== code.account_id || !['owner', 'admin'].includes(String(profile.account_role))) {
    return oauthError('invalid_grant', 'This user can no longer connect this account');
  }

  const { plaintext, hash, prefix } = generateApiKey();
  const day = new Date().toISOString().slice(0, 10);
  const { error } = await db.from('api_keys').insert({
    account_id: code.account_id,
    created_by: code.user_id,
    name: `Claude connector (${code.client_name}) ${day}`.slice(0, 80),
    key_prefix: prefix,
    key_hash: hash,
    scopes: ['mcp:full'],
    expires_at: null,
  });
  if (error) {
    console.error('[mcp/oauth/token] key insert failed:', error.message);
    return oauthError('server_error', 'Could not issue a token', 500);
  }
  trace('token', true, `key issued for ${code.client_name}`);
  return NextResponse.json({ access_token: plaintext, token_type: 'Bearer', scope: 'crm' }, { headers: HEADERS });
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: HEADERS });
}
