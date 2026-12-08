import type { EmailStatus } from './precheck';

/**
 * Layer 2: MillionVerifier real-time API.
 * Docs: https://developer.millionverifier.com/
 *
 *   GET https://api.millionverifier.com/api/v3/?api=KEY&email=EMAIL&timeout=N
 *   GET https://api.millionverifier.com/api/v3/credits?api=KEY
 *
 * The key goes in the query string because that is how the API takes
 * it — never log these URLs.
 */

const API_BASE = 'https://api.millionverifier.com/api/v3';

export class VerifierError extends Error {
  constructor(
    message: string,
    public readonly kind: 'auth' | 'credits' | 'network' | 'provider',
  ) {
    super(message);
    this.name = 'VerifierError';
  }
}

export interface MvResult {
  status: EmailStatus;
  reason: string;
  suggestion: string | null;
  credits: number | null;
}

interface MvResponse {
  email?: string;
  quality?: string;
  result?: string;
  resultcode?: number;
  subresult?: string;
  free?: boolean;
  role?: boolean;
  didyoumean?: string;
  credits?: number;
  error?: string;
}

// resultcode: 1 ok, 2 catch_all, 3 unknown, 4 error, 5 disposable, 6 invalid
const CODE_TO_RESULT: Record<number, string> = {
  1: 'ok',
  2: 'catch_all',
  3: 'unknown',
  4: 'error',
  5: 'disposable',
  6: 'invalid',
};

/** Map a MillionVerifier response to our five statuses. Exported for tests. */
export function mapMvResponse(data: MvResponse): MvResult {
  const result = (data.result || CODE_TO_RESULT[data.resultcode ?? 0] || 'unknown').toLowerCase();
  const suggestion = data.didyoumean?.trim() || null;
  const credits = typeof data.credits === 'number' ? data.credits : null;

  switch (result) {
    case 'ok':
      return { status: 'valid', reason: 'mailbox_ok', suggestion, credits };
    case 'catch_all':
      return { status: 'catch_all', reason: 'catch_all', suggestion, credits };
    case 'invalid':
      return { status: 'invalid', reason: 'mailbox_invalid', suggestion, credits };
    case 'disposable':
      return { status: 'invalid', reason: 'disposable', suggestion, credits };
    case 'error':
      return { status: 'risky', reason: 'server_error', suggestion, credits };
    default:
      return { status: 'unknown', reason: data.subresult || 'unknown', suggestion, credits };
  }
}

function classifyError(message: string): VerifierError {
  const m = message.toLowerCase();
  if (m.includes('api key') || m.includes('apikey') || m.includes('unauthor')) {
    return new VerifierError('MillionVerifier rejected the API key.', 'auth');
  }
  if (m.includes('credit')) {
    return new VerifierError('MillionVerifier account is out of credits.', 'credits');
  }
  return new VerifierError(`MillionVerifier error: ${message}`, 'provider');
}

async function getJson(url: string, timeoutMs: number): Promise<MvResponse & Record<string, unknown>> {
  let res: Response;
  try {
    res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs), cache: 'no-store' });
  } catch {
    throw new VerifierError('Could not reach MillionVerifier.', 'network');
  }
  if (res.status === 401 || res.status === 403) {
    throw new VerifierError('MillionVerifier rejected the API key.', 'auth');
  }
  if (!res.ok) {
    throw new VerifierError(`MillionVerifier returned HTTP ${res.status}.`, 'provider');
  }
  const data = (await res.json().catch(() => null)) as (MvResponse & Record<string, unknown>) | null;
  if (!data) throw new VerifierError('MillionVerifier sent an unreadable reply.', 'provider');
  if (typeof data.error === 'string' && data.error.trim()) throw classifyError(data.error);
  return data;
}

export async function mvVerify(apiKey: string, email: string, timeoutSec = 15): Promise<MvResult> {
  const url = `${API_BASE}/?api=${encodeURIComponent(apiKey)}&email=${encodeURIComponent(
    email,
  )}&timeout=${timeoutSec}`;
  const data = await getJson(url, (timeoutSec + 10) * 1000);
  return mapMvResponse(data);
}

export interface MvCredits {
  credits: number;
  bulk_credits: number;
  renewing_credits: number;
  plan: string | null;
}

/** Also used to validate a key before saving it. */
export async function mvCredits(apiKey: string): Promise<MvCredits> {
  const data = await getJson(`${API_BASE}/credits?api=${encodeURIComponent(apiKey)}`, 15_000);
  const num = (v: unknown) => (typeof v === 'number' ? v : Number(v) || 0);
  return {
    credits: num(data.credits),
    bulk_credits: num(data.bulk_credits),
    renewing_credits: num(data.renewing_credits),
    plan: typeof data.plan === 'string' ? data.plan : data.plan != null ? String(data.plan) : null,
  };
}
