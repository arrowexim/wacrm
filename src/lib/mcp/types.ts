// Shared types + argument helpers for the hosted MCP tools.

import type { SupabaseClient } from '@supabase/supabase-js';

export interface ToolContext {
  /** Service-role client: EVERY query must filter by accountId. */
  db: SupabaseClient;
  accountId: string;
  /** A real member id for created_by / audit columns. */
  userId: string;
}

export type Args = Record<string, unknown>;

export interface ToolDef {
  name: string;
  title: string;
  description: string;
  inputSchema: Record<string, unknown>;
  /** Reads only. */
  readOnly?: boolean;
  /** Reaches people outside the CRM (sends, posts, spends money). */
  external?: boolean;
  handler: (args: Args, ctx: ToolContext) => Promise<unknown>;
}

/** A user-facing failure; its message is shown to the model as-is. */
export class ToolError extends Error {}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function str(a: Args, key: string, max = 2000): string | undefined {
  const v = a[key];
  if (v === undefined || v === null) return undefined;
  if (typeof v !== 'string') throw new ToolError(`'${key}' must be text`);
  const t = v.trim();
  return t ? t.slice(0, max) : undefined;
}

export function reqStr(a: Args, key: string, max = 2000): string {
  const v = str(a, key, max);
  if (!v) throw new ToolError(`'${key}' is required`);
  return v;
}

export function id(a: Args, key: string, required: true): string;
export function id(a: Args, key: string, required?: false): string | undefined;
export function id(a: Args, key: string, required = false): string | undefined {
  const v = str(a, key, 64);
  if (!v) {
    if (required) throw new ToolError(`'${key}' is required`);
    return undefined;
  }
  if (!UUID.test(v)) throw new ToolError(`'${key}' must be an id (UUID)`);
  return v;
}

export function num(a: Args, key: string): number | undefined {
  const v = a[key];
  if (v === undefined || v === null || v === '') return undefined;
  const n = typeof v === 'number' ? v : Number(v);
  if (!Number.isFinite(n)) throw new ToolError(`'${key}' must be a number`);
  return n;
}

export function bool(a: Args, key: string): boolean | undefined {
  const v = a[key];
  if (v === undefined || v === null) return undefined;
  if (typeof v === 'boolean') return v;
  if (v === 'true') return true;
  if (v === 'false') return false;
  throw new ToolError(`'${key}' must be true or false`);
}

export function strList(a: Args, key: string, max = 50): string[] | undefined {
  const v = a[key];
  if (v === undefined || v === null) return undefined;
  if (!Array.isArray(v)) throw new ToolError(`'${key}' must be a list`);
  return v.filter((x): x is string => typeof x === 'string' && x.trim() !== '').map((x) => x.trim()).slice(0, max);
}

export function oneOf<T extends string>(a: Args, key: string, allowed: readonly T[]): T | undefined {
  const v = str(a, key, 64);
  if (v === undefined) return undefined;
  if (!(allowed as readonly string[]).includes(v)) throw new ToolError(`'${key}' must be one of: ${allowed.join(', ')}`);
  return v as T;
}

export function limit(a: Args, def = 25, max = 100): number {
  const n = num(a, 'limit');
  return Math.min(max, Math.max(1, Math.floor(n ?? def)));
}

export function isoDate(a: Args, key: string): string | undefined {
  const v = str(a, key, 64);
  if (!v) return undefined;
  const t = Date.parse(v);
  if (Number.isNaN(t)) throw new ToolError(`'${key}' must be a date/time like 2026-12-31T10:00:00+05:30`);
  return new Date(t).toISOString();
}

/** Escape a user string for a PostgREST `ilike` inside `.or()`. */
export function likeTerm(q: string): string {
  return `%${q.replace(/[%_,()\\]/g, ' ').trim()}%`;
}

/** Throw a ToolError from a Supabase error. */
export function check(error: { message: string } | null, what: string): void {
  if (error) {
    console.error(`[mcp] ${what}:`, error.message);
    throw new ToolError(`Could not ${what}: ${error.message}`);
  }
}

// JSON-schema shorthands
export const S = {
  str: (description: string) => ({ type: 'string', description }),
  num: (description: string) => ({ type: 'number', description }),
  bool: (description: string) => ({ type: 'boolean', description }),
  id: (description: string) => ({ type: 'string', format: 'uuid', description }),
  list: (description: string) => ({ type: 'array', items: { type: 'string' }, description }),
  enum: (values: readonly string[], description: string) => ({ type: 'string', enum: [...values], description }),
  limit: { type: 'integer', minimum: 1, maximum: 100, description: 'Max rows (default 25)' },
  obj: (properties: Record<string, unknown>, required: string[] = []) => ({ type: 'object', properties, required, additionalProperties: false }),
};
