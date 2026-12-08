import { cn } from '@/lib/utils';
import type { Contact } from '@/types';

const LABELS: Record<NonNullable<Contact['email_status']>, { label: string; cls: string; hint: string }> = {
  valid: { label: 'Valid', cls: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400', hint: 'Mailbox exists — safe to email' },
  invalid: { label: 'Invalid', cls: 'bg-red-500/15 text-red-600 dark:text-red-400', hint: 'Will bounce — do not email' },
  catch_all: { label: 'Catch-all', cls: 'bg-amber-500/15 text-amber-600 dark:text-amber-400', hint: 'Domain accepts everything — send in small batches' },
  risky: { label: 'Risky', cls: 'bg-amber-500/15 text-amber-600 dark:text-amber-400', hint: 'Role address or server error — lower quality' },
  unknown: { label: 'Unknown', cls: 'bg-muted text-muted-foreground', hint: 'Could not be confirmed — re-check later' },
};

const REASONS: Record<string, string> = {
  syntax: 'bad format',
  typo: 'typo in domain',
  disposable: 'temporary inbox',
  no_mx: 'domain has no mail server',
  role: 'role address (info@, sales@…)',
  mailbox_invalid: 'mailbox does not exist',
  server_error: 'mail server error',
  check_failed: 'check failed',
};

/** Small coloured pill showing a contact's email verification result. */
export function EmailStatusBadge({
  status,
  reason,
  suggestion,
  className,
}: {
  status: Contact['email_status'];
  reason?: string | null;
  suggestion?: string | null;
  className?: string;
}) {
  if (!status) return null;
  const meta = LABELS[status];
  const why = reason ? REASONS[reason] : undefined;
  const title = [meta.hint, why && `Reason: ${why}`, suggestion && `Did you mean ${suggestion}?`]
    .filter(Boolean)
    .join(' · ');
  return (
    <span
      title={title}
      className={cn(
        'inline-flex h-5 shrink-0 items-center rounded-full px-2 text-[11px] font-medium',
        meta.cls,
        className,
      )}
    >
      {meta.label}
    </span>
  );
}
