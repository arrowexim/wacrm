'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Loader2, MailCheck, ShieldCheck, Trash2 } from 'lucide-react';

import { useAuth } from '@/hooks/use-auth';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { SettingsPanelHead } from './settings-panel-head';

interface Counts {
  with_email: number;
  unchecked: number;
  valid: number;
  invalid: number;
  catch_all: number;
  risky: number;
  unknown: number;
}

interface ConfigState {
  configured: boolean;
  is_active?: boolean;
  credits?: { credits: number; bulk_credits: number; plan: string | null } | null;
  credits_error?: string | null;
  counts: Counts;
}

type Mode = 'unchecked' | 'stale' | 'all';

const STATUS_ROWS: { key: keyof Counts; label: string; cls: string }[] = [
  { key: 'valid', label: 'Valid', cls: 'text-emerald-600 dark:text-emerald-400' },
  { key: 'invalid', label: 'Invalid', cls: 'text-red-600 dark:text-red-400' },
  { key: 'catch_all', label: 'Catch-all', cls: 'text-amber-600 dark:text-amber-400' },
  { key: 'risky', label: 'Risky', cls: 'text-amber-600 dark:text-amber-400' },
  { key: 'unknown', label: 'Unknown', cls: 'text-muted-foreground' },
  { key: 'unchecked', label: 'Not checked', cls: 'text-muted-foreground' },
];

