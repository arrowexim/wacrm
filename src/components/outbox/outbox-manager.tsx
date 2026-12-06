"use client";

// Buyer messages drafted by the agents. Nothing reaches a buyer until
// someone presses Send on it here.

import { useCallback, useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

export type OutboxTab = "waiting" | "done" | "offer" | "settings";

interface Msg {
  id: string;
  kind: "order_status" | "offer" | "review";
  body: string;
  status: string;
  reason: string | null;
  error: string | null;
  created_at: string;
  sent_at: string | null;
  in_window: boolean;
  contact: { name: string | null; phone: string | null } | null;
}
interface Settings {
  service_on: boolean;
  reviews_on: boolean;
  review_url: string | null;
  review_delay_days: number;
}
interface Segment {
  key: string;
  label: string;
  hint: string;
  contact_ids: string[];
}

const KIND = { order_status: "Order status", offer: "Offer", review: "Review request" } as const;
const fieldCls = "h-10 w-full rounded-xl border bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring";
const chip = (on: boolean) =>
  cn("h-8 flex-none rounded-full px-3 text-xs font-semibold", on ? "bg-primary text-primary-foreground" : "bg-card text-muted-foreground border");
const when = (s: string) => new Date(s).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

async function call<T = Record<string, unknown>>(url: string, method = "GET", body?: unknown): Promise<T> {
  const res = await fetch(url, { method, headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
  const b = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(b?.error ?? `Request failed (${res.status})`);
  return b as T;
}
const fail = (e: unknown) => toast.error(e instanceof Error ? e.message : String(e));

export function OutboxManager({ initialTab = "waiting" }: { initialTab?: OutboxTab }) {
  const [tab, setTab] = useState<OutboxTab>(initialTab);
  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs text-muted-foreground">
        The agents only write drafts. A buyer gets a message only when you press Send on it here.
      </p>
      <div className="flex gap-1.5 overflow-x-auto">
        <button onClick={() => setTab("waiting")} className={chip(tab === "waiting")}>Waiting</button>
        <button onClick={() => setTab("done")} className={chip(tab === "done")}>Sent & skipped</button>
        <button onClick={() => setTab("offer")} className={chip(tab === "offer")}>New offer</button>
        <button onClick={() => setTab("settings")} className={chip(tab === "settings")}>Agents</button>
      </div>
      {tab === "waiting" || tab === "done" ? <Queue done={tab === "done"} /> : tab === "offer" ? <NewOffer onDone={() => setTab("waiting")} /> : <AgentSettings />}
    </div>
  );
}

function Queue({ done }: { done: boolean }) {
  const [list, setList] = useState<Msg[] | null>(null);
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      setList((await call<{ messages: Msg[] }>(`/api/outbox${done ? "?view=done" : ""}`)).messages);
    } catch (e) {
      fail(e);
    }
  }, [done]);
  useEffect(() => {
    void load();
  }, [load]);
  const act = async (m: Msg, action: "send" | "reject") => {
    setBusy(m.id);
    try {
      await call(`/api/outbox/${m.id}`, "POST", { action, body: edits[m.id] });
      toast.success(action === "send" ? "Sent on WhatsApp" : "Skipped");
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
      await load();
    }
  };
  if (!list) return <Loader2 className="mx-auto size-5 animate-spin text-muted-foreground" />;
  if (!list.length)
    return <p className="rounded-2xl border bg-card p-4 text-sm text-muted-foreground">{done ? "Nothing sent or skipped yet." : "No messages waiting. Turn agents on under Agents, or write an offer."}</p>;
  return (
    <ul className="flex flex-col gap-2">
      {list.map((m) => (
        <li key={m.id} className="rounded-2xl border bg-card p-3 text-sm">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="truncate font-semibold">{m.contact?.name || m.contact?.phone || "Buyer"}</div>
              <div className="text-xs text-muted-foreground">
                {KIND[m.kind]} · {when(m.created_at)}
                {m.reason ? ` · ${m.reason}` : ""}
              </div>
            </div>
            {done && (
              <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold", m.status === "sent" ? "bg-primary/15 text-primary" : m.status === "failed" ? "bg-destructive/15 text-destructive" : "bg-muted text-muted-foreground")}>
                {m.status === "sent" ? "Sent" : m.status === "failed" ? "Not sent" : "Skipped"}
              </span>
            )}
          </div>
          {done ? (
            <>
              <p className="mt-1 whitespace-pre-wrap">{m.body}</p>
              {m.error && <p className="mt-1 text-xs text-destructive">{m.error}</p>}
            </>
          ) : (
            <>
              <label className="sr-only" htmlFor={`ob-${m.id}`}>Message</label>
              <textarea
                id={`ob-${m.id}`}
                rows={3}
                value={edits[m.id] ?? m.body}
                onChange={(e) => setEdits({ ...edits, [m.id]: e.target.value })}
                className="mt-2 w-full rounded-xl border bg-background p-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
              />
              {!m.in_window && (
                <p className="text-xs text-muted-foreground">
                  The buyer last wrote more than 24 hours ago, so WhatsApp will refuse a free message. Use Broadcasts with an approved template, or skip it.
                </p>
              )}
              <div className="mt-2 flex gap-1.5">
                <button disabled={busy === m.id} onClick={() => act(m, "reject")} className="h-9 flex-1 rounded-xl border text-xs font-semibold">Skip</button>
                <button disabled={busy === m.id || !m.in_window} onClick={() => act(m, "send")} className="h-9 flex-1 rounded-xl bg-primary text-xs font-semibold text-primary-foreground disabled:opacity-50">
                  {busy === m.id ? <Loader2 className="mx-auto size-4 animate-spin" /> : "Send on WhatsApp"}
                </button>
              </div>
            </>
          )}
        </li>
      ))}
    </ul>
  );
}

