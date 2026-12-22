'use client';

import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { CheckCircle2, Loader2, Mail, TriangleAlert } from 'lucide-react';

import { useAuth } from '@/hooks/use-auth';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { SettingsPanelHead } from './settings-panel-head';

interface SesInfo {
  productionAccess: boolean;
  sendingEnabled: boolean;
  max24HourSend: number;
  maxSendRate: number;
  sentLast24Hours: number;
  identityVerified: boolean | null;
  identityDkim: string | null;
}

interface Cfg {
  configured: boolean;
  region?: string;
  from_email?: string;
  from_name?: string;
  reply_to?: string | null;
  footer_address?: string;
  configuration_set?: string | null;
  max_per_second?: number;
  access_key_hint?: string;
  ses?: SesInfo | null;
  ses_error?: string | null;
}

const EMPTY = {
  region: 'us-east-1',
  access_key_id: '',
  secret_key: '',
  from_email: '',
  from_name: '',
  reply_to: '',
  footer_address: '',
  configuration_set: '',
  max_per_second: '10',
};

export function EmailSendingSettings() {
  const { canEditSettings } = useAuth();
  const [cfg, setCfg] = useState<Cfg | null>(null);
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);

  const fetchCfg = useCallback(async (): Promise<Cfg | null> => {
    const r = await fetch('/api/email/config', { cache: 'no-store' });
    const d = await r.json().catch(() => null);
    if (!r.ok || !d) {
      toast.error(d?.error ?? 'Could not load email settings.');
      return null;
    }
    return d as Cfg;
  }, []);

  const apply = (d: Cfg) => {
    setCfg(d);
    if (d.configured) {
      setForm({
        region: d.region ?? 'us-east-1',
        access_key_id: '',
        secret_key: '',
        from_email: d.from_email ?? '',
        from_name: d.from_name ?? '',
        reply_to: d.reply_to ?? '',
        footer_address: d.footer_address ?? '',
        configuration_set: d.configuration_set ?? '',
        max_per_second: String(d.max_per_second ?? 10),
      });
    }
  };

  useEffect(() => {
    let cancelled = false;
    fetchCfg().then((d) => {
      if (!cancelled && d) apply(d);
    });
    return () => {
      cancelled = true;
    };
  }, [fetchCfg]);

  const set = (k: keyof typeof EMPTY) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  async function save() {
    setSaving(true);
    const body: Record<string, unknown> = { ...form, max_per_second: Number(form.max_per_second) };
    if (!form.access_key_id) delete body.access_key_id;
    if (!form.secret_key) delete body.secret_key;
    const r = await fetch('/api/email/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const d = await r.json().catch(() => null);
    setSaving(false);
    if (!r.ok) {
      toast.error(d?.error ?? 'Could not save.');
      return;
    }
    toast.success('Email sending saved — Amazon SES accepted the keys.');
    const fresh = await fetchCfg();
    if (fresh) apply(fresh);
  }

  if (!cfg) return <Loader2 className="size-5 animate-spin text-muted-foreground" />;
  const ses = cfg.ses;

  return (
    <section className="max-w-2xl space-y-5 animate-in fade-in-50 duration-200">
      <SettingsPanelHead
        title="Email sending"
        description="Connect your own Amazon SES account to send email campaigns. Keys are stored encrypted. Use a sending subdomain (e.g. news.yourdomain.com) so campaign reputation never affects your main inbox."
      />

      {cfg.configured && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-foreground">
              <Mail className="size-4 text-primary" />
              Amazon SES status
            </CardTitle>
            <CardDescription className="text-muted-foreground">
              {cfg.ses_error ? `Could not reach SES: ${cfg.ses_error}` : `Region ${cfg.region} · key ${cfg.access_key_hint}`}
            </CardDescription>
          </CardHeader>
          {ses && (
            <CardContent className="space-y-2 text-sm">
              <Status ok={ses.identityVerified === true} label={ses.identityVerified ? `${cfg.from_email} is verified (DKIM ${ses.identityDkim ?? '—'})` : `${cfg.from_email} (or its domain) is not verified in SES yet — add the DNS records SES gives you`} />
              <Status ok={ses.productionAccess} label={ses.productionAccess ? 'Production access: can email anyone' : 'Sandbox: SES only sends to verified addresses until you request production access'} />
              <Status ok={ses.sendingEnabled} label={ses.sendingEnabled ? 'Sending enabled' : 'Sending is paused on this SES account'} />
              <p className="pt-1 text-muted-foreground">
                Limit: {ses.max24HourSend.toLocaleString()} emails / 24 h · {ses.maxSendRate}/second · sent in last 24 h: {ses.sentLast24Hours.toLocaleString()}
              </p>
            </CardContent>
          )}
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-foreground">{cfg.configured ? 'Settings' : 'Connect Amazon SES'}</CardTitle>
          <CardDescription className="text-muted-foreground">
            In AWS, create an IAM user with the <b>AmazonSESFullAccess</b> policy and an access key, then paste it here.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <Field label="AWS region" hint="Where your SES identity is, e.g. us-east-1 or ap-south-1">
            <Input value={form.region} onChange={set('region')} disabled={!canEditSettings} />
          </Field>
          <Field label="Max emails per second" hint="Capped at your SES send rate">
            <Input type="number" min={1} max={200} value={form.max_per_second} onChange={set('max_per_second')} disabled={!canEditSettings} />
          </Field>
          <Field label="Access key ID" hint={cfg.configured ? 'Leave empty to keep the saved key' : undefined}>
            <Input value={form.access_key_id} onChange={set('access_key_id')} autoComplete="off" placeholder={cfg.configured ? cfg.access_key_hint : 'AKIA…'} disabled={!canEditSettings} />
          </Field>
          <Field label="Secret access key" hint={cfg.configured ? 'Leave empty to keep the saved secret' : undefined}>
            <Input type="password" value={form.secret_key} onChange={set('secret_key')} autoComplete="off" placeholder={cfg.configured ? '•••••••• (saved)' : ''} disabled={!canEditSettings} />
          </Field>
          <Field label="From name">
            <Input value={form.from_name} onChange={set('from_name')} placeholder="Your business name" disabled={!canEditSettings} />
          </Field>
          <Field label="From email" hint="Must be verified in SES">
            <Input value={form.from_email} onChange={set('from_email')} placeholder="offers@news.yourdomain.com" disabled={!canEditSettings} />
          </Field>
          <Field label="Reply-to email" hint="Where replies go (your real inbox)">
            <Input value={form.reply_to} onChange={set('reply_to')} placeholder="sales@yourdomain.com" disabled={!canEditSettings} />
          </Field>
          <Field label="SES configuration set (optional)" hint="For bounce/complaint events">
            <Input value={form.configuration_set} onChange={set('configuration_set')} disabled={!canEditSettings} />
          </Field>
          <div className="sm:col-span-2">
            <Field label="Business postal address" hint="Shown at the bottom of every email — required by anti-spam law">
              <Textarea rows={3} value={form.footer_address} onChange={set('footer_address')} disabled={!canEditSettings} />
            </Field>
          </div>
          {canEditSettings && (
            <div className="sm:col-span-2">
              <Button onClick={save} disabled={saving}>
                {saving ? <Loader2 className="size-4 animate-spin" /> : null}
                {cfg.configured ? 'Save' : 'Connect'}
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-foreground">Bounces &amp; spam complaints</CardTitle>
          <CardDescription className="text-muted-foreground">
            In SES, send Bounce and Complaint notifications for your identity to an SNS topic, and subscribe this HTTPS address to it.
            Hard bounces and complaints are then blocked from all future campaigns automatically.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <code className="block break-all rounded-md bg-muted px-3 py-2 text-xs">
            {typeof window !== 'undefined' ? window.location.origin : ''}/api/public/email/ses-events
          </code>
        </CardContent>
      </Card>
    </section>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1.5">
      <Label className="text-muted-foreground">{label}</Label>
      {children}
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

function Status({ ok, label }: { ok: boolean; label: string }) {
  return (
    <p className="flex items-start gap-2">
      {ok ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-500" /> : <TriangleAlert className="mt-0.5 size-4 shrink-0 text-amber-500" />}
      <span className="text-foreground">{label}</span>
    </p>
  );
}
