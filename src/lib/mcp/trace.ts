// In-memory trail of recent connector sign-in / MCP events, so an
// admin can see where a failed "Connect" stopped (GET /api/mcp/debug).
// Holds no secrets: step names, statuses and short reasons only.

export interface TraceEvent {
  at: string;
  step: string;
  ok: boolean;
  detail?: string;
}

const MAX = 200;
const g = globalThis as unknown as { __mcpTrace?: TraceEvent[] };

export function trace(step: string, ok: boolean, detail?: string): void {
  const list = (g.__mcpTrace ??= []);
  list.push({ at: new Date().toISOString(), step, ok, detail: detail?.slice(0, 300) });
  if (list.length > MAX) list.splice(0, list.length - MAX);
  const line = `[mcp-trace] ${step} ${ok ? 'ok' : 'FAIL'}${detail ? ` ${detail}` : ''}`;
  if (ok) console.log(line);
  else console.warn(line);
}

export function recentTrace(): TraceEvent[] {
  return [...(g.__mcpTrace ?? [])].reverse();
}

/** Short, secret-free description of who is calling. */
export function caller(request: Request): string {
  const ua = (request.headers.get('user-agent') ?? '').slice(0, 60);
  return `ua=${ua}`;
}
