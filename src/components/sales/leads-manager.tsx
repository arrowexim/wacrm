"use client";

// Leads from every channel, for any business. Desktop /leads and the
// phone app's Leads screen.

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronDown, Loader2, MessageCircle, Plus, Search, Upload } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { isSelloraApp, whatsappHref } from "@/lib/wa-link";

type Status = "new" | "contacted" | "qualified" | "quoted" | "won" | "lost";
type Score = "hot" | "warm" | "cold";
interface Lead {
  id: string;
  name: string | null;
  phone: string | null;
  email: string | null;
  company: string | null;
  country: string | null;
  source: string;
  status: Status;
  score: Score;
  interest: string | null;
  value: number | null;
  currency: string;
  notes: string | null;
  created_at: string;
  conversation_id: string | null;
  contact: { id: string; name: string | null; phone: string } | null;
}

const SOURCES: { id: string; label: string }[] = [
  { id: "whatsapp", label: "WhatsApp" },
  { id: "alibaba", label: "Alibaba" },
  { id: "indiamart", label: "IndiaMART" },
  { id: "tradeindia", label: "TradeIndia" },
  { id: "globalsources", label: "Global Sources" },
  { id: "exportersindia", label: "ExportersIndia" },
  { id: "website", label: "Website" },
  { id: "instagram", label: "Instagram" },
  { id: "facebook", label: "Facebook" },
  { id: "ads", label: "Ads" },
  { id: "marketplace", label: "Marketplace" },
  { id: "email", label: "Email" },
  { id: "referral", label: "Referral" },
  { id: "other", label: "Other" },
];
const sourceLabel = (s: string) => SOURCES.find((x) => x.id === s)?.label ?? s;
const STATUSES: { id: Status; label: string }[] = [
  { id: "new", label: "New" },
  { id: "contacted", label: "Contacted" },
  { id: "qualified", label: "Qualified" },
  { id: "quoted", label: "Quoted" },
  { id: "won", label: "Won" },
  { id: "lost", label: "Lost" },
];
const SCORE_CLS: Record<Score, string> = {
  hot: "bg-destructive/15 text-destructive",
  warm: "bg-primary/15 text-primary",
  cold: "bg-muted text-muted-foreground",
};

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) } });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body?.error ?? `Request failed (${res.status})`);
  return body as T;
}

const fieldCls = "h-10 w-full rounded-xl border bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring";
const chip = (on: boolean) =>
  cn("h-8 flex-none rounded-full px-3 text-xs font-semibold", on ? "bg-primary text-primary-foreground" : "bg-card text-muted-foreground border");

