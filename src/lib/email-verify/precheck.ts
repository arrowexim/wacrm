import { resolveMx } from 'node:dns/promises';

/**
 * Layer 1 of email verification: free checks that run in our own code
 * before any paid verifier credit is spent.
 *
 *   syntax → typo suggestion → disposable domain → role address → MX lookup
 *
 * A hard failure (bad syntax, disposable, no mail server) is final and
 * costs nothing. A pass means "worth a paid mailbox check".
 */

export type EmailStatus = 'valid' | 'invalid' | 'catch_all' | 'risky' | 'unknown';

export interface PrecheckResult {
  email: string;
  /** false → final verdict, don't spend a paid credit. */
  pass: boolean;
  status?: EmailStatus;
  reason?: string;
  suggestion?: string | null;
  role: boolean;
}

// Practical RFC 5322 subset: what real mail servers accept.
const EMAIL_RE =
  /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i;

const DOMAIN_TYPOS: Record<string, string> = {
  'gmial.com': 'gmail.com',
  'gmai.com': 'gmail.com',
  'gmal.com': 'gmail.com',
  'gamil.com': 'gmail.com',
  'gmail.co': 'gmail.com',
  'gmail.con': 'gmail.com',
  'gmail.cm': 'gmail.com',
  'gnail.com': 'gmail.com',
  'yahoo.co': 'yahoo.com',
  'yaho.com': 'yahoo.com',
  'yahooo.com': 'yahoo.com',
  'yahoo.con': 'yahoo.com',
  'hotmial.com': 'hotmail.com',
  'hotmal.com': 'hotmail.com',
  'hotmail.co': 'hotmail.com',
  'hotmail.con': 'hotmail.com',
  'outlok.com': 'outlook.com',
  'outlook.co': 'outlook.com',
  'outlook.con': 'outlook.com',
  'iclod.com': 'icloud.com',
  'icloud.co': 'icloud.com',
  'aol.co': 'aol.com',
};

const DISPOSABLE_DOMAINS = new Set([
  '10minutemail.com', '20minutemail.com', 'dispostable.com', 'emailondeck.com',
  'fakeinbox.com', 'getairmail.com', 'getnada.com', 'guerrillamail.com',
  'guerrillamail.net', 'guerrillamail.org', 'guerrillamailblock.com', 'mailcatch.com',
  'maildrop.cc', 'mailinator.com', 'mailinator.net', 'mailnesia.com', 'mintemail.com',
  'moakt.com', 'mohmal.com', 'mytemp.email', 'nada.email', 'sharklasers.com',
  'spamgourmet.com', 'temp-mail.org', 'temp-mail.io', 'tempail.com', 'tempmail.com',
  'tempmail.net', 'tempmailo.com', 'tempr.email', 'throwawaymail.com', 'trashmail.com',
  'trashmail.net', 'yopmail.com', 'yopmail.net', 'yopmail.fr', 'emailfake.com',
  'mailpoof.com', 'tmail.ws', 'tmpmail.org', 'burnermail.io', 'spambox.us',
]);

const ROLE_LOCALS = new Set([
  'admin', 'administrator', 'billing', 'contact', 'enquiry', 'enquiries', 'hello',
  'help', 'hr', 'info', 'inquiry', 'jobs', 'mail', 'marketing', 'noreply',
  'no-reply', 'office', 'orders', 'postmaster', 'purchase', 'purchasing', 'sales',
  'support', 'team', 'webmaster',
]);

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

/** Synchronous part — no network. Exported for tests. */
export function precheckSync(raw: string): PrecheckResult {
  const email = normalizeEmail(raw);
  const at = email.lastIndexOf('@');
  const local = at > 0 ? email.slice(0, at) : '';
  const domain = at > 0 ? email.slice(at + 1) : '';
  const role = ROLE_LOCALS.has(local.split('+')[0]);

  if (!EMAIL_RE.test(email) || email.length > 254 || local.length > 64 || local.includes('..')) {
    return { email, pass: false, status: 'invalid', reason: 'syntax', suggestion: null, role };
  }

  const fixedDomain = DOMAIN_TYPOS[domain];
  if (fixedDomain) {
    return {
      email,
      pass: false,
      status: 'invalid',
      reason: 'typo',
      suggestion: `${local}@${fixedDomain}`,
      role,
    };
  }

  if (DISPOSABLE_DOMAINS.has(domain)) {
    return { email, pass: false, status: 'invalid', reason: 'disposable', suggestion: null, role };
  }

  return { email, pass: true, suggestion: null, role };
}

/** Full layer 1: sync checks plus an MX record lookup. */
export async function precheck(raw: string): Promise<PrecheckResult> {
  const base = precheckSync(raw);
  if (!base.pass) return base;

  const domain = base.email.slice(base.email.lastIndexOf('@') + 1);
  try {
    const mx = await resolveMx(domain);
    if (!mx.length) {
      return { ...base, pass: false, status: 'invalid', reason: 'no_mx' };
    }
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    // ENOTFOUND / ENODATA: the domain has no mail server — final.
    if (code === 'ENOTFOUND' || code === 'ENODATA') {
      return { ...base, pass: false, status: 'invalid', reason: 'no_mx' };
    }
    // DNS timeout or server failure: don't condemn the address; let the
    // paid check decide.
  }
  return base;
}
