import { createHash } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  accountAllowed, consentNonce, consentNonceOk, isAllowedRedirect, issueCode, pkceMatches,
  readClient, readCode, registerClient, signBlob, verifyBlob,
} from './oauth';

beforeAll(() => {
  process.env.ENCRYPTION_KEY = 'a'.repeat(64);
});

describe('signed blobs', () => {
  it('round-trips and rejects tampering', () => {
    const t = signBlob({ a: 1 });
    expect(verifyBlob(t)).toEqual({ a: 1 });
    const [body, sig] = t.split('.');
    const forged = Buffer.from(JSON.stringify({ a: 2 })).toString('base64url');
    expect(verifyBlob(`${forged}.${sig}`)).toBeNull();
    expect(verifyBlob(`${body}.x${sig}`)).toBeNull();
    expect(verifyBlob('nonsense')).toBeNull();
  });
});

describe('clients', () => {
  it('keeps redirect uris inside the client id', () => {
    const id = registerClient('Claude', ['https://claude.ai/api/mcp/auth_callback']);
    expect(readClient(id)?.redirect_uris).toEqual(['https://claude.ai/api/mcp/auth_callback']);
  });
  it('does not accept a code as a client id', () => {
    const code = issueCode({ account_id: 'a', user_id: 'u', client_name: 'c', redirect_uri: 'https://x', challenge: 'c' });
    expect(readClient(code)).toBeNull();
  });
  it('allows https and localhost redirects only', () => {
    expect(isAllowedRedirect('https://claude.ai/cb')).toBe(true);
    expect(isAllowedRedirect('http://localhost:6274/cb')).toBe(true);
    expect(isAllowedRedirect('http://evil.com/cb')).toBe(false);
    expect(isAllowedRedirect('javascript:alert(1)')).toBe(false);
  });
});

describe('codes + PKCE', () => {
  it('expires codes', () => {
    const now = Date.now();
    const code = issueCode({ account_id: 'a', user_id: 'u', client_name: 'c', redirect_uri: 'https://x', challenge: 'c' }, now);
    expect(readCode(code, now + 60_000)?.account_id).toBe('a');
    expect(readCode(code, now + 6 * 60_000)).toBeNull();
  });
  it('checks the S256 verifier', () => {
    const verifier = 'v'.repeat(50);
    const challenge = createHash('sha256').update(verifier).digest('base64url');
    expect(pkceMatches(verifier, challenge)).toBe(true);
    expect(pkceMatches('w'.repeat(50), challenge)).toBe(false);
    expect(pkceMatches('short', challenge)).toBe(false);
  });
});

describe('consent nonce', () => {
  it('binds user and params', () => {
    const n = consentNonce('u1', 'p=1');
    expect(consentNonceOk(n, 'u1', 'p=1')).toBe(true);
    expect(consentNonceOk(n, 'u2', 'p=1')).toBe(false);
    expect(consentNonceOk(n, 'u1', 'p=2')).toBe(false);
  });
});

describe('accountAllowed', () => {
  it('defaults to the first account only', () => {
    delete process.env.MCP_OPEN_TO_ALL;
    delete process.env.MCP_ACCOUNT_IDS;
    expect(accountAllowed('first', 'first')).toBe(true);
    expect(accountAllowed('other', 'first')).toBe(false);
  });
  it('opens to everyone with MCP_OPEN_TO_ALL', () => {
    process.env.MCP_OPEN_TO_ALL = 'true';
    expect(accountAllowed('other', 'first')).toBe(true);
    delete process.env.MCP_OPEN_TO_ALL;
  });
  it('uses the MCP_ACCOUNT_IDS list when set', () => {
    process.env.MCP_ACCOUNT_IDS = 'x, y';
    expect(accountAllowed('y', 'first')).toBe(true);
    expect(accountAllowed('first', 'first')).toBe(false);
    delete process.env.MCP_ACCOUNT_IDS;
  });
});
