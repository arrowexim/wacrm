// OAuth protected-resource metadata (RFC 9728) for the MCP endpoint.
// Served at /.well-known/oauth-protected-resource via a rewrite.
import { NextResponse } from 'next/server';
import { publicOrigin } from '@/lib/mcp/oauth';

export async function GET(request: Request) {
  const origin = publicOrigin(request);
  return NextResponse.json(
    {
      resource: `${origin}/api/mcp`,
      authorization_servers: [origin],
      bearer_methods_supported: ['header'],
      scopes_supported: ['crm'],
      resource_name: 'OrchidBird CRM',
    },
    { headers: { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' } }
  );
}
