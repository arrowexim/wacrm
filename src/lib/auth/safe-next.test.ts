import { describe, expect, it } from 'vitest';
import { safeNextPath } from './safe-next';

describe('safeNextPath', () => {
  it('allows the connector authorize step', () => {
    expect(safeNextPath('/api/mcp/oauth/authorize?client_id=x')).toBe('/api/mcp/oauth/authorize?client_id=x');
  });
  it('allows pages of the app, with their query', () => {
    expect(safeNextPath('/leads/abc?tab=notes')).toBe('/leads/abc?tab=notes');
    expect(safeNextPath('/inbox')).toBe('/inbox');
  });
  it.each(['/inbox/../api/account', '/inboxes', '/api/account', '/login', '/inbox/..//evil.com'])('rejects non-app path %s', (v) => {
    expect(safeNextPath(v)).toBeNull();
  });
  it.each(['https://evil.com', '//evil.com/api/mcp/oauth/authorize?x', '/home', '', null, '/\\evil.com'])('rejects %s', (v) => {
    expect(safeNextPath(v as string | null)).toBeNull();
  });
});
