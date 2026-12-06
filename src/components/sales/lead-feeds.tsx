"use client";

// IndiaMART and TradeIndia enquiries → Leads, every 30 minutes.
// Shown on Leads and on Stores & marketplaces.

import { useCallback, useEffect, useState, type CSSProperties } from "react";
import { AlertTriangle, CheckCircle2, Inbox, Loader2, RefreshCw, Unplug } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

interface Feed {
  id: string;
  kind: "indiamart" | "tradeindia";
  name: string;
  enabled: boolean;
  status: "ok" | "error";
  last_error: string | null;
  synced_until: string | null;
  last_run_at: string | null;
  leads_total: number;
}

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) } });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body?.error ?? `Request failed (${res.status})`);
  return body as T;
}

const fieldCls = "h-11 w-full rounded-xl border bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring";
const masked = { WebkitTextSecurity: "disc" } as CSSProperties;
const noFill = { autoComplete: "off", spellCheck: false, "data-1p-ignore": true, "data-lpignore": "true" } as const;
const when = (s: string | null) => (s ? new Date(s).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "not yet");

const FORMS = {
  indiamart: {
    label: "IndiaMART",
    steps: (
      <>
        On <b>seller.indiamart.com</b> open <b>Lead Manager → ⋮ → Import/Export Leads → Pull API</b> and click <b>Generate Key</b>. Paste the key here.
        Making a new key later stops the old one.
      </>
    ),
    fields: [{ key: "key", placeholder: "IndiaMART Pull API key", secret: true }],
  },
  tradeindia: {
    label: "TradeIndia",
    steps: (
      <>
        On <b>tradeindia.com</b> open <b>My TradeIndia → Leads and Inquiries → My Inquiry / Buy Trade Leads API</b> and copy your userid, profile_id and key.
      </>
    ),
    fields: [
      { key: "user_id", placeholder: "User ID", secret: false },
      { key: "profile_id", placeholder: "Profile ID", secret: false },
      { key: "key", placeholder: "Key", secret: true },
    ],
  },
} as const;

type Kind = keyof typeof FORMS;

