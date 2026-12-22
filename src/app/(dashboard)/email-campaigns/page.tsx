'use client';
import { PageHeroShell } from "@/components/layout/page-hero";

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Loader2, Mail, Plus, Settings2 } from 'lucide-react';

import { useAuth } from '@/hooks/use-auth';
import { Button, buttonVariants } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

interface Row {
  id: string;
  name: string;
  subject: string;
  status: string;
  total: number;
  sent_count: number;
  failed_count: number;
  bounce_count: number;
  open_count: number;
  click_count: number;
  unsubscribe_count: number;
  created_at: string;
  last_error: string | null;
}

const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : '—');

const STATUS: Record<string, string> = {
  draft: 'bg-muted text-muted-foreground',
  sending: 'bg-blue-500/15 text-blue-600 dark:text-blue-400',
  paused: 'bg-amber-500/15 text-amber-600 dark:text-amber-400',
  sent: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400',
  cancelled: 'bg-red-500/15 text-red-600 dark:text-red-400',
};

export default function EmailCampaignsPage() {
  const router = useRouter();
  const { canEditSettings } = useAuth();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const load = () =>
      Promise.all([
        fetch('/api/email/campaigns', { cache: 'no-store' }).then((r) => r.json()),
        fetch('/api/email/config', { cache: 'no-store' }).then((r) => r.json()),
      ]).then(([c, cfg]) => {
        if (cancelled) return;
        setRows(c.campaigns ?? []);
        setConfigured(!!cfg.configured);
      });
    load();
    const t = setInterval(load, 15_000);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, []);

  async function create() {
    setCreating(true);
    const r = await fetch('/api/email/campaigns', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: `Campaign ${new Date().toLocaleDateString()}` }),
    });
    const d = await r.json().catch(() => null);
    setCreating(false);
    if (!r.ok) return toast.error(d?.error ?? 'Could not create.');
    router.push(`/email-campaigns/${d.id}`);
  }

  return (
    <div className="space-y-6">
      <PageHeroShell className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Email campaigns</h1>
          <p className="mt-1 text-sm text-muted-foreground">Send one email to many contacts. Only verified emails, with unsubscribe and bounce protection built in.</p>
        </div>
        {canEditSettings && (
          <div className="flex flex-wrap gap-2">
            <Link href="/settings?tab=email-sending" className={buttonVariants({ variant: 'outline' })}>
              <Settings2 className="size-4" /> Sending setup
            </Link>
            <Button onClick={create} disabled={creating || configured === false}>
              {creating ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />} New campaign
            </Button>
          </div>
        )}
      </PageHeroShell>

      {configured === false && (
        <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-4 text-sm text-foreground">
          Email sending isn&apos;t set up yet. Connect Amazon SES in{' '}
          <Link className="underline" href="/settings?tab=email-sending">Settings → Email sending</Link> to start.
        </div>
      )}

      {!rows ? (
        <Loader2 className="size-5 animate-spin text-muted-foreground" />
      ) : rows.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-border py-16 text-center">
          <Mail className="size-8 text-muted-foreground" />
          <p className="text-foreground">No email campaigns yet</p>
          <p className="text-sm text-muted-foreground">Create one to email your buyers about new stock, offers or price lists.</p>
        </div>
      ) : (
        <div className="rounded-lg border border-border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Campaign</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Sent</TableHead>
                <TableHead className="text-right hidden md:table-cell">Opened</TableHead>
                <TableHead className="text-right hidden md:table-cell">Clicked</TableHead>
                <TableHead className="text-right hidden lg:table-cell">Bounced</TableHead>
                <TableHead className="text-right hidden lg:table-cell">Unsubscribed</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.id} className="cursor-pointer" onClick={() => router.push(`/email-campaigns/${r.id}`)}>
                  <TableCell>
                    <div className="font-medium text-foreground">{r.name}</div>
                    <div className="max-w-[340px] truncate text-xs text-muted-foreground">{r.subject || 'No subject yet'}</div>
                  </TableCell>
                  <TableCell>
                    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATUS[r.status] ?? ''}`}>{r.status}</span>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {r.sent_count.toLocaleString()}
                    {r.total ? <span className="text-muted-foreground"> / {r.total.toLocaleString()}</span> : null}
                  </TableCell>
                  <TableCell className="text-right tabular-nums hidden md:table-cell">{pct(r.open_count, r.sent_count)}</TableCell>
                  <TableCell className="text-right tabular-nums hidden md:table-cell">{pct(r.click_count, r.sent_count)}</TableCell>
                  <TableCell className="text-right tabular-nums hidden lg:table-cell">{pct(r.bounce_count, r.sent_count)}</TableCell>
                  <TableCell className="text-right tabular-nums hidden lg:table-cell">{r.unsubscribe_count}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
