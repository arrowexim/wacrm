"use client";

// One lead, everything in one place: who they are, where they are in the
// pipeline, the AI's read and ready reply, follow-ups, timeline, chat
// and tasks. Desktop /leads/[id] and the phone app's /app/leads/[id].

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  ArrowLeft, Bell, BellOff, Bot, CalendarClock, Check, Copy, Loader2, Mail, MessageCircle, Phone, RefreshCw, Sparkles, StickyNote, Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { LeadQuoteCard, type LeadRequest } from "./lead-quote-card";
import { isSelloraApp, whatsappHref } from "@/lib/wa-link";

type Status = "new" | "contacted" | "qualified" | "quoted" | "won" | "lost";
type Score = "hot" | "warm" | "cold";

export interface LeadFull {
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
  ai_reasons: string[] | null;
  ai_next_step: string | null;
  ai_draft: string | null;
  ai_scored_at: string | null;
  next_followup_at: string | null;
  followup_step: number;
  last_contacted_at: string | null;
  last_reply_at: string | null;
  contact_id: string | null;
  source_detail: string | null;
  request: LeadRequest | null;
}
interface Activity { id: string; kind: string; body: string | null; created_at: string }
interface Task { id: string; title: string; notes: string | null; due_at: string | null; done_at: string | null; priority: string; source: string }
interface Msg { from: "buyer" | "us"; text: string; at: string }

