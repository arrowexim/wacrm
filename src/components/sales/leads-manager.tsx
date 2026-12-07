"use client";

// Leads from every channel, for any business. Desktop /leads and the
// phone app's Leads screen.

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Columns3, List, Loader2, MessageCircle, Plus, Search, Upload } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { isSelloraApp, whatsappHref } from "@/lib/wa-link";
import { SCORE_CLS, STATUSES } from "./lead-detail";
import { CoachCard } from "./coach-card";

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
  ai_next_step: string | null;
  ai_draft: string | null;
  next_followup_at: string | null;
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
async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) } });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body?.error ?? `Request failed (${res.status})`);
  return body as T;
}

const fieldCls = "h-10 w-full rounded-xl border bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring";
const chip = (on: boolean) =>
  cn("h-8 flex-none rounded-full px-3 text-xs font-semibold", on ? "bg-primary text-primary-foreground" : "bg-card text-muted-foreground border");

export function LeadsManager({
  chatHref = (id: string) => `/inbox?c=${id}`,
  leadHref = (id: string) => `/leads/${id}`,
}: {
  chatHref?: (conversationId: string) => string;
  leadHref?: (leadId: string) => string;
}) {
  void chatHref;
  const [leads, setLeads] = useState<Lead[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<Status | "open" | "all" | "due">("open");
  const [score, setScore] = useState<Score | "all">("all");
  const [source, setSource] = useState<string>("all");
  const [panel, setPanel] = useState<"none" | "add" | "import">("none");
  const [view, setView] = useState<"list" | "board">("list");
  const [dragging, setDragging] = useState<string | null>(null);
  const [now] = useState(() => Date.now());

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
    try {
      const v = window.localStorage.getItem("sellora.leads.view");
      if (v === "board" || v === "list") setView(v);
    } catch {
      /* storage unavailable */
    }
  }, [load]);
  const setViewSaved = (v: "list" | "board") => {
    setView(v);
    try {
      window.localStorage.setItem("sellora.leads.view", v);
    } catch {
      /* storage unavailable */
    }
  };

  const isDue = (l: Lead) => !!l.next_followup_at && new Date(l.next_followup_at).getTime() <= now && !["won", "lost"].includes(l.status);
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return (leads ?? []).filter(
      (l) =>
        (view === "board" ||
          status === "all" ||
          (status === "open" ? !["won", "lost"].includes(l.status) : status === "due" ? isDue(l) : l.status === status)) &&
        (score === "all" || l.score === score) &&
        (source === "all" || l.source === source) &&
        (!t || [l.name, l.phone, l.email, l.company, l.country, l.interest].some((v) => (v ?? "").toLowerCase().includes(t))),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leads, q, status, score, source, view]);

  const count = (f: (l: Lead) => boolean) => (leads ?? []).filter(f).length;
  const openValue = (leads ?? []).filter((l) => !["won", "lost"].includes(l.status) && l.value).reduce((a, l) => a + Number(l.value), 0);
  const sourcesPresent = [...new Set((leads ?? []).map((l) => l.source))];

  const move = async (id: string, to: Status) => {
    const l = leads?.find((x) => x.id === id);
    if (!l || l.status === to) return;
    setLeads((cur) => cur?.map((x) => (x.id === id ? { ...x, status: to } : x)) ?? null);
    try {
      await api(`/api/leads/${id}`, { method: "PATCH", body: JSON.stringify({ status: to }) });
      toast.success(`Moved to ${STATUSES.find((s) => s.id === to)?.label}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
      void load();
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        {[
          { label: "New", value: count((l) => l.status === "new"), on: () => setStatus("new") },
          { label: "Hot, open", value: count((l) => l.score === "hot" && !["won", "lost"].includes(l.status)), cls: "text-destructive", on: () => { setStatus("open"); setScore("hot"); } },
          { label: "Follow up today", value: count(isDue), cls: "text-destructive", on: () => { setViewSaved("list"); setStatus("due"); } },
          { label: "Open deals", value: openValue ? `$${Math.round(openValue).toLocaleString("en-US")}` : count((l) => !["won", "lost"].includes(l.status)), cls: "text-primary", on: () => setStatus("open") },
        ].map((k) => (
          <button key={k.label} onClick={k.on} className="rounded-2xl border bg-card p-3 text-left">
            <div className="text-xs text-muted-foreground">{k.label}</div>
            <div className={cn("mt-1 text-xl font-bold", k.cls)}>{k.value}</div>
          </button>
        ))}
      </div>

      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <label htmlFor="lead-search" className="sr-only">Search leads</label>
          <input id="lead-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, phone, country…" className={cn(fieldCls, "pl-9")} />
        </div>
        <div className="flex flex-none overflow-hidden rounded-xl border" role="group" aria-label="View">
          <button onClick={() => setViewSaved("list")} aria-pressed={view === "list"} className={cn("flex h-10 items-center px-2.5", view === "list" && "bg-primary text-primary-foreground")} aria-label="List view">
            <List className="size-4" />
          </button>
          <button onClick={() => setViewSaved("board")} aria-pressed={view === "board"} className={cn("flex h-10 items-center px-2.5", view === "board" && "bg-primary text-primary-foreground")} aria-label="Board view">
            <Columns3 className="size-4" />
          </button>
        </div>
        <button onClick={() => setPanel(panel === "import" ? "none" : "import")} className="flex h-10 flex-none items-center gap-1.5 rounded-xl border px-3 text-sm font-semibold" aria-label="Import leads">
          <Upload className="size-4" aria-hidden="true" />
        </button>
        <button onClick={() => setPanel(panel === "add" ? "none" : "add")} className="flex h-10 flex-none items-center gap-1.5 rounded-xl bg-primary px-3.5 text-sm font-semibold text-primary-foreground">
          <Plus className="size-4" aria-hidden="true" /> Lead
        </button>
      </div>

      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {view === "list" && (
          <>
            {(["open", "due", "all"] as const).map((s) => (
              <button key={s} onClick={() => setStatus(s)} className={chip(status === s)}>{s === "open" ? "Open" : s === "due" ? "Follow up today" : "All"}</button>
            ))}
            {STATUSES.map((s) => (
              <button key={s.id} onClick={() => setStatus(s.id)} className={chip(status === s.id)}>{s.label}</button>
            ))}
            <span className="w-2 flex-none" />
          </>
        )}
        {(["all", "hot", "warm", "cold"] as const).map((s) => (
          <button key={s} onClick={() => setScore(s)} className={chip(score === s)}>{s === "all" ? "Any score" : s[0].toUpperCase() + s.slice(1)}</button>
        ))}
        {sourcesPresent.length > 1 && (
          <select aria-label="Source" value={source} onChange={(e) => setSource(e.target.value)} className="h-8 flex-none rounded-full border bg-card px-3 text-xs font-semibold">
            <option value="all">Any source</option>
            {sourcesPresent.map((s) => <option key={s} value={s}>{sourceLabel(s)}</option>)}
          </select>
        )}
      </div>

      {view === "list" && status !== "due" && <CoachCard leadHref={leadHref} />}

      {panel === "add" && <AddLead onDone={() => { setPanel("none"); void load(); }} />}
      {panel === "import" && <ImportLeads onDone={() => { setPanel("none"); void load(); }} />}

      {error && <p className="text-sm text-destructive">{error}</p>}
      {!leads && !error && <Loader2 className="mx-auto mt-8 size-6 animate-spin text-muted-foreground" />}
      {leads && shown.length === 0 && view === "list" && (
        <p className="mt-4 text-center text-sm text-muted-foreground">
          {leads.length === 0 ? "No leads yet. New WhatsApp buyers appear here automatically. Tap the upload button to add your existing chats or import a list." : "Nothing matches."}
        </p>
      )}

      {view === "list" &&
        shown.map((l) => <LeadRow key={l.id} l={l} href={leadHref(l.id)} due={isDue(l)} />)}

      {view === "board" && leads && (
        <div className="-mx-1 flex gap-2.5 overflow-x-auto px-1 pb-2">
          {STATUSES.map((s) => {
            const col = shown.filter((l) => l.status === s.id);
            const sum = col.reduce((a, l) => a + Number(l.value ?? 0), 0);
            return (
              <div
                key={s.id}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  if (dragging) void move(dragging, s.id);
                  setDragging(null);
                }}
                className="flex w-64 flex-none flex-col gap-2 rounded-2xl border bg-muted/30 p-2"
              >
                <div className="flex items-baseline justify-between px-1">
                  <span className="text-sm font-bold">{s.label}</span>
                  <span className="text-xs text-muted-foreground">{col.length}{sum ? ` · $${Math.round(sum).toLocaleString("en-US")}` : ""}</span>
                </div>
                {col.map((l) => (
                  <div key={l.id} draggable onDragStart={() => setDragging(l.id)} onDragEnd={() => setDragging(null)} className={cn(dragging === l.id && "opacity-50")}>
                    <BoardCard l={l} href={leadHref(l.id)} due={isDue(l)} onMove={(to) => void move(l.id, to)} />
                  </div>
                ))}
                {col.length === 0 && <p className="px-1 py-4 text-center text-xs text-muted-foreground">Drop a lead here</p>}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function leadTitle(l: Lead) {
  return l.name || l.company || l.phone || l.email || "Lead";
}

function LeadRow({ l, href, due }: { l: Lead; href: string; due: boolean }) {
  const inApp = isSelloraApp();
  return (
    <div className="flex items-center gap-2 rounded-2xl border bg-card p-3">
      <Link href={href} className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="truncate font-semibold">{leadTitle(l)}</span>
          <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase", SCORE_CLS[l.score])}>{l.score}</span>
          {due && <span className="shrink-0 rounded-full bg-destructive/15 px-2 py-0.5 text-[10px] font-bold text-destructive">Follow up</span>}
        </div>
        <div className="truncate text-xs text-muted-foreground">
          {[STATUSES.find((s) => s.id === l.status)?.label, sourceLabel(l.source), l.country, new Date(l.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })].filter(Boolean).join(" · ")}
        </div>
        {(l.ai_next_step || l.interest) && <div className="mt-0.5 line-clamp-1 text-[13px]">{l.ai_next_step ? `→ ${l.ai_next_step}` : l.interest}</div>}
      </Link>
      {l.phone && (
        <a
          href={whatsappHref(l.phone, l.ai_draft ?? undefined)}
          target={inApp ? undefined : "_blank"}
          rel="noreferrer"
          aria-label={`WhatsApp ${leadTitle(l)}`}
          onClick={() => void fetch(`/api/leads/${l.id}/activity`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: "whatsapp", body: l.ai_draft ?? undefined }) })}
          className="flex size-10 flex-none items-center justify-center rounded-xl border text-primary"
        >
          <MessageCircle className="size-4" />
        </a>
      )}
    </div>
  );
}

function BoardCard({ l, href, due, onMove }: { l: Lead; href: string; due: boolean; onMove: (to: Status) => void }) {
  return (
    <div className="flex flex-col gap-1 rounded-xl border bg-card p-2.5">
      <Link href={href} className="flex flex-col gap-0.5">
        <div className="flex items-center gap-1.5">
          <span className="truncate text-sm font-semibold">{leadTitle(l)}</span>
          <span className={cn("ml-auto shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase", SCORE_CLS[l.score])}>{l.score}</span>
        </div>
        <span className="truncate text-[11px] text-muted-foreground">{[sourceLabel(l.source), l.country].filter(Boolean).join(" · ")}{l.value ? ` · $${Number(l.value).toLocaleString("en-US")}` : ""}</span>
        {(l.ai_next_step || l.interest) && <span className="line-clamp-2 text-xs">{l.ai_next_step ?? l.interest}</span>}
      </Link>
      <div className="flex items-center gap-1.5">
        {due && <span className="rounded-full bg-destructive/15 px-1.5 py-0.5 text-[10px] font-bold text-destructive">Follow up</span>}
        <label className="sr-only" htmlFor={`mv-${l.id}`}>Move to</label>
        <select id={`mv-${l.id}`} value={l.status} onChange={(e) => onMove(e.target.value as Status)} className="ml-auto h-7 rounded-lg border bg-background px-1.5 text-[11px]">
          {STATUSES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
        </select>
      </div>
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
