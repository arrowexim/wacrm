"use client";

// Tasks / reminders for owner and staff, plus the follow-up agent's
// switch. Desktop /tasks and the phone app's Tasks screen.

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Bot, Check, Loader2, Plus } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

interface Task {
  id: string;
  title: string;
  notes: string | null;
  due_at: string | null;
  done_at: string | null;
  priority: "low" | "normal" | "high";
  source: "manual" | "followup_agent" | "reorder" | "standing_order" | "stock_agent" | "complaint";
  conversation_id: string | null;
  contact: { id: string; name: string | null; phone: string } | null;
  lead: { id: string; name: string | null } | null;
  quotation: { id: string; total_usd: number; conversation_id: string | null } | null;
}

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) } });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body?.error ?? `Request failed (${res.status})`);
  return body as T;
}

const fieldCls = "h-10 w-full rounded-xl border bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring";

function bucket(t: Task, now: Date): "overdue" | "today" | "upcoming" | "someday" {
  if (!t.due_at) return "someday";
  const d = new Date(t.due_at);
  const end = new Date(now);
  end.setHours(23, 59, 59, 999);
  if (d < now && d.toDateString() !== now.toDateString()) return "overdue";
  if (d <= end) return "today";
  return "upcoming";
}
const BUCKETS = [
  { id: "overdue", label: "Overdue", cls: "text-destructive" },
  { id: "today", label: "Today", cls: "" },
  { id: "upcoming", label: "Upcoming", cls: "" },
  { id: "someday", label: "No date", cls: "" },
] as const;

