import { precheck, type EmailStatus } from './precheck';
import { mvVerify, VerifierError } from './millionverifier';

export interface VerifyOutcome {
  status: EmailStatus;
  reason: string;
  suggestion: string | null;
  /** true when a paid MillionVerifier credit was used. */
  paid: boolean;
}

/**
 * Layer 1 (free) then layer 2 (MillionVerifier). Throws VerifierError
 * for auth/credit problems so a bulk run can stop instead of marking
 * every remaining contact "unknown".
 */
export async function verifyEmail(email: string, apiKey: string): Promise<VerifyOutcome> {
  const pre = await precheck(email);
  if (!pre.pass) {
    return {
      status: pre.status ?? 'invalid',
      reason: pre.reason ?? 'invalid',
      suggestion: pre.suggestion ?? null,
      paid: false,
    };
  }

  try {
    const mv = await mvVerify(apiKey, pre.email);
    // A role address (info@, sales@) that the mailbox check accepts is
    // still deliverable but lower quality — mark it risky so campaigns
    // can choose to include or skip it.
    if (mv.status === 'valid' && pre.role) {
      return { status: 'risky', reason: 'role', suggestion: mv.suggestion, paid: true };
    }
    return { status: mv.status, reason: mv.reason, suggestion: mv.suggestion, paid: true };
  } catch (err) {
    if (err instanceof VerifierError && (err.kind === 'auth' || err.kind === 'credits')) throw err;
    return { status: 'unknown', reason: 'check_failed', suggestion: null, paid: false };
  }
}

/** Run `fn` over `items` with at most `limit` in flight. */
export async function mapLimit<T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  let failure: unknown = null;
  async function worker() {
    while (next < items.length && !failure) {
      const i = next++;
      try {
        out[i] = await fn(items[i]);
      } catch (err) {
        failure = err;
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  if (failure) throw failure;
  return out;
}
