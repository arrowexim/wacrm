'use client';

import { use, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { ArrowLeft, Loader2, Pause, Play, Send, Trash2, Users, XCircle } from 'lucide-react';

import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/hooks/use-auth';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

interface Campaign {
  id: string;
  name: string;
  subject: string;
  preheader: string;
  html: string;
  audience: { tag_ids: string[]; statuses: string[]; include_unchecked: boolean };
  status: 'draft' | 'sending' | 'paused' | 'sent' | 'cancelled';
  track_opens: boolean;
  track_clicks: boolean;
  total: number;
  sent_count: number;
  failed_count: number;
  bounce_count: number;
  complaint_count: number;
  open_count: number;
  click_count: number;
  unsubscribe_count: number;
  last_error: string | null;
}

interface Tag {
  id: string;
  name: string;
  color: string;
}

const STARTER = `<h2 style="margin:0 0 12px">Hi {{first_name|there}},</h2>
<p>New stock of <b>raw Indian temple hair</b> is ready to ship from our factory in Chennai.</p>
<ul>
  <li>Bundles, closures, frontals and wigs, 10&quot;–30&quot;</li>
  <li>Natural colour, single donor, cuticle aligned</li>
  <li>Worldwide express shipping</li>
</ul>
<p style="text-align:center;margin:28px 0">
  <a href="https://arrowexim.com" style="background:#111;color:#fff;padding:12px 24px;border-radius:8px;text-decoration:none;display:inline-block">See wholesale prices</a>
</p>
<p>Reply to this email or WhatsApp us for a quote.</p>
<p>Thanks,<br>Arrow Exim team</p>`;

const STATUSES: { id: string; label: string; hint: string }[] = [
  { id: 'valid', label: 'Valid', hint: 'Verified mailbox — safest' },
  { id: 'catch_all', label: 'Catch-all', hint: 'Domain accepts everything' },
  { id: 'risky', label: 'Risky', hint: 'Role address (info@, sales@…)' },
  { id: 'unknown', label: 'Unknown', hint: 'Check could not confirm' },
];

function preview(html: string): string {
  const fields: Record<string, string> = { first_name: 'Sarah', name: 'Sarah Johnson', company: 'Glam Hair Co', email: 'sarah@example.com' };
  return html.replace(/\{\{\s*([a-z_]+)\s*(?:\|([^}]*))?\}\}/gi, (w, k: string, fb?: string) =>
    k.toLowerCase() in fields ? fields[k.toLowerCase()] || (fb ?? '') : w,
  );
}

