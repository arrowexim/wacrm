// ============================================================
// Minimal stateless MCP server (Streamable HTTP, JSON responses).
//
// Implements the parts of the protocol a remote connector needs:
// initialize, ping, tools/list, tools/call, and notifications. No
// sessions or SSE streams: every tool call is a plain request →
// JSON response, which suits serverless-style hosting.
// ============================================================

import { ToolError, type Args, type ToolContext, type ToolDef } from './types';
import { peopleTools } from './tools/people';
import { whatsappTools } from './tools/whatsapp';
import { commerceTools } from './tools/commerce';
import { marketingTools } from './tools/marketing';

export const SUPPORTED_VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'] as const;
const SITE = (process.env.NEXT_PUBLIC_SITE_URL?.trim() || 'https://crm.arrowexim.com').replace(/\/+$/, '');
export const SERVER_INFO = {
  name: 'orchidra-crm',
  title: 'OrchidBird CRM',
  version: '1.0.0',
  websiteUrl: SITE,
  icons: [
    { src: `${SITE}/brand/orchidra-mark-512.png`, mimeType: 'image/png', sizes: ['512x512'] },
    { src: `${SITE}/brand/orchidra-mark-192.png`, mimeType: 'image/png', sizes: ['192x192'] },
  ],
};

export const TOOLS: ToolDef[] = [...marketingTools.slice(0, 1), ...peopleTools, ...whatsappTools, ...commerceTools, ...marketingTools.slice(1)];
const BY_NAME = new Map(TOOLS.map((t) => [t.name, t]));

const INSTRUCTIONS =
  'OrchidBird is the business CRM (WhatsApp inbox, contacts, leads, tasks, products/stock, quotations, invoices, email campaigns, social posts, ads). ' +
  'Call crm_overview first to see what needs attention. Ids come from list/search tools. ' +
  'Tools marked as reaching outside the CRM (WhatsApp sends, email campaigns, social posts, ads) affect real buyers or spend money: show the user exactly what will go out and get a clear yes before calling them.';

interface RpcRequest {
  jsonrpc: '2.0';
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

type RpcResponse =
  | { jsonrpc: '2.0'; id: string | number | null; result: unknown }
  | { jsonrpc: '2.0'; id: string | number | null; error: { code: number; message: string } };

function toolListing(t: ToolDef) {
  return {
    name: t.name,
    title: t.title,
    description: t.external ? `${t.description} [Reaches outside the CRM]` : t.description,
    inputSchema: t.inputSchema,
    annotations: {
      title: t.title,
      readOnlyHint: !!t.readOnly,
      destructiveHint: !t.readOnly && !!t.external,
      idempotentHint: !!t.readOnly,
      openWorldHint: !!t.external,
    },
  };
}

async function callTool(name: string, args: Args, ctx: ToolContext) {
  const tool = BY_NAME.get(name);
  if (!tool) return { isError: true, content: [{ type: 'text', text: `Unknown tool: ${name}` }] };
  try {
    const result = await tool.handler(args, ctx);
    const text = JSON.stringify(result ?? { ok: true });
    return { content: [{ type: 'text', text: text.length > 200_000 ? `${text.slice(0, 200_000)}… [truncated; ask for fewer rows]` : text }] };
  } catch (err) {
    const msg = err instanceof ToolError ? err.message : 'Internal error while running this tool';
    if (!(err instanceof ToolError)) console.error(`[mcp] tool ${name} failed:`, err);
    return { isError: true, content: [{ type: 'text', text: msg }] };
  }
}

/** Handle one JSON-RPC message. Returns null for notifications. */
export async function handleRpc(msg: unknown, ctx: ToolContext): Promise<RpcResponse | null> {
  const m = msg as RpcRequest;
  if (!m || typeof m !== 'object' || m.jsonrpc !== '2.0' || typeof m.method !== 'string') {
    return { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid request' } };
  }
  const isNotification = m.id === undefined;
  if (isNotification) return null;
  const id = m.id ?? null;
  const p = m.params ?? {};
  switch (m.method) {
    case 'initialize': {
      const asked = typeof p.protocolVersion === 'string' ? p.protocolVersion : '';
      const protocolVersion = (SUPPORTED_VERSIONS as readonly string[]).includes(asked) ? asked : SUPPORTED_VERSIONS[0];
      return { jsonrpc: '2.0', id, result: { protocolVersion, capabilities: { tools: { listChanged: false } }, serverInfo: SERVER_INFO, instructions: INSTRUCTIONS } };
    }
    case 'ping':
      return { jsonrpc: '2.0', id, result: {} };
    case 'tools/list':
      return { jsonrpc: '2.0', id, result: { tools: TOOLS.map(toolListing) } };
    case 'tools/call': {
      const name = typeof p.name === 'string' ? p.name : '';
      const args = p.arguments && typeof p.arguments === 'object' ? (p.arguments as Args) : {};
      return { jsonrpc: '2.0', id, result: await callTool(name, args, ctx) };
    }
    case 'resources/list':
      return { jsonrpc: '2.0', id, result: { resources: [] } };
    case 'prompts/list':
      return { jsonrpc: '2.0', id, result: { prompts: [] } };
    default:
      return { jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${m.method}` } };
  }
}
