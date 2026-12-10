// ============================================================
// POST /api/mcp — hosted MCP server (Claude custom connector).
//
// Auth: `Authorization: Bearer wacrm_live_…` with the `mcp:full`
// scope. Claude gets that key through the OAuth flow under
// /api/mcp/oauth/*; a key made by hand in Settings → API keys with
// that scope works too (e.g. for Claude Code).
// ============================================================

import { NextResponse } from 'next/server';

import { requireApiKey } from '@/lib/auth/api-context';
import { ApiError } from '@/lib/api/v1/respond';
import { resolveAuditUserId } from '@/lib/api/v1/contacts';
import { handleRpc } from '@/lib/mcp/server';
import { publicOrigin } from '@/lib/mcp/oauth';
import { caller, trace } from '@/lib/mcp/trace';

export const maxDuration = 120;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type, Mcp-Protocol-Version, Mcp-Session-Id',
  'Access-Control-Expose-Headers': 'WWW-Authenticate',
};

function authChallenge(request: Request, status: number, message: string) {
  trace('mcp:auth', false, `${status} ${message} ${caller(request)} hasAuth=${!!request.headers.get('authorization')}`);
  const meta = `${publicOrigin(request)}/.well-known/oauth-protected-resource`;
  return NextResponse.json(
    { jsonrpc: '2.0', id: null, error: { code: -32001, message } },
    { status, headers: { ...CORS, 'WWW-Authenticate': `Bearer resource_metadata="${meta}"` } }
  );
}

export async function POST(request: Request) {
  let ctx;
  try {
    ctx = await requireApiKey(request, 'mcp:full');
  } catch (err) {
    if (err instanceof ApiError) {
      if (err.status === 429) return NextResponse.json({ jsonrpc: '2.0', id: null, error: { code: -32002, message: err.message } }, { status: 429, headers: { ...CORS, ...err.headers } });
      return authChallenge(request, err.status === 403 ? 403 : 401, err.message);
    }
    return authChallenge(request, 401, 'Unauthorized');
  }

  const body = await request.json().catch(() => undefined);
  if (body === undefined) {
    return NextResponse.json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }, { status: 400, headers: CORS });
  }

  const methods = (Array.isArray(body) ? body : [body]).map((m) => (m as { method?: string })?.method ?? '?').join(',');
  trace('mcp:call', true, methods);
  const userId = ctx.createdBy ?? (await resolveAuditUserId(ctx.supabase, ctx.accountId));
  const toolCtx = { db: ctx.supabase, accountId: ctx.accountId, userId };

  if (Array.isArray(body)) {
    const out = (await Promise.all(body.map((m) => handleRpc(m, toolCtx)))).filter((r) => r !== null);
    return out.length ? NextResponse.json(out, { headers: CORS }) : new NextResponse(null, { status: 202, headers: CORS });
  }
  const res = await handleRpc(body, toolCtx);
  if (!res) return new NextResponse(null, { status: 202, headers: CORS });
  return NextResponse.json(res, { headers: CORS });
}

// No server-initiated stream: clients fall back to POST-only.
export async function GET(request: Request) {
  trace('mcp:get', false, `405 ${caller(request)} accept=${request.headers.get('accept') ?? ''}`);
  return new NextResponse(null, { status: 405, headers: { ...CORS, Allow: 'POST' } });
}

export async function DELETE() {
  return new NextResponse(null, { status: 405, headers: { ...CORS, Allow: 'POST' } });
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS });
}