export function TasksManager({ chatHref = (id: string) => `/inbox?c=${id}` }: { chatHref?: (conversationOrContactId: string) => string }) {
  const [tasks, setTasks] = useState<Task[] | null>(null);
  const [showDone, setShowDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  const load = useCallback(async () => {
    try {
      setTasks((await api<{ tasks: Task[] }>(`/api/tasks${showDone ? "?done=1" : ""}`)).tasks);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [showDone]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const grouped = useMemo(() => {
    const now = new Date();
    const g: Record<string, Task[]> = { overdue: [], today: [], upcoming: [], someday: [] };
    for (const t of tasks ?? []) g[bucket(t, now)].push(t);
    return g;
  }, [tasks]);

  const toggle = async (t: Task) => {
    try {
      await api(`/api/tasks/${t.id}`, { method: "PATCH", body: JSON.stringify({ done: !t.done_at }) });
      void load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <FollowupAgentCard />
      <div className="flex gap-2">
        <button
          onClick={() => setShowDone((v) => !v)}
          className={cn("h-10 flex-1 rounded-xl border text-sm font-semibold", showDone ? "bg-primary text-primary-foreground" : "")}
        >
          {showDone ? "Showing done" : "Show done"}
        </button>
        <button onClick={() => setAdding((v) => !v)} className="flex h-10 flex-none items-center gap-1.5 rounded-xl bg-primary px-3.5 text-sm font-semibold text-primary-foreground">
          <Plus className="size-4" aria-hidden="true" /> Task
        </button>
      </div>
      {adding && <AddTask onDone={() => { setAdding(false); void load(); }} />}
      {error && <p className="text-sm text-destructive">{error}</p>}
      {!tasks && !error && <Loader2 className="mx-auto mt-8 size-6 animate-spin text-muted-foreground" />}
      {tasks?.length === 0 && <p className="mt-4 text-center text-sm text-muted-foreground">{showDone ? "Nothing done yet." : "All clear — no open tasks."}</p>}
      {(showDone ? [{ id: "done", label: "Done", cls: "" }] : BUCKETS).map((b) => {
        const list = showDone ? tasks ?? [] : grouped[b.id] ?? [];
        if (!list.length) return null;
        return (
          <section key={b.id} className="flex flex-col gap-2">
            <h2 className={cn("text-xs font-semibold tracking-wide text-muted-foreground", b.cls)}>
              {b.label.toUpperCase()} · {list.length}
            </h2>
            {list.map((t) => {
              const chat = t.conversation_id;
              return (
                <div key={t.id} className="flex items-start gap-3 rounded-2xl border bg-card p-3">
                  <button
                    onClick={() => void toggle(t)}
                    aria-label={t.done_at ? "Mark not done" : "Mark done"}
                    className={cn(
                      "mt-0.5 flex size-6 flex-none items-center justify-center rounded-full border-2",
                      t.done_at ? "border-primary bg-primary text-primary-foreground" : t.priority === "high" ? "border-destructive" : "border-muted-foreground",
                    )}
                  >
                    {t.done_at && <Check className="size-3.5" aria-hidden="true" />}
                  </button>
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className={cn("text-sm font-medium", t.done_at && "text-muted-foreground line-through")}>{t.title}</span>
                    <span className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                      {t.due_at && <span>{new Date(t.due_at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</span>}
                      {t.source === "followup_agent" && (
                        <span className="flex items-center gap-1 text-primary">
                          <Bot className="size-3" aria-hidden="true" /> Follow-up agent
                        </span>
                      )}
                      {(t.source === "reorder" || t.source === "standing_order" || t.source === "stock_agent" || t.source === "complaint") && (
                        <span className="flex items-center gap-1 text-primary">
                          <Bot className="size-3" aria-hidden="true" />{" "}
                          {{ reorder: "Reorder reminder", standing_order: "Standing order", stock_agent: "Stock agent", complaint: "Complaint" }[t.source]}
                        </span>
                      )}
                      {chat ? (
                        <Link href={chatHref(chat)} className="font-semibold text-primary">Open chat</Link>
                      ) : null}
                      {(t.contact || t.lead) && <span>{t.contact?.name ?? t.lead?.name ?? (t.contact ? `+${t.contact.phone}` : "")}</span>}
                    </span>
                    {t.notes && <span className="text-xs">{t.notes}</span>}
                  </div>
                </div>
              );
            })}
          </section>
        );
      })}
    </div>
  );
}

function AddTask({ onDone }: { onDone: () => void }) {
  const [title, setTitle] = useState("");
  const [due, setDue] = useState("");
  const [high, setHigh] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <div className="flex flex-col gap-2 rounded-2xl border bg-card p-3.5">
      <label htmlFor="t-title" className="text-[11px] text-muted-foreground">What needs doing?</label>
      <input id="t-title" value={title} onChange={(e) => setTitle(e.target.value)} className={fieldCls} placeholder="e.g. Call Amara about the sample kit" />
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label htmlFor="t-due" className="text-[11px] text-muted-foreground">Due</label>
          <input id="t-due" type="datetime-local" value={due} onChange={(e) => setDue(e.target.value)} className={fieldCls} />
        </div>
        <label className="flex items-end gap-2 pb-2.5 text-sm">
          <input type="checkbox" checked={high} onChange={(e) => setHigh(e.target.checked)} className="size-4" /> Important
        </label>
      </div>
      <button
        disabled={busy || !title.trim()}
        onClick={async () => {
          setBusy(true);
          try {
            await api("/api/tasks", {
              method: "POST",
              body: JSON.stringify({ title, due_at: due ? new Date(due).toISOString() : null, priority: high ? "high" : "normal" }),
            });
            onDone();
          } catch (e) {
            toast.error(e instanceof Error ? e.message : String(e));
          } finally {
            setBusy(false);
          }
        }}
        className="flex h-10 items-center justify-center gap-2 rounded-xl bg-primary text-sm font-semibold text-primary-foreground disabled:opacity-50"
      >
        {busy && <Loader2 className="size-4 animate-spin" />} Add task
      </button>
    </div>
  );
}

interface Settings {
  followup_enabled: boolean;
  followup_first_hours: number;
  followup_second_hours: number;
  followup_template: string | null;
  followup_template_lang: string;
}

export function FollowupAgentCard() {
  const [s, setS] = useState<Settings | null>(null);
  const [templates, setTemplates] = useState<{ name: string; language: string }[]>([]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<{ settings: Settings; templates: { name: string; language: string }[] }>("/api/sales/settings").then(
      (r) => {
        setS(r.settings);
        setTemplates(r.templates);
      },
      () => {},
    );
  }, []);
  if (!s) return null;

  const save = async (next: Settings) => {
    setBusy(true);
    try {
      await api("/api/sales/settings", { method: "PUT", body: JSON.stringify(next) });
      setS(next);
      toast.success(next.followup_enabled ? "Follow-up agent is on" : "Follow-up agent is off");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-2xl border bg-card p-3.5">
      <div className="flex items-center gap-3">
        <Bot className="size-5 flex-none text-primary" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <div className="text-sm font-semibold">Follow-up agent</div>
          <div className="text-xs text-muted-foreground">
            {s.followup_enabled ? "On: chases unpaid quotes and hot leads for you" : "Off: turn on to chase unpaid quotes automatically"}
          </div>
        </div>
        <button
          role="switch"
          aria-checked={s.followup_enabled}
          aria-label="Follow-up agent"
          disabled={busy}
          onClick={() => void save({ ...s, followup_enabled: !s.followup_enabled })}
          className={cn("relative h-7 w-12 flex-none rounded-full transition", s.followup_enabled ? "bg-primary" : "bg-muted")}
        >
          <span className={cn("absolute top-1 size-5 rounded-full bg-white transition", s.followup_enabled ? "left-6" : "left-1")} />
        </button>
      </div>
      <button onClick={() => setOpen((v) => !v)} className="mt-2 text-xs font-semibold text-primary">
        {open ? "Hide settings" : "How it works / settings"}
      </button>
      {open && (
        <div className="mt-2 flex flex-col gap-2 text-xs text-muted-foreground">
          <p>
            1st reminder (with the payment link) about {s.followup_first_hours} h after a quote, while WhatsApp still allows a normal message.
            2nd reminder after {s.followup_second_hours} h using your approved template. Stops as soon as the buyer replies; never more than two.
            If a message can&apos;t be sent, you get a task instead. Hot leads nobody contacted in 24 h also become tasks.
          </p>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="fu-1" className="text-[11px]">1st reminder after (hours, 1-23)</label>
              <input id="fu-1" type="number" min={1} max={23} value={s.followup_first_hours} onChange={(e) => setS({ ...s, followup_first_hours: Number(e.target.value) })} className={fieldCls} />
            </div>
            <div>
              <label htmlFor="fu-2" className="text-[11px]">2nd reminder after (hours)</label>
              <input id="fu-2" type="number" min={24} max={336} value={s.followup_second_hours} onChange={(e) => setS({ ...s, followup_second_hours: Number(e.target.value) })} className={fieldCls} />
            </div>
          </div>
          <div>
            <label htmlFor="fu-t" className="text-[11px]">Template for the 2nd reminder</label>
            <select
              id="fu-t"
              value={s.followup_template ? `${s.followup_template}|${s.followup_template_lang}` : ""}
              onChange={(e) => {
                const [name, lang] = e.target.value.split("|");
                setS({ ...s, followup_template: name || null, followup_template_lang: lang || "en" });
              }}
              className={fieldCls}
            >
              <option value="">None: give me a task instead</option>
              {templates.map((t) => (
                <option key={`${t.name}|${t.language}`} value={`${t.name}|${t.language}`}>{t.name} ({t.language})</option>
              ))}
            </select>
            {templates.length === 0 && <p className="mt-1">No approved templates yet: create one under Templates and wait for Meta approval.</p>}
          </div>
          <button disabled={busy} onClick={() => void save(s)} className="h-10 rounded-xl bg-primary text-sm font-semibold text-primary-foreground disabled:opacity-50">
            Save settings
          </button>
        </div>
      )}
    </div>
  );
}