export const STATUSES: { id: Status; label: string }[] = [
  { id: "new", label: "New" },
  { id: "contacted", label: "Contacted" },
  { id: "qualified", label: "Qualified" },
  { id: "quoted", label: "Quoted" },
  { id: "won", label: "Won" },
  { id: "lost", label: "Lost" },
];
export const SCORE_CLS: Record<Score, string> = {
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
const card = "flex flex-col gap-2.5 rounded-2xl border bg-card p-4";
const btn = "flex h-9 items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-semibold disabled:opacity-50";
const primaryBtn = "flex h-9 items-center justify-center gap-1.5 rounded-xl bg-primary px-3 text-xs font-semibold text-primary-foreground disabled:opacity-50";
const day = (s: string | null) => (s ? new Date(s).toLocaleDateString("en-IN", { day: "numeric", month: "short" }) : "");
const ago = (s: string) => {
  const d = Math.floor((Date.now() - new Date(s).getTime()) / 86400000);
  return d <= 0 ? "today" : d === 1 ? "yesterday" : `${d} days ago`;
};

const ACT_LABEL: Record<string, string> = {
  created: "Lead created", status: "Stage", note: "Note", call: "Call", whatsapp: "WhatsApp sent", email: "Email sent",
  followup: "Follow-up", ai: "AI", reply: "Buyer replied", task: "Task", other: "Update",
};

export function LeadDetail({ id, backHref, chatHref }: { id: string; backHref: string; chatHref: (conversationId: string) => string }) {
  const [data, setData] = useState<{ lead: LeadFull; activities: Activity[]; tasks: Task[]; messages: Msg[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [now] = useState(() => Date.now());
  const [draft, setDraft] = useState("");
  const [aiBusy, setAiBusy] = useState(false);
  const [note, setNote] = useState("");
  const [edit, setEdit] = useState(false);

  const load = useCallback(async () => {
    try {
      const d = await api<{ lead: LeadFull; activities: Activity[]; tasks: Task[]; messages: Msg[] }>(`/api/leads/${id}`);
      setData(d);
      setDraft((cur) => cur || d.lead.ai_draft || "");
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [id]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  if (error) return <p className="text-sm text-destructive">{error}</p>;
  if (!data) return <Loader2 className="mx-auto mt-10 size-6 animate-spin text-muted-foreground" />;
  const { lead, activities, tasks, messages } = data;
  const title = lead.name || lead.company || lead.phone || lead.email || "Lead";

  const patch = async (body: Record<string, unknown>, msg?: string) => {
    try {
      await api(`/api/leads/${lead.id}`, { method: "PATCH", body: JSON.stringify(body) });
      if (msg) toast.success(msg);
      void load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };
  const log = async (kind: string, body?: string, msg?: string) => {
    try {
      await api(`/api/leads/${lead.id}/activity`, { method: "POST", body: JSON.stringify({ kind, body }) });
      if (msg) toast.success(msg);
      void load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };
  const runAi = async () => {
    setAiBusy(true);
    try {
      const r = await api<{ ai: { reply: string } }>(`/api/leads/${lead.id}/ai`, { method: "POST" });
      setDraft(r.ai.reply);
      toast.success("AI read the lead");
      void load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setAiBusy(false);
    }
  };
  const inApp = isSelloraApp();
  const due = lead.next_followup_at && new Date(lead.next_followup_at).getTime() <= now;
  const closed = lead.status === "won" || lead.status === "lost";

  return (
    <div className="flex flex-col gap-3">
      <Link href={backHref} className="flex items-center gap-1 text-sm text-muted-foreground">
        <ArrowLeft className="size-4" /> Leads
      </Link>

      {/* Header */}
      <div className={card}>
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h1 className="truncate text-xl font-bold">{title}</h1>
            <p className="text-sm text-muted-foreground">
              {[lead.company && lead.company !== title ? lead.company : null, lead.country, lead.source_detail || lead.source].filter(Boolean).join(" · ")}
              {" · "}added {ago(lead.created_at)}
            </p>
          </div>
          <span className={cn("shrink-0 rounded-full px-2.5 py-1 text-xs font-bold uppercase", SCORE_CLS[lead.score])}>{lead.score}</span>
        </div>
        {lead.interest && <p className="whitespace-pre-wrap rounded-xl bg-muted/50 p-3 text-sm">{lead.interest}</p>}
        <div className="flex flex-wrap gap-2">
          {lead.phone && (
            <a href={whatsappHref(lead.phone)} target={inApp ? undefined : "_blank"} rel="noreferrer" onClick={() => void log("whatsapp")} className={btn}>
              <MessageCircle className="size-3.5" /> WhatsApp
            </a>
          )}
          {lead.phone && (
            <a href={`tel:${lead.phone}`} onClick={() => void log("call", undefined)} className={btn}>
              <Phone className="size-3.5" /> Call
            </a>
          )}
          {lead.email && (
            <a href={`mailto:${lead.email}`} onClick={() => void log("email")} className={btn}>
              <Mail className="size-3.5" /> Email
            </a>
          )}
          {lead.conversation_id && (
            <Link href={chatHref(lead.conversation_id)} className={btn}>
              <MessageCircle className="size-3.5" /> Open chat
            </Link>
          )}
          <button onClick={() => setEdit(!edit)} className={btn}>Edit details</button>
        </div>
        {edit && <EditDetails lead={lead} onSave={(b) => { setEdit(false); void patch(b, "Saved"); }} />}
      </div>

      {/* Stage */}
      <div className={card}>
        <div className="text-xs font-semibold text-muted-foreground">Stage</div>
        <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-6">
          {STATUSES.map((s) => (
            <button
              key={s.id}
              onClick={() => s.id !== lead.status && void patch({ status: s.id }, `Moved to ${s.label}`)}
              className={cn(
                "h-9 rounded-xl border text-xs font-semibold",
                lead.status === s.id && (s.id === "lost" ? "border-destructive bg-destructive/15 text-destructive" : "border-primary bg-primary/15 text-primary"),
              )}
            >
              {s.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted-foreground">Score</span>
          {(["hot", "warm", "cold"] as const).map((s) => (
            <button key={s} onClick={() => void patch({ score: s })} className={cn("h-8 rounded-full px-3 text-xs font-semibold", lead.score === s ? SCORE_CLS[s] : "border text-muted-foreground")}>
              {s[0].toUpperCase() + s.slice(1)}
            </button>
          ))}
          <ValueEdit lead={lead} onSave={(v) => void patch({ value: v }, "Saved")} />
        </div>
      </div>

      {/* AI */}
      <div className={card}>
        <div className="flex items-center gap-2">
          <Sparkles className="size-4 text-primary" />
          <span className="font-semibold">AI assistant</span>
          <span className="ml-auto text-[11px] text-muted-foreground">{lead.ai_scored_at ? `read ${ago(lead.ai_scored_at)}` : "not read yet"}</span>
        </div>
        {lead.ai_next_step && (
          <p className="rounded-xl bg-primary/10 p-3 text-sm">
            <b>Next step:</b> {lead.ai_next_step}
          </p>
        )}
        {!!lead.ai_reasons?.length && (
          <ul className="list-disc space-y-0.5 pl-5 text-xs text-muted-foreground">
            {lead.ai_reasons.map((r) => <li key={r}>{r}</li>)}
          </ul>
        )}
        <label htmlFor="ai-draft" className="text-[11px] text-muted-foreground">Reply to send (you can edit it)</label>
        <textarea
          id="ai-draft"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          rows={5}
          placeholder="Tap “Read with AI” to get a score, the next step and a ready reply."
          className={cn(fieldCls, "h-auto py-2")}
        />
        <div className="flex flex-wrap gap-2">
          <button onClick={() => void runAi()} disabled={aiBusy} className={btn}>
            {aiBusy ? <Loader2 className="size-3.5 animate-spin" /> : lead.ai_scored_at ? <RefreshCw className="size-3.5" /> : <Bot className="size-3.5" />}
            {lead.ai_scored_at ? "Read again" : "Read with AI"}
          </button>
          {lead.phone && draft.trim() && (
            <a
              href={whatsappHref(lead.phone, draft)}
              target={inApp ? undefined : "_blank"}
              rel="noreferrer"
              onClick={() => void log("whatsapp", draft)}
              className={primaryBtn}
            >
              <MessageCircle className="size-3.5" /> Send on WhatsApp
            </a>
          )}
          {lead.email && draft.trim() && (
            <a
              href={`mailto:${encodeURIComponent(lead.email)}?subject=${encodeURIComponent(`Re: ${lead.interest?.split(" — ")[0] ?? "your enquiry"}`)}&body=${encodeURIComponent(draft)}`}
              onClick={() => void log("email", draft)}
              className={primaryBtn}
            >
              <Mail className="size-3.5" /> Send by email
            </a>
          )}
          {draft.trim() && (
            <button
              onClick={() => {
                void navigator.clipboard?.writeText(draft).then(() => toast.success("Copied"));
              }}
              className={btn}
            >
              <Copy className="size-3.5" /> Copy
            </button>
          )}
        </div>
      </div>

      <LeadQuoteCard
        leadId={lead.id}
        name={title}
        phone={lead.phone}
        email={lead.email}
        contactId={lead.contact_id}
        defaultCurrency={lead.currency || "USD"}
        request={lead.request}
        onChange={() => void load()}
      />

      {/* Follow-up */}
      <div className={card}>
        <div className="flex items-center gap-2">
          <CalendarClock className="size-4 text-primary" />
          <span className="font-semibold">Follow-up</span>
          {due && !closed && <span className="rounded-full bg-destructive/15 px-2 py-0.5 text-[11px] font-bold text-destructive">Due today</span>}
        </div>
        <p className="text-sm text-muted-foreground">
          {closed
            ? "This lead is closed: no reminders."
            : lead.next_followup_at
              ? `Next reminder ${day(lead.next_followup_at)}. Reminders come 2, 5 and 10 days after each contact until the buyer replies.`
              : lead.last_reply_at
                ? `The buyer replied ${ago(lead.last_reply_at)}: reminders paused. Reply, then log it to restart them.`
                : "No reminder set. Contact the buyer (WhatsApp, call, email) and OrchidBird reminds you in 2, 5 and 10 days."}
          {lead.followup_step ? ` Contacted ${lead.followup_step} time${lead.followup_step > 1 ? "s" : ""}.` : ""}
        </p>
        {!closed && (
          <div className="flex flex-wrap items-center gap-2">
            <button onClick={() => void log("followup", undefined, "Follow-up logged, next reminder planned")} className={primaryBtn}>
              <Check className="size-3.5" /> I followed up
            </button>
            <label className="flex items-center gap-1.5 text-xs">
              <Bell className="size-3.5" />
              <input
                type="date"
                className="h-9 rounded-xl border bg-background px-2 text-xs"
                value={lead.next_followup_at ? lead.next_followup_at.slice(0, 10) : ""}
                onChange={(e) => e.target.value && void patch({ next_followup_at: `${e.target.value}T04:00:00.000Z` }, "Reminder set")}
              />
            </label>
            {lead.next_followup_at && (
              <button onClick={() => void patch({ next_followup_at: null }, "Reminders stopped")} className={btn}>
                <BellOff className="size-3.5" /> Stop reminders
              </button>
            )}
          </div>
        )}
      </div>

      {/* Note */}
      <div className={card}>
        <div className="flex gap-2">
          <label htmlFor="lead-note" className="sr-only">Add a note</label>
          <input id="lead-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Add a note (what they said on the call, prices offered…)" className={fieldCls} />
          <button
            disabled={!note.trim()}
            onClick={() => {
              void log("note", note, "Note added");
              setNote("");
            }}
            className={primaryBtn}
          >
            <StickyNote className="size-3.5" /> Add
          </button>
        </div>
      </div>

      {/* Open tasks */}
      {tasks.some((t) => !t.done_at) && (
        <div className={card}>
          <div className="font-semibold">Tasks</div>
          {tasks.filter((t) => !t.done_at).map((t) => (
            <div key={t.id} className="flex items-start gap-2 text-sm">
              <button
                aria-label="Mark done"
                onClick={async () => {
                  try {
                    await api(`/api/tasks/${t.id}`, { method: "PATCH", body: JSON.stringify({ done: true }) });
                    void load();
                  } catch (e) {
                    toast.error(e instanceof Error ? e.message : String(e));
                  }
                }}
                className="mt-0.5 size-5 shrink-0 rounded-md border"
              />
              <div className="min-w-0">
                <div className={cn(t.priority === "high" && "font-semibold")}>{t.title}</div>
                {t.due_at && <div className="text-xs text-muted-foreground">due {day(t.due_at)}</div>}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* WhatsApp chat */}
      {messages.length > 0 && (
        <div className={card}>
          <div className="font-semibold">WhatsApp chat</div>
          <div className="flex max-h-80 flex-col gap-1.5 overflow-y-auto">
            {messages.slice(-20).map((m, i) => (
              <div key={i} className={cn("max-w-[85%] rounded-xl px-3 py-2 text-sm", m.from === "buyer" ? "self-start bg-muted" : "self-end bg-primary/15")}>
                <div className="whitespace-pre-wrap">{m.text}</div>
                <div className="mt-0.5 text-[10px] text-muted-foreground">{day(m.at)}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Timeline */}
      <div className={card}>
        <div className="font-semibold">Timeline</div>
        {activities.length === 0 && <p className="text-sm text-muted-foreground">Nothing yet. Calls, messages, notes and stage moves appear here.</p>}
        <ol className="flex flex-col gap-2">
          {activities.map((a) => (
            <li key={a.id} className="border-l-2 pl-3 text-sm">
              <div className="text-xs text-muted-foreground">
                <b className="text-foreground">{ACT_LABEL[a.kind] ?? a.kind}</b> · {new Date(a.created_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}
              </div>
              {a.body && <div className="whitespace-pre-wrap">{a.body}</div>}
            </li>
          ))}
        </ol>
      </div>

      <button
        onClick={async () => {
          if (!window.confirm(`Delete the lead “${title}”? This can't be undone.`)) return;
          try {
            await api(`/api/leads/${lead.id}`, { method: "DELETE" });
            toast.success("Lead deleted");
            window.location.href = backHref;
          } catch (e) {
            toast.error(e instanceof Error ? e.message : String(e));
          }
        }}
        className="flex items-center gap-1.5 self-start text-xs text-muted-foreground hover:text-destructive"
      >
        <Trash2 className="size-3.5" /> Delete lead
      </button>
    </div>
  );
}

function ValueEdit({ lead, onSave }: { lead: LeadFull; onSave: (v: string) => void }) {
  const [v, setV] = useState(lead.value == null ? "" : String(lead.value));
  return (
    <div className="ml-auto flex items-center gap-1.5">
      <label htmlFor="lead-value" className="text-xs text-muted-foreground">Deal {lead.currency}</label>
      <input
        id="lead-value"
        type="number"
        inputMode="decimal"
        value={v}
        onChange={(e) => setV(e.target.value)}
        onBlur={() => v !== (lead.value == null ? "" : String(lead.value)) && onSave(v)}
        className="h-8 w-24 rounded-xl border bg-background px-2 text-sm"
      />
    </div>
  );
}

function EditDetails({ lead, onSave }: { lead: LeadFull; onSave: (b: Record<string, string>) => void }) {
  const [f, setF] = useState({
    name: lead.name ?? "", company: lead.company ?? "", phone: lead.phone ?? "", email: lead.email ?? "", country: lead.country ?? "", interest: lead.interest ?? "",
  });
  return (
    <div className="flex flex-col gap-2 border-t pt-3">
      <div className="grid grid-cols-2 gap-2">
        {([["name", "Name"], ["company", "Company"], ["phone", "Phone (with country code)"], ["email", "Email"], ["country", "Country"]] as const).map(([k, label]) => (
          <div key={k}>
            <label htmlFor={`ed-${k}`} className="text-[11px] text-muted-foreground">{label}</label>
            <input id={`ed-${k}`} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} className={fieldCls} />
          </div>
        ))}
      </div>
      <label htmlFor="ed-interest" className="text-[11px] text-muted-foreground">What they want</label>
      <textarea id="ed-interest" value={f.interest} onChange={(e) => setF({ ...f, interest: e.target.value })} rows={3} className={cn(fieldCls, "h-auto py-2")} />
      <button onClick={() => onSave(f)} className={cn(primaryBtn, "self-start")}>Save details</button>
    </div>
  );
}
