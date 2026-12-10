import { describe, expect, it } from 'vitest';
import { safeNextPath } from './safe-next';

describe('safeNextPath', () => {
  it('allows the connector authorize step', () => {
    expect(safeNextPath('/api/mcp/oauth/authorize?client_id=x')).toBe('/api/mcp/oauth/authorize?client_id=x');
  });
  it.each(['https://evil.com', '//evil.com/api/mcp/oauth/authorize?x', '/home', '', null, '/\\evil.com'])('rejects %s', (v) => {
    expect(safeNextPath(v as string | null)).toBeNull();
  });
});