function Connect({ kind, onDone }: { kind: Kind; onDone: () => void }) {
  const [v, setV] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const form = FORMS[kind];
  const ready = form.fields.every((f) => v[f.key]?.trim());
  const submit = async () => {
    setBusy(true);
    try {
      const r = await api<{ ok: boolean; saved?: number; error?: string }>("/api/lead-feeds", {
        method: "POST",
        body: JSON.stringify({ kind, ...v }),
      });
      setV({});
      if (r.ok) toast.success(`${form.label} connected: ${r.saved ?? 0} leads from the last 7 days added`);
      else toast.warning(`${form.label} saved. ${r.error ?? ""}`);
      onDone();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-col gap-2.5">
      <p className="text-sm text-muted-foreground">{form.steps}</p>
      {form.fields.map((f) => (
        <input
          key={f.key}
          className={fieldCls}
          placeholder={f.placeholder}
          name={`feed-${kind}-${f.key}`}
          type="text"
          style={f.secret ? masked : undefined}
          value={v[f.key] ?? ""}
          onChange={(e) => setV((x) => ({ ...x, [f.key]: e.target.value }))}
          {...noFill}
        />
      ))}
      <button
        onClick={submit}
        disabled={busy || !ready}
        className="flex h-11 items-center justify-center gap-2 rounded-xl bg-primary font-semibold text-primary-foreground disabled:opacity-50"
      >
        {busy && <Loader2 className="size-4 animate-spin" />}
        {busy ? "Checking and importing…" : `Connect ${form.label}`}
      </button>
    </div>
  );
}

function FeedCard({ feed, onChange }: { feed: Feed; onChange: () => void }) {
  const [busy, setBusy] = useState(false);
  const check = async () => {
    setBusy(true);
    try {
      const r = await api<{ ok: boolean; saved: number; fetched: number }>(`/api/lead-feeds/${feed.id}/sync`, { method: "POST" });
      toast.success(`${r.fetched} enquiries checked, ${r.saved} new leads`);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
      onChange();
    }
  };
  const toggle = async (enabled: boolean) => {
    try {
      await api(`/api/lead-feeds/${feed.id}`, { method: "PATCH", body: JSON.stringify({ enabled }) });
      onChange();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  const remove = async () => {
    if (!window.confirm(`Disconnect ${feed.name}? Leads already brought in stay.`)) return;
    try {
      await api(`/api/lead-feeds/${feed.id}`, { method: "DELETE" });
      onChange();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  return (
    <div className="flex flex-col gap-2 rounded-2xl border bg-card p-4">
      <div className="flex items-center gap-2">
        <Inbox className="size-5 text-primary" aria-hidden="true" />
        <div>
          <h3 className="font-semibold">{feed.name}</h3>
          <p className="text-xs text-muted-foreground">
            {feed.leads_total} leads · last check {when(feed.last_run_at)}
          </p>
        </div>
        {feed.status === "ok" ? (
          <span className="ml-auto flex items-center gap-1 rounded-full bg-primary/15 px-2.5 py-1 text-[11px] font-semibold text-primary">
            <CheckCircle2 className="size-3.5" /> {feed.enabled ? "On" : "Paused"}
          </span>
        ) : (
          <span className="ml-auto flex items-center gap-1 rounded-full bg-destructive/15 px-2.5 py-1 text-[11px] font-semibold text-destructive">
            <AlertTriangle className="size-3.5" /> Problem
          </span>
        )}
      </div>
      {feed.last_error && <p className="rounded-xl bg-destructive/10 p-2.5 text-sm text-destructive">{feed.last_error}</p>}
      <div className="flex items-center gap-2">
        <button onClick={check} disabled={busy} className="flex h-9 items-center gap-1.5 rounded-xl border px-3 text-sm font-medium disabled:opacity-40">
          {busy ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Check now
        </button>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" className="size-4 accent-primary" checked={feed.enabled} onChange={(e) => toggle(e.target.checked)} />
          Every 30 min
        </label>
        <button onClick={remove} className="ml-auto flex items-center gap-1 text-xs text-muted-foreground hover:text-destructive">
          <Unplug className="size-3.5" /> Disconnect
        </button>
      </div>
    </div>
  );
}

export function LeadFeeds({ compact = false }: { compact?: boolean }) {
  const [feeds, setFeeds] = useState<Feed[] | null>(null);
  const [open, setOpen] = useState<Kind | null>(null);
  const load = useCallback(() => api<{ feeds: Feed[] }>("/api/lead-feeds").then((r) => setFeeds(r.feeds), () => setFeeds([])), []);
  useEffect(() => {
    void load();
  }, [load]);
  if (!feeds) return null;
  const missing = (Object.keys(FORMS) as Kind[]).filter((k) => !feeds.some((f) => f.kind === k));
  if (compact && feeds.length === 0 && !open) {
    return (
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border bg-card p-3 text-sm">
        <span className="text-muted-foreground">Bring enquiries in automatically:</span>
        {missing.map((k) => (
          <button key={k} onClick={() => setOpen(k)} className="rounded-xl border px-3 py-1.5 font-medium text-primary">
            Connect {FORMS[k].label}
          </button>
        ))}
      </div>
    );
  }
  return (
    <section className="flex flex-col gap-2">
      {!compact && <h2 className="text-sm font-bold">Lead sources</h2>}
      {feeds.map((f) => (
        <FeedCard key={f.id} feed={f} onChange={() => void load()} />
      ))}
      {missing.length > 0 && (
        <div className="flex flex-col gap-3 rounded-2xl border bg-card p-4">
          <div className="flex flex-wrap gap-2">
            {missing.map((k) => (
              <button
                key={k}
                onClick={() => setOpen(open === k ? null : k)}
                className={cn("h-10 rounded-xl border px-4 text-sm font-medium", open === k && "border-primary bg-primary/15 text-primary")}
              >
                Connect {FORMS[k].label}
              </button>
            ))}
          </div>
          {open && missing.includes(open) && (
            <Connect
              kind={open}
              onDone={() => {
                setOpen(null);
                void load();
              }}
            />
          )}
        </div>
      )}
    </section>
  );
}