function NewOffer({ onDone }: { onDone: () => void }) {
  const [segments, setSegments] = useState<Segment[] | null>(null);
  const [seg, setSeg] = useState("");
  const [text, setText] = useState("Hi {name}, this week we have 10% off raw Indian wavy and curly bundles for our regular buyers. Reply here if you'd like a quote.");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    call<{ segments?: Segment[] }>("/api/buyers").then((b) => setSegments(b.segments ?? []), fail);
  }, []);
  const chosen = segments?.find((s) => s.key === seg);
  const draft = async () => {
    if (!chosen) return;
    setBusy(true);
    try {
      const r = await call<{ drafted: number; skipped_no_chat: number }>("/api/outbox/offers", "POST", { contact_ids: chosen.contact_ids.slice(0, 500), text, label: chosen.label });
      toast.success(`${r.drafted} drafts are waiting for you to approve${r.skipped_no_chat ? `; ${r.skipped_no_chat} buyers have no WhatsApp chat` : ""}.`);
      onDone();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };
  if (!segments) return <Loader2 className="mx-auto size-5 animate-spin text-muted-foreground" />;
  return (
    <div className="flex flex-col gap-2 rounded-2xl border bg-card p-3 text-sm">
      <label className="text-xs">
        Who gets it
        <select value={seg} onChange={(e) => setSeg(e.target.value)} className={fieldCls}>
          <option value="">Choose a buyer group…</option>
          {segments.filter((s) => s.contact_ids.length).map((s) => (
            <option key={s.key} value={s.key}>{s.label} ({s.contact_ids.length})</option>
          ))}
        </select>
      </label>
      {chosen && <p className="text-xs text-muted-foreground">{chosen.hint}</p>}
      <label className="text-xs">
        Offer ({"{name}"} becomes the buyer&apos;s first name)
        <textarea rows={4} value={text} onChange={(e) => setText(e.target.value)} className="w-full rounded-xl border bg-background p-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring" />
      </label>
      <button disabled={busy || !chosen || text.trim().length < 5} onClick={draft} className="h-10 rounded-xl bg-primary font-semibold text-primary-foreground disabled:opacity-50">
        {busy ? <Loader2 className="mx-auto size-4 animate-spin" /> : "Draft for approval"}
      </button>
      <p className="text-xs text-muted-foreground">Drafts go to Waiting. You send or skip each one there.</p>
    </div>
  );
}

function Toggle({ on, busy, onClick }: { on: boolean; busy: boolean; onClick: () => void }) {
  return (
    <button disabled={busy} onClick={onClick} className={cn("h-8 rounded-full px-3 text-xs font-semibold", on ? "bg-primary text-primary-foreground" : "border")}>
      {on ? "On" : "Off"}
    </button>
  );
}

function AgentSettings() {
  const [s, setS] = useState<Settings | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    call<{ settings: Settings }>("/api/outbox/settings").then((b) => setS(b.settings), fail);
  }, []);
  const save = async (patch: Partial<Settings>) => {
    if (!s) return;
    setBusy(true);
    try {
      await call("/api/outbox/settings", "PATCH", patch);
      setS({ ...s, ...patch });
      toast.success("Saved");
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };
  if (!s) return <Loader2 className="mx-auto size-5 animate-spin text-muted-foreground" />;
  return (
    <div className="flex flex-col gap-2">
      <div className="rounded-2xl border bg-card p-3 text-sm">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="font-semibold">Service agent</div>
            <div className="text-xs text-muted-foreground">When a buyer asks where their order is, drafts a reply with its status and tracking link.</div>
          </div>
          <Toggle busy={busy} on={s.service_on} onClick={() => save({ service_on: !s.service_on })} />
        </div>
      </div>
      <div className="flex flex-col gap-2 rounded-2xl border bg-card p-3 text-sm">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="font-semibold">Review requests</div>
            <div className="text-xs text-muted-foreground">Some days after delivery, drafts a thank-you asking for a review at your link.</div>
          </div>
          <Toggle busy={busy} on={s.reviews_on} onClick={() => save({ reviews_on: !s.reviews_on })} />
        </div>
        <input aria-label="Review link" value={s.review_url ?? ""} onChange={(e) => setS({ ...s, review_url: e.target.value })} placeholder="Review link, e.g. your Google review link (https://…)" className={fieldCls} />
        <label className="text-xs">
          Days after delivery
          <input type="number" min={1} max={60} value={s.review_delay_days} onChange={(e) => setS({ ...s, review_delay_days: Number(e.target.value) })} className={fieldCls} />
        </label>
        <button disabled={busy} onClick={() => save({ review_url: s.review_url ?? "", review_delay_days: s.review_delay_days })} className="h-9 rounded-xl border text-xs font-semibold">Save review settings</button>
      </div>
      <div className="rounded-2xl border bg-card p-3 text-sm">
        <div className="font-semibold">Marketing agent</div>
        <div className="text-xs text-muted-foreground">Write an offer under New offer and pick a buyer group. It drafts one message per buyer for you to approve.</div>
      </div>
      <p className="text-xs text-muted-foreground">Agents check every 30 minutes. Even when on, they only draft.</p>
    </div>
  );
}
