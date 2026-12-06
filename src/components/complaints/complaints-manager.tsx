"use client";

// Order problems a buyer reported, from report to solved. Saving one
// also adds a follow-up task for tomorrow.

import { useCallback, useEffect, useMemo, useState } from "react";
import { Loader2, Plus } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { COMPLAINT_CATEGORIES, COMPLAINT_LABEL, type ComplaintCategory } from "@/lib/complaints";

interface Complaint {
  id: string;
  buyer_name: string | null;
  order_ref: string | null;
  category: ComplaintCategory;
  issue: string;
  status: "open" | "in_progress" | "resolved";
  resolution: string | null;
  created_at: string;
  resolved_at: string | null;
}

const fieldCls = "h-10 w-full rounded-xl border bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring";
const chip = (on: boolean) =>
  cn("h-8 flex-none rounded-full px-3 text-xs font-semibold", on ? "bg-primary text-primary-foreground" : "bg-card text-muted-foreground border");
const STATUS_LABEL = { open: "Open", in_progress: "Working on it", resolved: "Solved" } as const;

async function send(url: string, method: string, body: unknown) {
  const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const b = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(b?.error ?? `Request failed (${res.status})`);
  return b;
}

export function ComplaintsManager() {
  const [list, setList] = useState<Complaint[] | null>(null);
  const [filter, setFilter] = useState<"active" | "resolved" | "all">("active");
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ buyer_name: "", order_ref: "", category: "quality" as ComplaintCategory, issue: "" });
  const [busy, setBusy] = useState(false);
  const [notes, setNotes] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    const res = await fetch("/api/complaints");
    const b = await res.json().catch(() => ({}));
    if (!res.ok) return toast.error(b?.error ?? "Could not load complaints.");
    setList(b.complaints);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const shown = useMemo(
    () => (list ?? []).filter((c) => filter === "all" || (filter === "resolved" ? c.status === "resolved" : c.status !== "resolved")),
    [list, filter],
  );

  const save = async () => {
    setBusy(true);
    try {
      await send("/api/complaints", "POST", form);
      toast.success("Saved. A follow-up task is on your list for tomorrow.");
      setForm({ buyer_name: "", order_ref: "", category: "quality", issue: "" });
      setAdding(false);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  const update = async (id: string, patch: Record<string, unknown>) => {
    try {
      await send(`/api/complaints/${id}`, "PATCH", patch);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  const open = (list ?? []).filter((c) => c.status !== "resolved").length;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-1.5">
        <button onClick={() => setFilter("active")} className={chip(filter === "active")}>Open ({open})</button>
        <button onClick={() => setFilter("resolved")} className={chip(filter === "resolved")}>Solved</button>
        <button onClick={() => setFilter("all")} className={chip(filter === "all")}>All</button>
        <button onClick={() => setAdding((v) => !v)} className="ml-auto flex h-8 items-center gap-1 rounded-full bg-primary px-3 text-xs font-semibold text-primary-foreground">
          <Plus className="size-3.5" /> Add
        </button>
      </div>

      {adding && (
        <div className="flex flex-col gap-2 rounded-2xl border bg-card p-3">
          <div className="grid grid-cols-2 gap-2">
            <label className="text-xs">
              Buyer
              <input value={form.buyer_name} onChange={(e) => setForm({ ...form, buyer_name: e.target.value })} className={fieldCls} />
            </label>
            <label className="text-xs">
              Order / invoice no.
              <input value={form.order_ref} onChange={(e) => setForm({ ...form, order_ref: e.target.value })} className={fieldCls} />
            </label>
          </div>
          <label className="text-xs">
            Problem type
            <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value as ComplaintCategory })} className={fieldCls}>
              {COMPLAINT_CATEGORIES.map((c) => (
                <option key={c} value={c}>{COMPLAINT_LABEL[c]}</option>
              ))}
            </select>
          </label>
          <label className="text-xs">
            What went wrong
            <textarea rows={3} value={form.issue} onChange={(e) => setForm({ ...form, issue: e.target.value })} className="w-full rounded-xl border bg-background p-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring" />
          </label>
          <button disabled={busy || !form.issue.trim()} onClick={save} className="h-10 rounded-xl bg-primary text-sm font-semibold text-primary-foreground disabled:opacity-50">
            {busy ? <Loader2 className="mx-auto size-4 animate-spin" /> : "Save complaint"}
          </button>
        </div>
      )}

      {list === null ? (
        <Loader2 className="mx-auto size-5 animate-spin text-muted-foreground" />
      ) : shown.length === 0 ? (
        <p className="rounded-2xl border bg-card p-4 text-sm text-muted-foreground">{filter === "active" ? "No open complaints." : "Nothing here yet."}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {shown.map((c) => (
            <li key={c.id} className="rounded-2xl border bg-card p-3 text-sm">
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  <div className="font-semibold">{c.buyer_name || "Buyer"}{c.order_ref ? ` · ${c.order_ref}` : ""}</div>
                  <div className="text-xs text-muted-foreground">
                    {COMPLAINT_LABEL[c.category] ?? c.category} · {new Date(c.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}
                    {c.resolved_at ? ` · solved ${new Date(c.resolved_at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}` : ""}
                  </div>
                </div>
                <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold", c.status === "resolved" ? "bg-muted text-muted-foreground" : "bg-primary/15 text-primary")}>
                  {STATUS_LABEL[c.status]}
                </span>
              </div>
              <p className="mt-1 whitespace-pre-wrap">{c.issue}</p>
              {c.resolution && <p className="mt-1 whitespace-pre-wrap text-xs text-muted-foreground">Fix: {c.resolution}</p>}
              {c.status !== "resolved" && (
                <div className="mt-2 flex flex-col gap-1.5">
                  <input
                    aria-label="How it was fixed"
                    placeholder="How it was fixed (replacement, refund, discount…)"
                    value={notes[c.id] ?? ""}
                    onChange={(e) => setNotes({ ...notes, [c.id]: e.target.value })}
                    className={fieldCls}
                  />
                  <div className="flex gap-1.5">
                    {c.status === "open" && (
                      <button onClick={() => update(c.id, { status: "in_progress" })} className="h-8 flex-1 rounded-full border text-xs font-semibold">Working on it</button>
                    )}
                    <button onClick={() => update(c.id, { status: "resolved", resolution: notes[c.id] ?? c.resolution ?? "" })} className="h-8 flex-1 rounded-full bg-primary text-xs font-semibold text-primary-foreground">
                      Mark solved
                    </button>
                  </div>
                </div>
              )}
              {c.status === "resolved" && (
                <button onClick={() => update(c.id, { status: "open" })} className="mt-2 h-8 rounded-full border px-3 text-xs font-semibold">Reopen</button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