export default function EmailCampaignPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const { canEditSettings, user } = useAuth();
  const [c, setC] = useState<Campaign | null>(null);
  const [tags, setTags] = useState<Tag[]>([]);
  const [count, setCount] = useState<number | null>(null);
  const [counting, setCounting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testTo, setTestTo] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [pumping, setPumping] = useState(false);
  const pumpRef = useRef(false);
  const dirty = useRef(false);

  const load = useCallback(async () => {
    const r = await fetch(`/api/email/campaigns/${id}`, { cache: 'no-store' });
    const d = await r.json().catch(() => null);
    if (!r.ok || !d) {
      toast.error(d?.error ?? 'Campaign not found.');
      return null;
    }
    return d.campaign as Campaign;
  }, [id]);

  useEffect(() => {
    let cancelled = false;
    load().then((camp) => {
      if (cancelled || !camp) return;
      setC(camp.html ? camp : { ...camp, html: STARTER });
      if (!camp.html) dirty.current = true;
    });
    createClient()
      .from('tags')
      .select('id, name, color')
      .order('name')
      .then(({ data }) => {
        if (!cancelled) setTags((data ?? []) as Tag[]);
      });
    return () => {
      cancelled = true;
      pumpRef.current = false;
    };
  }, [load]);

  useEffect(() => {
    if (user?.email && !testTo) setTestTo(user.email);
  }, [user, testTo]);

  // Refresh numbers while sending.
  useEffect(() => {
    if (c?.status !== 'sending') return;
    const t = setInterval(async () => {
      const fresh = await load();
      if (fresh) setC((prev) => (prev ? { ...fresh, html: prev.html, subject: prev.subject, preheader: prev.preheader, name: prev.name } : fresh));
    }, 5000);
    return () => clearInterval(t);
  }, [c?.status, load]);

  const editable = canEditSettings && (c?.status === 'draft' || c?.status === 'paused');
  const audienceLocked = !!c?.total;

  const update = <K extends keyof Campaign>(k: K, v: Campaign[K]) => {
    dirty.current = true;
    setC((prev) => (prev ? { ...prev, [k]: v } : prev));
    if (k === 'audience') setCount(null);
  };

  async function save(quiet = false): Promise<boolean> {
    if (!c) return false;
    setSaving(true);
    const r = await fetch(`/api/email/campaigns/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: c.name,
        subject: c.subject,
        preheader: c.preheader,
        html: c.html,
        audience: c.audience,
        track_opens: c.track_opens,
        track_clicks: c.track_clicks,
      }),
    });
    setSaving(false);
    const d = await r.json().catch(() => null);
    if (!r.ok) {
      toast.error(d?.error ?? 'Could not save.');
      return false;
    }
    dirty.current = false;
    if (!quiet) toast.success('Saved');
    return true;
  }

  async function countAudience() {
    if (dirty.current && !(await save(true))) return;
    setCounting(true);
    const r = await fetch(`/api/email/campaigns/${id}?count=1`, { cache: 'no-store' });
    const d = await r.json().catch(() => null);
    setCounting(false);
    if (r.ok) setCount(d.audience_count);
  }

  async function action(name: string, extra: Record<string, unknown> = {}) {
    const r = await fetch(`/api/email/campaigns/${id}/action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: name, ...extra }),
    });
    const d = await r.json().catch(() => null);
    if (!r.ok) throw new Error(d?.error ?? 'Failed');
    return d;
  }

  async function sendTest() {
    if (dirty.current && !(await save(true))) return;
    setBusy('test');
    try {
      await action('test', { to: testTo });
      toast.success(`Test sent to ${testTo}`);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  const pump = useCallback(async () => {
    if (pumpRef.current) return;
    pumpRef.current = true;
    setPumping(true);
    try {
      while (pumpRef.current) {
        const r = await action('send');
        const fresh = await load();
        if (fresh) setC((prev) => (prev ? { ...fresh, html: prev.html } : fresh));
        if (r.done) {
          toast.success('Campaign sent');
          break;
        }
        if (r.stopped) {
          toast.error(r.stopped);
          break;
        }
      }
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      pumpRef.current = false;
      setPumping(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load]);

  async function start() {
    if (!c) return;
    if (dirty.current && !(await save(true))) return;
    const n = count ?? '?';
    if (!confirm(`Send "${c.subject}" to ${n} contacts now? This can't be undone once emails go out.`)) return;
    setBusy('start');
    try {
      const r = await action('start');
      toast.success(`Sending to ${r.queued.toLocaleString()} contacts`);
      const fresh = await load();
      if (fresh) setC(fresh);
      void pump();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function pause() {
    pumpRef.current = false;
    await action('pause').catch(() => null);
    const fresh = await load();
    if (fresh) setC(fresh);
  }

  async function cancel() {
    if (!confirm('Stop this campaign for good? Contacts not emailed yet will be skipped.')) return;
    pumpRef.current = false;
    await action('cancel').catch((e) => toast.error((e as Error).message));
    const fresh = await load();
    if (fresh) setC(fresh);
  }

  async function remove() {
    if (!confirm('Delete this draft?')) return;
    const r = await fetch(`/api/email/campaigns/${id}`, { method: 'DELETE' });
    if (r.ok) router.push('/email-campaigns');
  }

  const srcDoc = useMemo(
    () =>
      c
        ? `<!DOCTYPE html><html><head><meta charset="utf-8"><base target="_blank"></head><body style="margin:0;background:#f6f6f6"><div style="max-width:600px;margin:0 auto;padding:24px;background:#fff;font:15px/1.6 Arial,sans-serif;color:#222">${preview(c.html)}<div style="margin-top:32px;padding-top:16px;border-top:1px solid #e5e5e5;font:12px Arial;color:#777;text-align:center">Your business address · <u>Unsubscribe</u></div></div></body></html>`
        : '',
    [c],
  );

  if (!c) return <Loader2 className="size-5 animate-spin text-muted-foreground" />;

  const sentPct = c.total ? Math.round(((c.sent_count + c.failed_count) / c.total) * 100) : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <Link href="/email-campaigns" className="text-muted-foreground hover:text-foreground">
            <ArrowLeft className="size-5" />
          </Link>
          <Input
            value={c.name}
            onChange={(e) => update('name', e.target.value)}
            disabled={!editable}
            className="h-9 max-w-sm text-lg font-semibold"
          />
          <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">{c.status}</span>
        </div>
        <div className="flex flex-wrap gap-2">
          {editable && (
            <Button variant="outline" onClick={() => save()} disabled={saving}>
              {saving ? <Loader2 className="size-4 animate-spin" /> : null} Save
            </Button>
          )}
          {c.status === 'draft' && canEditSettings && (
            <Button variant="ghost" onClick={remove}>
              <Trash2 className="size-4" />
            </Button>
          )}
        </div>
      </div>

      {(c.status !== 'draft' || c.total > 0) && (
        <Card>
          <CardContent className="space-y-4 pt-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="text-sm text-foreground">
                <b>{c.sent_count.toLocaleString()}</b> of {c.total.toLocaleString()} sent
                {c.failed_count ? <span className="text-red-500"> · {c.failed_count} failed</span> : null}
                {pumping ? <span className="text-muted-foreground"> · sending now (keep this page open for full speed)</span> : null}
              </div>
              {canEditSettings && (
                <div className="flex gap-2">
                  {c.status === 'sending' && !pumping && (
                    <Button size="sm" onClick={() => void pump()}>
                      <Play className="size-4" /> Send faster now
                    </Button>
                  )}
                  {c.status === 'sending' && (
                    <Button size="sm" variant="outline" onClick={pause}>
                      <Pause className="size-4" /> Pause
                    </Button>
                  )}
                  {c.status === 'paused' && (
                    <Button size="sm" onClick={start} disabled={!!busy}>
                      <Play className="size-4" /> Resume
                    </Button>
                  )}
                  {(c.status === 'sending' || c.status === 'paused') && (
                    <Button size="sm" variant="ghost" onClick={cancel}>
                      <XCircle className="size-4" /> Cancel
                    </Button>
                  )}
                </div>
              )}
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-muted">
              <div className="h-2 rounded-full bg-primary transition-all" style={{ width: `${sentPct}%` }} />
            </div>
            <div className="grid grid-cols-3 gap-3 text-center sm:grid-cols-6">
              <Stat label="Opened" value={c.open_count} of={c.sent_count} />
              <Stat label="Clicked" value={c.click_count} of={c.sent_count} />
              <Stat label="Bounced" value={c.bounce_count} of={c.sent_count} />
              <Stat label="Spam reports" value={c.complaint_count} of={c.sent_count} />
              <Stat label="Unsubscribed" value={c.unsubscribe_count} of={c.sent_count} />
              <Stat label="Failed" value={c.failed_count} of={c.total} />
            </div>
            {c.last_error ? <p className="text-sm text-amber-600">Last problem: {c.last_error}</p> : null}
            {c.status === 'sending' && !pumping ? (
              <p className="text-xs text-muted-foreground">Sending continues in the background every 30 minutes even if you close this page.</p>
            ) : null}
          </CardContent>
        </Card>
      )}

      <div className="grid gap-6 xl:grid-cols-2">
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-foreground">Email</CardTitle>
              <CardDescription className="text-muted-foreground">
                Personalise with {'{{first_name}}'}, {'{{name}}'}, {'{{company}}'} — add a fallback like {'{{first_name|there}}'}.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-1.5">
                <Label className="text-muted-foreground">Subject</Label>
                <Input value={c.subject} onChange={(e) => update('subject', e.target.value)} disabled={!editable} placeholder="New raw hair stock — wholesale prices inside" />
              </div>
              <div className="grid gap-1.5">
                <Label className="text-muted-foreground">Preview text (shown after the subject in the inbox)</Label>
                <Input value={c.preheader} onChange={(e) => update('preheader', e.target.value)} disabled={!editable} />
              </div>
              <div className="grid gap-1.5">
                <Label className="text-muted-foreground">Content (HTML)</Label>
                <Textarea rows={16} value={c.html} onChange={(e) => update('html', e.target.value)} disabled={!editable} className="font-mono text-xs" />
              </div>
              <div className="flex flex-wrap gap-4 text-sm text-foreground">
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={c.track_opens} onChange={(e) => update('track_opens', e.target.checked)} disabled={!editable} /> Track opens
                </label>
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={c.track_clicks} onChange={(e) => update('track_clicks', e.target.checked)} disabled={!editable} /> Track clicks
                </label>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-foreground">
                <Users className="size-4 text-primary" /> Audience
              </CardTitle>
              <CardDescription className="text-muted-foreground">
                {audienceLocked ? 'Fixed once sending started.' : 'Contacts with an email who match these filters. Unsubscribed, bounced and spam-reporting addresses are always left out.'}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label className="text-muted-foreground">Email check result</Label>
                {STATUSES.map((s) => (
                  <label key={s.id} className="flex items-center gap-2 text-sm text-foreground">
                    <input
                      type="checkbox"
                      disabled={!editable || audienceLocked}
                      checked={c.audience.statuses.includes(s.id)}
                      onChange={(e) =>
                        update('audience', {
                          ...c.audience,
                          statuses: e.target.checked ? [...c.audience.statuses, s.id] : c.audience.statuses.filter((x) => x !== s.id),
                        })
                      }
                    />
                    {s.label} <span className="text-xs text-muted-foreground">— {s.hint}</span>
                  </label>
                ))}
                <label className="flex items-center gap-2 text-sm text-foreground">
                  <input
                    type="checkbox"
                    disabled={!editable || audienceLocked}
                    checked={c.audience.include_unchecked}
                    onChange={(e) => update('audience', { ...c.audience, include_unchecked: e.target.checked })}
                  />
                  Not checked yet <span className="text-xs text-amber-600">— higher bounce risk; verify first</span>
                </label>
              </div>
              <div className="space-y-2">
                <Label className="text-muted-foreground">Only contacts with any of these tags (leave empty for everyone)</Label>
                <div className="flex flex-wrap gap-2">
                  {tags.map((t) => {
                    const on = c.audience.tag_ids.includes(t.id);
                    return (
                      <button
                        key={t.id}
                        type="button"
                        disabled={!editable || audienceLocked}
                        onClick={() =>
                          update('audience', {
                            ...c.audience,
                            tag_ids: on ? c.audience.tag_ids.filter((x) => x !== t.id) : [...c.audience.tag_ids, t.id],
                          })
                        }
                        className={`rounded-full border px-3 py-1 text-xs ${on ? 'border-primary bg-primary text-primary-foreground' : 'border-border text-foreground'}`}
                      >
                        {t.name}
                      </button>
                    );
                  })}
                  {!tags.length && <span className="text-xs text-muted-foreground">No tags yet</span>}
                </div>
              </div>
              <div className="flex items-center gap-3">
                <Button variant="outline" size="sm" onClick={countAudience} disabled={counting}>
                  {counting ? <Loader2 className="size-4 animate-spin" /> : null} Count contacts
                </Button>
                {count !== null && <span className="text-sm text-foreground"><b>{count.toLocaleString()}</b> contacts will get this email</span>}
              </div>
            </CardContent>
          </Card>

          {editable && (
            <Card>
              <CardHeader>
                <CardTitle className="text-foreground">Test &amp; send</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex gap-2">
                  <Input value={testTo} onChange={(e) => setTestTo(e.target.value)} placeholder="you@example.com" />
                  <Button variant="outline" onClick={sendTest} disabled={busy === 'test'}>
                    {busy === 'test' ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />} Send test
                  </Button>
                </div>
                {c.status === 'draft' && (
                  <Button onClick={start} disabled={!!busy || !c.subject.trim()}>
                    {busy === 'start' ? <Loader2 className="size-4 animate-spin" /> : <Play className="size-4" />} Send campaign
                  </Button>
                )}
              </CardContent>
            </Card>
          )}
        </div>

        <Card className="xl:sticky xl:top-4 xl:self-start">
          <CardHeader>
            <CardTitle className="text-foreground">Preview</CardTitle>
            <CardDescription className="text-muted-foreground">
              <b>{preview(c.subject) || 'No subject'}</b>
              {c.preheader ? ` — ${preview(c.preheader)}` : ''}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <iframe title="Email preview" sandbox="" srcDoc={srcDoc} className="h-[640px] w-full rounded-md border border-border bg-white" />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function Stat({ label, value, of }: { label: string; value: number; of: number }) {
  return (
    <div className="rounded-lg border border-border p-2">
      <div className="text-lg font-semibold text-foreground">{of ? `${Math.round((value / of) * 100)}%` : '—'}</div>
      <div className="text-[11px] text-muted-foreground">
        {label} · {value.toLocaleString()}
      </div>
    </div>
  );
}