export function LeadsManager({ chatHref = (id: string) => `/inbox?c=${id}` }: { chatHref?: (conversationId: string) => string }) {
  const [leads, setLeads] = useState<Lead[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<Status | "open" | "all">("open");
  const [score, setScore] = useState<Score | "all">("all");
  const [panel, setPanel] = useState<"none" | "add" | "import">("none");
  const [open, setOpen] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setLeads((await api<{ leads: Lead[] }>("/api/leads")).leads);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return (leads ?? []).filter(
      (l) =>
        (status === "all" || (status === "open" ? !["won", "lost"].includes(l.status) : l.status === status)) &&
        (score === "all" || l.score === score) &&
        (!t || [l.name, l.phone, l.email, l.company, l.country, l.interest].some((v) => (v ?? "").toLowerCase().includes(t))),
    );
  }, [leads, q, status, score]);

  const count = (f: (l: Lead) => boolean) => (leads ?? []).filter(f).length;

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-3 gap-2.5">
        {[
          { label: "New", value: count((l) => l.status === "new") },
          { label: "Hot, open", value: count((l) => l.score === "hot" && !["won", "lost"].includes(l.status)), cls: "text-destructive" },
          { label: "Won", value: count((l) => l.status === "won"), cls: "text-primary" },
        ].map((k) => (
          <div key={k.label} className="rounded-2xl border bg-card p-3">
            <div className="text-xs text-muted-foreground">{k.label}</div>
            <div className={cn("mt-1 text-xl font-bold", k.cls)}>{k.value}</div>
          </div>
        ))}
      </div>

      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <label htmlFor="lead-search" className="sr-only">Search leads</label>
          <input id="lead-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, phone, country…" className={cn(fieldCls, "pl-9")} />
        </div>
        <button onClick={() => setPanel(panel === "import" ? "none" : "import")} className="flex h-10 flex-none items-center gap-1.5 rounded-xl border px-3 text-sm font-semibold" aria-label="Import leads">
          <Upload className="size-4" aria-hidden="true" />
        </button>
        <button onClick={() => setPanel(panel === "add" ? "none" : "add")} className="flex h-10 flex-none items-center gap-1.5 rounded-xl bg-primary px-3.5 text-sm font-semibold text-primary-foreground">
          <Plus className="size-4" aria-hidden="true" /> Lead
        </button>
      </div>

      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {(["open", "all"] as const).map((s) => (
          <button key={s} onClick={() => setStatus(s)} className={chip(status === s)}>{s === "open" ? "Open" : "All"}</button>
        ))}
        {STATUSES.map((s) => (
          <button key={s.id} onClick={() => setStatus(s.id)} className={chip(status === s.id)}>{s.label}</button>
        ))}
        <span className="w-2 flex-none" />
        {(["all", "hot", "warm", "cold"] as const).map((s) => (
          <button key={s} onClick={() => setScore(s)} className={chip(score === s)}>{s === "all" ? "Any score" : s[0].toUpperCase() + s.slice(1)}</button>
        ))}
      </div>

      {panel === "add" && <AddLead onDone={() => { setPanel("none"); void load(); }} />}
      {panel === "import" && <ImportLeads onDone={() => { setPanel("none"); void load(); }} />}

      {error && <p className="text-sm text-destructive">{error}</p>}
      {!leads && !error && <Loader2 className="mx-auto mt-8 size-6 animate-spin text-muted-foreground" />}
      {leads && shown.length === 0 && (
        <p className="mt-4 text-center text-sm text-muted-foreground">
          {leads.length === 0 ? "No leads yet. New WhatsApp buyers appear here automatically. Tap the upload button to add your existing chats or import a list." : "Nothing matches."}
        </p>
      )}

      {shown.map((l) => (
        <LeadCard key={l.id} l={l} open={open === l.id} onToggle={() => setOpen(open === l.id ? null : l.id)} onChange={load} chatHref={chatHref} />
      ))}
    </div>
  );
}

