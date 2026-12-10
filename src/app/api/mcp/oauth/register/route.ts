// Dynamic client registration (RFC 7591). Stateless: the client_id is
// a signed record of the client's name and redirect URIs.
import { NextResponse } from 'next/server';
import { isAllowedRedirect, registerClient } from '@/lib/mcp/oauth';
import { checkRateLimit } from '@/lib/rate-limit';
import { caller, trace } from '@/lib/mcp/trace';

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };

export async function POST(request: Request) {
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
  if (!checkRateLimit(`mcp-register:${ip}`, { limit: 20, windowMs: 60_000 }).success) {
    return NextResponse.json({ error: 'slow_down' }, { status: 429, headers: CORS });
  }
  const b = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  trace('register:request', true, `${caller(request)} auth=${String(b?.token_endpoint_auth_method ?? '')} grants=${JSON.stringify(b?.grant_types ?? null)} uris=${JSON.stringify(b?.redirect_uris ?? null)}`);
  const uris = Array.isArray(b?.redirect_uris) ? b.redirect_uris.filter((u): u is string => typeof u === 'string') : [];
  if (!uris.length || uris.length > 10 || !uris.every(isAllowedRedirect)) {
    trace('register', false, 'bad redirect_uris');
    return NextResponse.json({ error: 'invalid_redirect_uri', error_description: 'redirect_uris must be https (or http://localhost)' }, { status: 400, headers: CORS });
  }
  const name = typeof b?.client_name === 'string' && b.client_name.trim() ? b.client_name.trim() : 'MCP client';
  const clientId = registerClient(name, uris);
  trace('register', true, name);
  return NextResponse.json(
    {
      client_id: clientId,
      client_id_issued_at: Math.floor(Date.now() / 1000),
      client_name: name.slice(0, 80),
      redirect_uris: uris,
      grant_types: ['authorization_code'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
    },
    { status: 201, headers: CORS }
  );
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS });
}
