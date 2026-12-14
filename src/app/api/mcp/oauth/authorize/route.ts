// ============================================================
// OAuth authorize endpoint for the Claude connector.
//
// GET  → validates the request; sends a signed-out user to /login
//        (which comes back here), then shows an Allow / Deny page.
// POST → the Allow / Deny form. On Allow, issues a 5-minute code
//        bound to this user, account, redirect URI and PKCE challenge.
// Only admins and owners can connect, because the connector gets an
// API key with full CRM access.
// ============================================================

import { NextResponse } from 'next/server';

import { getCurrentAccount, UnauthorizedError } from '@/lib/auth/account';
import { hasMinRole } from '@/lib/auth/roles';
import { supabaseAdmin } from '@/lib/flows/admin-client';
import { trace } from '@/lib/mcp/trace';
import { accountAllowed, consentNonce, consentNonceOk, issueCode, publicOrigin, readClient } from '@/lib/mcp/oauth';

const PARAM_KEYS = ['response_type', 'client_id', 'redirect_uri', 'code_challenge', 'code_challenge_method', 'state', 'scope', 'resource'] as const;
type Params = Record<(typeof PARAM_KEYS)[number], string>;

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

function page(title: string, body: string, status = 200): NextResponse {
  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title>
<style>
body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0b0d0c;color:#e8ece9;font:16px/1.5 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;padding:20px}
.card{max-width:420px;width:100%;background:#141816;border:1px solid #26302b;border-radius:16px;padding:28px}
h1{font-size:20px;margin:0 0 6px}p{color:#a9b3ad;margin:8px 0}ul{color:#c9d1cc;padding-left:20px;margin:12px 0}
.row{display:flex;gap:10px;margin-top:22px}button{flex:1;border:0;border-radius:10px;padding:12px;font-size:15px;font-weight:600;cursor:pointer}
.ok{background:#1f9d55;color:#fff}.no{background:#2a312d;color:#e8ece9}.brand{color:#1f9d55;font-weight:700;letter-spacing:.3px;margin-bottom:14px}
.err{color:#ef5350}
</style></head><body><div class="card"><div class="brand">ORCHIDBIRD CRM</div>${body}</div></body></html>`;
  return new NextResponse(html, { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
}

function errorPage(msg: string, status = 400) {
  trace('authorize', false, `${status} ${msg}`);
  return page('Cannot connect', `<h1>Cannot connect</h1><p class="err">${esc(msg)}</p>`, status);
}

function readParams(src: URLSearchParams | FormData): Params {
  const out = {} as Params;
  for (const k of PARAM_KEYS) {
    const v = src.get(k);
    out[k] = typeof v === 'string' ? v : '';
  }
  return out;
}

function canonical(p: Params): string {
  return PARAM_KEYS.map((k) => `${k}=${p[k]}`).join('&');
}

function redirectWith(uri: string, values: Record<string, string>): NextResponse {
  const u = new URL(uri);
  for (const [k, v] of Object.entries(values)) if (v) u.searchParams.set(k, v);
  return NextResponse.redirect(u.toString(), 302);
}

/** Validate client + redirect; returns an error page or the client name. */
function validate(p: Params): { error: NextResponse } | { clientName: string } {
  const client = readClient(p.client_id);
  if (!client) return { error: errorPage('Unknown app. Remove the connector and add it again.') };
  if (!p.redirect_uri || !client.redirect_uris.includes(p.redirect_uri)) return { error: errorPage('The return address does not match this app.') };
  if (p.response_type !== 'code') trace('authorize', false, `response_type=${p.response_type}`);
  if (p.code_challenge_method !== 'S256' || !/^[A-Za-z0-9_-]{43}$/.test(p.code_challenge)) trace('authorize', false, `pkce method=${p.code_challenge_method} len=${p.code_challenge.length}`);
  if (p.response_type !== 'code') return { error: redirectWith(p.redirect_uri, { error: 'unsupported_response_type', state: p.state }) };
  if (p.code_challenge_method !== 'S256' || !/^[A-Za-z0-9_-]{43}$/.test(p.code_challenge)) {
    return { error: redirectWith(p.redirect_uri, { error: 'invalid_request', error_description: 'PKCE S256 is required', state: p.state }) };
  }
  return { clientName: client.name };
}

async function firstAccountId(): Promise<string | null> {
  const { data } = await supabaseAdmin().from('accounts').select('id').order('created_at', { ascending: true }).limit(1).maybeSingle();
  return (data?.id as string | undefined) ?? null;
}

async function loadUser() {
  try {
    return await getCurrentAccount();
  } catch (err) {
    if (err instanceof UnauthorizedError) return null;
    throw err;
  }
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const p = readParams(url.searchParams);
  const v = validate(p);
  if ('error' in v) return v.error;

  const ctx = await loadUser();
  trace('authorize:get', true, ctx ? 'signed in' : 'sent to login');
  if (!ctx) {
    const login = new URL('/login', publicOrigin(request));
    login.searchParams.set('next', `${url.pathname}${url.search}`);
    return NextResponse.redirect(login.toString(), 302);
  }
  if (!hasMinRole(ctx.role, 'admin')) return errorPage('Only an admin or the owner of this CRM account can connect Claude.', 403);
  if (!accountAllowed(ctx.accountId, await firstAccountId())) return errorPage('The Claude connector is not available for this account yet.', 403);

  trace('authorize:consent-shown', true, v.clientName);
  const nonce = consentNonce(ctx.userId, canonical(p));
  const hidden = PARAM_KEYS.map((k) => `<input type="hidden" name="${k}" value="${esc(p[k])}">`).join('');
  return page(
    'Connect Claude',
    `<h1>Allow ${esc(v.clientName)} to use your CRM?</h1>
<p>Account: <b>${esc(ctx.account.name)}</b></p>
<p>Claude will be able to:</p>
<ul><li>Read and update contacts, leads, tasks, products, stock, orders and invoices</li>
<li>Read WhatsApp chats and send messages for you</li>
<li>Create email campaigns, social posts and manage ads</li></ul>
<p>You can disconnect any time in Settings → API keys.</p>
<form method="post"><input type="hidden" name="nonce" value="${esc(nonce)}">${hidden}
<div class="row"><button class="no" name="decision" value="deny">Deny</button><button class="ok" name="decision" value="allow">Allow</button></div></form>`
  );
}

export async function POST(request: Request) {
  // CSRF: the form must come from our own page (the nonce below also
  // ties it to this user and these exact parameters).
  const origin = request.headers.get('origin');
  if (origin && origin !== 'null') {
    let ok = false;
    try {
      ok = new URL(origin).host === new URL(publicOrigin(request)).host;
    } catch {
      ok = false;
    }
    if (!ok) return errorPage('Request blocked.', 403);
  }
  const form = await request.formData().catch(() => null);
  if (!form) return errorPage('Bad request.');
  const p = readParams(form);
  const v = validate(p);
  if ('error' in v) return v.error;

  const ctx = await loadUser();
  if (!ctx) return errorPage('Your session ended. Start connecting again from Claude.', 401);
  const nonce = form.get('nonce');
  if (typeof nonce !== 'string' || !consentNonceOk(nonce, ctx.userId, canonical(p))) return errorPage('This page expired. Start connecting again from Claude.');
  if (form.get('decision') !== 'allow') trace('authorize', false, 'user pressed Deny');
  if (form.get('decision') !== 'allow') return redirectWith(p.redirect_uri, { error: 'access_denied', state: p.state });
  if (!hasMinRole(ctx.role, 'admin')) return errorPage('Only an admin or the owner can connect Claude.', 403);
  if (!accountAllowed(ctx.accountId, await firstAccountId())) return errorPage('The Claude connector is not available for this account yet.', 403);

  const code = issueCode({ account_id: ctx.accountId, user_id: ctx.userId, client_name: v.clientName, redirect_uri: p.redirect_uri, challenge: p.code_challenge });
  trace('authorize:allowed', true, `redirect to ${new URL(p.redirect_uri).host}`);
  return redirectWith(p.redirect_uri, { code, state: p.state });
}