function LeadCard({ l, open, onToggle, onChange, chatHref }: { l: Lead; open: boolean; onToggle: () => void; onChange: () => void; chatHref: (id: string) => string }) {
  const [notes, setNotes] = useState(l.notes ?? "");
  const [value, setValue] = useState(l.value == null ? "" : String(l.value));
  const patch = async (body: Record<string, unknown>, msg?: string) => {
    try {
      await api(`/api/leads/${l.id}`, { method: "PATCH", body: JSON.stringify(body) });
      if (msg) toast.success(msg);
      onChange();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };
  const title = l.name || l.company || l.phone || l.email || "Lead";
  return (
    <div className="rounded-2xl border bg-card">
      <button onClick={onToggle} className="flex w-full items-start gap-3 p-3.5 text-left" aria-expanded={open}>
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="flex items-center gap-2">
            <span className="truncate text-sm font-semibold">{title}</span>
            <span className={cn("flex-none rounded-full px-2 py-0.5 text-[10.5px] font-bold uppercase", SCORE_CLS[l.score])}>{l.score}</span>
          </span>
          <span className="truncate text-xs text-muted-foreground">
            {[sourceLabel(l.source), l.country, STATUSES.find((s) => s.id === l.status)?.label, new Date(l.created_at).toLocaleDateString("en-IN")].filter(Boolean).join(" · ")}
          </span>
          {l.interest && <span className="line-clamp-2 text-[13px]">{l.interest}</span>}
        </span>
        <ChevronDown className={cn("mt-1 size-4 flex-none text-muted-foreground transition", open && "rotate-180")} aria-hidden="true" />
      </button>
      {open && (
        <div className="flex flex-col gap-2.5 border-t px-3.5 pb-3.5 pt-3">
          <div className="text-xs text-muted-foreground">
            {[l.phone && `+${l.phone.replace(/^\+/, "")}`, l.email, l.company].filter(Boolean).join(" · ")}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {STATUSES.map((s) => (
              <button key={s.id} onClick={() => void patch({ status: s.id })} className={chip(l.status === s.id)}>{s.label}</button>
            ))}
          </div>
          <div className="flex gap-1.5">
            {(["hot", "warm", "cold"] as const).map((s) => (
              <button key={s} onClick={() => void patch({ score: s })} className={chip(l.score === s)}>{s[0].toUpperCase() + s.slice(1)}</button>
            ))}
          </div>
          <div className="grid grid-cols-[1fr_120px] gap-2">
            <div>
              <label htmlFor={`n-${l.id}`} className="text-[11px] text-muted-foreground">Notes</label>
              <input id={`n-${l.id}`} value={notes} onChange={(e) => setNotes(e.target.value)} className={fieldCls} />
            </div>
            <div>
              <label htmlFor={`v-${l.id}`} className="text-[11px] text-muted-foreground">Deal value ({l.currency})</label>
              <input id={`v-${l.id}`} type="number" inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} className={fieldCls} />
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button onClick={() => void patch({ notes, value }, "Saved")} className="h-9 rounded-xl bg-primary px-3.5 text-xs font-semibold text-primary-foreground">Save</button>
            {l.conversation_id && (
              <Link href={chatHref(l.conversation_id)} className="flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold">
                <MessageCircle className="size-3.5" aria-hidden="true" /> Open chat
              </Link>
            )}
            {!l.conversation_id && l.phone && (
              <a
                href={whatsappHref(l.phone)}
                target={isSelloraApp() ? undefined : "_blank"}
                rel="noreferrer"
                className="flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold"
              >
                <MessageCircle className="size-3.5" aria-hidden="true" /> WhatsApp
              </a>
            )}
            <button
              onClick={async () => {
                try {
                  await api("/api/tasks", {
                    method: "POST",
                    body: JSON.stringify({ title: `Follow up ${title}`, lead_id: l.id, contact_id: l.contact?.id, due_at: new Date(Date.now() + 24 * 3600e3).toISOString() }),
                  });
                  toast.success("Task added for tomorrow");
                } catch (e) {
                  toast.error(e instanceof Error ? e.message : String(e));
                }
              }}
              className="h-9 rounded-xl border px-3 text-xs font-semibold"
            >
              + Task for tomorrow
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function AddLead({ onDone }: { onDone: () => void }) {
  const [f, setF] = useState({ name: "", phone: "", email: "", company: "", country: "", source: "whatsapp", interest: "", value: "" });
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <div className="flex flex-col gap-2 rounded-2xl border bg-card p-3.5">
      <div className="grid grid-cols-2 gap-2">
        {([["name", "Name"], ["company", "Company"], ["phone", "Phone (with country code)"], ["email", "Email"], ["country", "Country"]] as const).map(([k, label]) => (
          <div key={k}>
            <label htmlFor={`al-${k}`} className="text-[11px] text-muted-foreground">{label}</label>
            <input id={`al-${k}`} value={f[k]} onChange={set(k)} className={fieldCls} />
          </div>
        ))}
        <div>
          <label htmlFor="al-source" className="text-[11px] text-muted-foreground">Source</label>
          <select id="al-source" value={f.source} onChange={set("source")} className={fieldCls}>
            {SOURCES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
        </div>
      </div>
      <div>
        <label htmlFor="al-interest" className="text-[11px] text-muted-foreground">What they want (used to score hot / warm / cold)</label>
        <textarea id="al-interest" value={f.interest} onChange={set("interest")} rows={2} className={cn(fieldCls, "h-auto py-2")} />
      </div>
      <button
        disabled={busy || !(f.name || f.phone || f.email)}
        onClick={async () => {
          setBusy(true);
          try {
            await api("/api/leads", { method: "POST", body: JSON.stringify(f) });
            toast.success("Lead added");
            onDone();
          } catch (e) {
            toast.error(e instanceof Error ? e.message : String(e));
          } finally {
            setBusy(false);
          }
        }}
        className="flex h-10 items-center justify-center gap-2 rounded-xl bg-primary text-sm font-semibold text-primary-foreground disabled:opacity-50"
      >
        {busy && <Loader2 className="size-4 animate-spin" />} Add lead
      </button>
    </div>
  );
}

function ImportLeads({ onDone }: { onDone: () => void }) {
  const [source, setSource] = useState("alibaba");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [chatsBusy, setChatsBusy] = useState(false);
  return (
    <div className="flex flex-col gap-2 rounded-2xl border bg-card p-3.5">
      <div className="flex flex-col gap-2 border-b pb-3">
        <p className="text-xs text-muted-foreground">
          Add a lead for every WhatsApp chat where the buyer has written to you. Chats that already have a lead are skipped.
        </p>
        <button
          disabled={chatsBusy}
          onClick={async () => {
            setChatsBusy(true);
            try {
              const r = await api<{ added: number; already: number; no_buyer_message: number }>("/api/leads/from-chats", { method: "POST" });
              toast.success(r.added ? `${r.added} WhatsApp chats added as leads` : "Every WhatsApp chat already has a lead");
              onDone();
            } catch (e) {
              toast.error(e instanceof Error ? e.message : String(e));
            } finally {
              setChatsBusy(false);
            }
          }}
          className="flex h-10 items-center justify-center gap-2 rounded-xl border text-sm font-semibold disabled:opacity-50"
        >
          {chatsBusy ? <Loader2 className="size-4 animate-spin" /> : <MessageCircle className="size-4" aria-hidden="true" />} Add my WhatsApp chats
        </button>
      </div>
      <p className="text-xs text-muted-foreground">
        Copy your leads from Alibaba, IndiaMART, TradeIndia or a spreadsheet (with the header row if there is one) and paste them here.
        One lead per line also works: name, phone, email.
      </p>
      <div>
        <label htmlFor="il-source" className="text-[11px] text-muted-foreground">They came from</label>
        <select id="il-source" value={source} onChange={(e) => setSource(e.target.value)} className={fieldCls}>
          {SOURCES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
        </select>
      </div>
      <label htmlFor="il-text" className="sr-only">Pasted leads</label>
      <textarea id="il-text" value={text} onChange={(e) => setText(e.target.value)} rows={6} placeholder={"Name\tMobile\tEmail\tCountry\tRequirement\n…"} className={cn(fieldCls, "h-auto py-2 font-mono text-xs")} />
      <button
        disabled={busy || !text.trim()}
        onClick={async () => {
          setBusy(true);
          try {
            const r = await api<{ imported: number }>("/api/leads/import", { method: "POST", body: JSON.stringify({ source, text }) });
            toast.success(`${r.imported} leads imported`);
            onDone();
          } catch (e) {
            toast.error(e instanceof Error ? e.message : String(e));
          } finally {
            setBusy(false);
          }
        }}
        className="flex h-10 items-center justify-center gap-2 rounded-xl bg-primary text-sm font-semibold text-primary-foreground disabled:opacity-50"
      >
        {busy && <Loader2 className="size-4 animate-spin" />} Import
      </button>
    </div>
  );
}
