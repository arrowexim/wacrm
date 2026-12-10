import { describe, expect, it } from 'vitest';
import { handleRpc, TOOLS } from './server';
import type { ToolContext } from './types';

const ctx = { db: {} as ToolContext['db'], accountId: 'acc', userId: 'user' };

describe('MCP server', () => {
  it('negotiates the protocol version', async () => {
    const r = (await handleRpc({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26' } }, ctx)) as { result: { protocolVersion: string } };
    expect(r.result.protocolVersion).toBe('2025-03-26');
    const r2 = (await handleRpc({ jsonrpc: '2.0', id: 2, method: 'initialize', params: { protocolVersion: '1999-01-01' } }, ctx)) as { result: { protocolVersion: string } };
    expect(r2.result.protocolVersion).toBe('2025-06-18');
  });

  it('returns nothing for notifications', async () => {
    expect(await handleRpc({ jsonrpc: '2.0', method: 'notifications/initialized' }, ctx)).toBeNull();
  });

  it('lists unique, valid tools with annotations', async () => {
    const r = (await handleRpc({ jsonrpc: '2.0', id: 3, method: 'tools/list' }, ctx)) as { result: { tools: Array<{ name: string; inputSchema: { type: string }; annotations: { readOnlyHint: boolean; openWorldHint: boolean } }> } };
    const names = r.result.tools.map((t) => t.name);
    expect(new Set(names).size).toBe(names.length);
    expect(names[0]).toBe('crm_overview');
    for (const t of r.result.tools) {
      expect(t.name).toMatch(/^[a-z_]{3,64}$/);
      expect(t.inputSchema.type).toBe('object');
    }
    const send = r.result.tools.find((t) => t.name === 'send_whatsapp_message')!;
    expect(send.annotations.openWorldHint).toBe(true);
    expect(send.annotations.readOnlyHint).toBe(false);
  });

  it('covers every requested area', () => {
    const names = TOOLS.map((t) => t.name);
    for (const n of ['search_contacts', 'save_lead', 'save_task', 'send_whatsapp_message', 'list_products', 'adjust_stock', 'list_orders', 'list_invoices', 'create_email_campaign', 'create_social_post', 'list_ad_campaigns']) {
      expect(names).toContain(n);
    }
  });

  it('reports bad input as a tool error, not a crash', async () => {
    const r = (await handleRpc({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'get_contact', arguments: { contact_id: 'nope' } } }, ctx)) as { result: { isError: boolean; content: Array<{ text: string }> } };
    expect(r.result.isError).toBe(true);
    expect(r.result.content[0].text).toMatch(/UUID/);
  });

  it('rejects unknown methods', async () => {
    const r = (await handleRpc({ jsonrpc: '2.0', id: 5, method: 'nope' }, ctx)) as { error: { code: number } };
    expect(r.error.code).toBe(-32601);
  });
});