export function EmailVerifySettings() {
  const { canEditSettings } = useAuth();
  const [state, setState] = useState<ConfigState | null>(null);
  const [key, setKey] = useState('');
  const [saving, setSaving] = useState(false);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<{ done: number; paid: number } | null>(null);
  const cancelRef = useRef(false);

  const fetchConfig = useCallback(async (): Promise<ConfigState | null> => {
    const res = await fetch('/api/email-verify/config', { cache: 'no-store' });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data) {
      toast.error(data?.error ?? 'Could not load email verification settings.');
      return null;
    }
    return data as ConfigState;
  }, []);

  const load = useCallback(async () => {
    const data = await fetchConfig();
    if (data) setState(data);
  }, [fetchConfig]);

  useEffect(() => {
    let cancelled = false;
    fetchConfig().then((data) => {
      if (!cancelled && data) setState(data);
    });
    return () => {
      cancelled = true;
    };
  }, [fetchConfig]);

  async function saveKey() {
    if (!key.trim()) return;
    setSaving(true);
    const res = await fetch('/api/email-verify/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ api_key: key.trim(), is_active: true }),
    });
    const data = await res.json().catch(() => null);
    setSaving(false);
    if (!res.ok) {
      toast.error(data?.error ?? 'Could not save the key.');
      return;
    }
    setKey('');
    toast.success('MillionVerifier connected.');
    void load();
  }

  async function removeKey() {
    const res = await fetch('/api/email-verify/config', { method: 'DELETE' });
    if (!res.ok) {
      toast.error('Could not remove the key.');
      return;
    }
    toast.success('Key removed.');
    void load();
  }

  async function runTest() {
    setRunning(true);
    setProgress({ done: 0, paid: 0 });
    try {
      const res = await fetch('/api/email-verify/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'unchecked', limit: 20 }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data) {
        toast.error(data?.error ?? 'Test failed.');
        return;
      }
      setProgress({ done: data.processed, paid: data.paid_checks });
      if (data.stopped) {
        toast.error(data.message ?? 'Test stopped.');
        return;
      }
      const c = data.counts;
      toast.success(
        `Tested ${data.processed}: ${c.valid} valid, ${c.invalid} invalid, ${c.catch_all} catch-all, ${c.risky} risky, ${c.unknown} unknown.`,
      );
    } finally {
      setRunning(false);
      void load();
    }
  }

  async function run(mode: Mode) {
    setRunning(true);
    cancelRef.current = false;
    const since = new Date().toISOString();
    let done = 0;
    let paid = 0;
    setProgress({ done, paid });
    try {
      // The server verifies 50 contacts per call; keep calling until done.
      for (;;) {
        if (cancelRef.current) break;
        const res = await fetch('/api/email-verify/run', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ mode, since }),
        });
        const data = await res.json().catch(() => null);
        if (!res.ok || !data) {
          toast.error(data?.error ?? 'Verification stopped.');
          break;
        }
        done += data.processed;
        paid += data.paid_checks;
        setProgress({ done, paid });
        if (data.stopped) {
          toast.error(data.message ?? 'Verification stopped.');
          break;
        }
        if (data.remaining === 0 || data.processed === 0) {
          toast.success(`Checked ${done} email${done === 1 ? '' : 's'}.`);
          break;
        }
      }
    } finally {
      setRunning(false);
      void load();
    }
  }

  if (!state) {
    return (
      <section className="max-w-2xl">
        <Loader2 className="size-5 animate-spin text-muted-foreground" />
      </section>
    );
  }

  const c = state.counts;

  return (
    <section className="max-w-2xl space-y-5 animate-in fade-in-50 duration-200">
      <SettingsPanelHead
        title="Email verification"
        description="Check contact emails before you send campaigns. Free checks (format, typos, temporary inboxes, mail server) run first; only addresses that pass use a paid MillionVerifier credit."
      />

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-foreground">
            <ShieldCheck className="size-4 text-primary" />
            MillionVerifier
          </CardTitle>
          <CardDescription className="text-muted-foreground">
            {state.configured
              ? state.credits
                ? `Connected · ${state.credits.credits.toLocaleString()} real-time credits left${
                    state.credits.bulk_credits ? ` · ${state.credits.bulk_credits.toLocaleString()} bulk credits` : ''
                  }`
                : `Connected · ${state.credits_error ?? 'credits unavailable'}`
              : 'Not connected. Copy your API key from MillionVerifier → API and paste it here.'}
          </CardDescription>
        </CardHeader>
        {canEditSettings && (
          <CardContent className="space-y-3">
            <div className="grid gap-2">
              <Label htmlFor="mv-key" className="text-muted-foreground">
                {state.configured ? 'Replace API key' : 'API key'}
              </Label>
              <Input
                id="mv-key"
                type="password"
                autoComplete="off"
                placeholder={state.configured ? '•••••••••••• (saved)' : 'Paste your MillionVerifier API key'}
                value={key}
                onChange={(e) => setKey(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                Stored encrypted. It is checked with MillionVerifier before saving.
              </p>
            </div>
            <div className="flex gap-2">
              <Button onClick={saveKey} disabled={saving || !key.trim()}>
                {saving ? <Loader2 className="size-4 animate-spin" /> : null}
                {state.configured ? 'Update key' : 'Connect'}
              </Button>
              {state.configured && (
                <Button variant="outline" onClick={removeKey} disabled={running}>
                  <Trash2 className="size-4" />
                  Remove
                </Button>
              )}
            </div>
          </CardContent>
        )}
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-foreground">
            <MailCheck className="size-4 text-primary" />
            Contact emails
          </CardTitle>
          <CardDescription className="text-muted-foreground">
            {c.with_email.toLocaleString()} contacts have an email. Campaigns should go to Valid only.
            {state.credits && c.unchecked > state.credits.credits
              ? ` You have ${state.credits.credits.toLocaleString()} credits for ${c.unchecked.toLocaleString()} unchecked emails — a full run stops when credits run out (free checks don't use credits).`
              : ''}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-3 gap-3 sm:grid-cols-6">
            {STATUS_ROWS.map((r) => (
              <div key={r.key} className="rounded-lg border border-border p-2 text-center">
                <div className={`text-lg font-semibold ${r.cls}`}>{c[r.key].toLocaleString()}</div>
                <div className="text-[11px] text-muted-foreground">{r.label}</div>
              </div>
            ))}
          </div>

          {canEditSettings && state.configured && (
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="outline" onClick={runTest} disabled={running || c.unchecked === 0}>
                Test on 20 contacts
              </Button>
              <Button onClick={() => run('unchecked')} disabled={running || c.unchecked === 0}>
                {running ? <Loader2 className="size-4 animate-spin" /> : null}
                Verify {c.unchecked.toLocaleString()} unchecked
              </Button>
              <Button variant="outline" onClick={() => run('stale')} disabled={running}>
                Re-check older than 90 days
              </Button>
              {running && (
                <Button variant="ghost" onClick={() => (cancelRef.current = true)}>
                  Stop
                </Button>
              )}
            </div>
          )}

          {progress && (
            <p className="text-xs text-muted-foreground">
              {running ? 'Checking… ' : 'Last run: '}
              {progress.done.toLocaleString()} checked · {progress.paid.toLocaleString()} paid credits used
            </p>
          )}
        </CardContent>
      </Card>
    </section>
  );
}
