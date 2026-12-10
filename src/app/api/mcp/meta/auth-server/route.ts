// OAuth authorization-server metadata (RFC 8414).
// Served at /.well-known/oauth-authorization-server via a rewrite.
import { NextResponse } from 'next/server';
import { publicOrigin } from '@/lib/mcp/oauth';

export async function GET(request: Request) {
  const origin = publicOrigin(request);
  return NextResponse.json(
    {
      issuer: origin,
      authorization_endpoint: `${origin}/api/mcp/oauth/authorize`,
      token_endpoint: `${origin}/api/mcp/oauth/token`,
      registration_endpoint: `${origin}/api/mcp/oauth/register`,
      response_types_supported: ['code'],
      grant_types_supported: ['authorization_code'],
      code_challenge_methods_supported: ['S256'],
      token_endpoint_auth_methods_supported: ['none'],
      scopes_supported: ['crm'],
    },
    { headers: { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' } }
  );
}
