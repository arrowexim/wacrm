"use client";

// Manufacturing for any business: production orders with work stages,
// worker output and quality checks. Desktop /production and the phone
// app's More → Production orders.

import { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronDown, Factory, Loader2, Plus } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { DEFAULT_STAGES, orderProgress, rejectRate, type ProductionLog } from "@/lib/production";

type Status = "planned" | "in_progress" | "done" | "cancelled";
interface Order {
  id: string;
  number: string;
  product_name: string;
  variant_id: string | null;
  qty_planned: number;
  qty_done: number;
  qty_rejected: number;
  unit_cost: number;
  status: Status;
  stages: string[];
  stage_index: number;
  due_on: string | null;
  assigned_to: string | null;
  notes: string | null;
  created_at: string;
  finished_at: string | null;
}
interface Log extends ProductionLog {
  id: string;
  order_id: string;
  note: string | null;
}
interface Variant {
  id: string;
  name: string;
}
interface Product {
  id: string;
  name: string;
  archived?: boolean;
  variants: Variant[];
}

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) } });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body?.error ?? `Request failed (${res.status})`);
  return body as T;
}

const fieldCls = "h-10 w-full rounded-xl border bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring";
const chip = (on: boolean) =>
  cn("h-8 flex-none rounded-full px-3 text-xs font-semibold", on ? "bg-primary text-primary-foreground" : "bg-card text-muted-foreground border");
const STATUS_LABEL: Record<Status, string> = { planned: "Planned", in_progress: "In progress", done: "Done", cancelled: "Cancelled" };
const STATUS_CLS: Record<Status, string> = {
  planned: "bg-muted text-muted-foreground",
  in_progress: "bg-primary/15 text-primary",
  done: "bg-primary text-primary-foreground",
  cancelled: "bg-destructive/15 text-destructive",
};
const n = (v: number) => Number(v).toLocaleString("en", { maximumFractionDigits: 2 });

export function ProductionManager({ initialTab = "orders" }: { initialTab?: "orders" | "workers" | "quality" }) {
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [logs, setLogs] = useState<Log[]>([]);
  const [tab, setTab] = useState<"orders" | "workers" | "quality">(initialTab);
  const [filter, setFilter] = useState<"open" | "all">("open");
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await api<{ orders: Order[]; logs: Log[] }>("/api/production");
      setOrders(r.orders);
      setLogs(r.logs);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const open = (orders ?? []).filter((o) => o.status === "planned" || o.status === "in_progress");
  const today = new Date().toISOString().slice(0, 10);
  const late = open.filter((o) => o.due_on && o.due_on < today).length;
  const shown = filter === "open" ? open : orders ?? [];

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-3 gap-2.5">
        {[
          { label: "Open orders", value: open.length },
          { label: "Late", value: late, cls: late ? "text-destructive" : undefined },
          { label: "Pieces finished", value: n((orders ?? []).filter((o) => o.status === "done").reduce((s, o) => s + Number(o.qty_done), 0)), cls: "text-primary" },
        ].map((k) => (
          <div key={k.label} className="rounded-2xl border bg-card p-3">
            <div className="text-xs text-muted-foreground">{k.label}</div>
            <div className={cn("mt-1 text-xl font-bold", k.cls)}>{k.value}</div>
          </div>
        ))}
      </div>

      <div className="flex gap-1.5 overflow-x-auto">
        {([["orders", "Orders"], ["workers", "Worker output"], ["quality", "Quality checks"]] as const).map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)} className={chip(tab === k)}>
            {l}
          </button>
        ))}
      </div>

      {error && <p className="text-sm text-destructive">{error}</p>}
      {orders === null ? (
        <Loader2 className="mx-auto size-5 animate-spin text-muted-foreground" />
      ) : tab === "orders" ? (
        <>
          <div className="flex gap-2">
            {(["open", "all"] as const).map((f) => (
              <button key={f} onClick={() => setFilter(f)} className={chip(filter === f)}>
                {f === "open" ? "Open" : "All"}
              </button>
            ))}
            <button onClick={() => setAdding((a) => !a)} className="ml-auto flex h-10 flex-none items-center gap-1.5 rounded-xl bg-primary px-3.5 text-sm font-semibold text-primary-foreground">
              <Plus className="size-4" aria-hidden="true" /> Order
            </button>
          </div>
          {adding && <NewOrder onDone={() => { setAdding(false); void load(); }} />}
          {shown.length === 0 ? (
            <p className="rounded-2xl border bg-card p-4 text-sm text-muted-foreground">
              {orders.length === 0 ? "No production orders yet. Tap + Order to plan what to make, its stages and who makes it." : "Nothing open right now."}
            </p>
          ) : (
            <ul className="flex flex-col gap-2">
              {shown.map((o) => (
                <OrderCard key={o.id} order={o} logs={logs.filter((l) => l.order_id === o.id)} onChange={load} />
              ))}
            </ul>
          )}
        </>
      ) : tab === "workers" ? (
        <WorkerOutput logs={logs} />
      ) : (
        <Quality logs={logs} orders={orders} />
      )}
    </div>
  );
}

function NewOrder({ onDone }: { onDone: () => void }) {
  const [products, setProducts] = useState<Product[]>([]);
  const [variantId, setVariantId] = useState("");
  const [f, setF] = useState<Record<string, string>>({ stages: DEFAULT_STAGES.join(", ") });
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api<{ products: Product[] }>("/api/products")
      .then((r) => setProducts(r.products.filter((p) => !p.archived)))
      .catch(() => setProducts([]));
  }, []);
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF((x) => ({ ...x, [k]: e.target.value }));
  return (
    <div className="flex flex-col gap-2 rounded-2xl border bg-card p-3.5">
      <label className="text-[11px] text-muted-foreground">
        What to make
        <select value={variantId} onChange={(e) => setVariantId(e.target.value)} className={fieldCls}>
          <option value="">Type a name below (not in stock list)</option>
          {products.map((p) => (
            <optgroup key={p.id} label={p.name}>
              {p.variants.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name === "Default" ? p.name : `${p.name}, ${v.name}`}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </label>
      {!variantId && <input aria-label="Product name" placeholder="Product name" value={f.product_name ?? ""} onChange={set("product_name")} className={fieldCls} />}
      <div className="grid grid-cols-2 gap-2">
        <input aria-label="Quantity to make" inputMode="decimal" placeholder="How many" value={f.qty_planned ?? ""} onChange={set("qty_planned")} className={fieldCls} />
        <input aria-label="Cost per piece" inputMode="decimal" placeholder="Cost per piece (optional)" value={f.unit_cost ?? ""} onChange={set("unit_cost")} className={fieldCls} />
        <input aria-label="Assigned to" placeholder="Assigned to (optional)" value={f.assigned_to ?? ""} onChange={set("assigned_to")} className={fieldCls} />
        <input aria-label="Due date" type="date" value={f.due_on ?? ""} onChange={set("due_on")} className={fieldCls} />
      </div>
      <label className="text-[11px] text-muted-foreground">
        Work stages, in order (comma or one per line)
        <textarea rows={2} value={f.stages} onChange={set("stages")} className={cn(fieldCls, "h-auto py-2")} />
      </label>
      <input aria-label="Notes" placeholder="Notes (optional)" value={f.notes ?? ""} onChange={set("notes")} className={fieldCls} />
      <p className="text-[11px] text-muted-foreground">When you finish an order made from your stock list, the good pieces are added to stock.</p>
      <button
        disabled={busy || !f.qty_planned || (!variantId && !f.product_name?.trim())}
        onClick={async () => {
          setBusy(true);
          try {
            const r = await api<{ number: string }>("/api/production", { method: "POST", body: JSON.stringify({ ...f, variant_id: variantId || null }) });
            toast.success(`${r.number} planned`);
            onDone();
          } catch (e) {
            toast.error(e instanceof Error ? e.message : String(e));
          } finally {
            setBusy(false);
          }
        }}
        className="flex h-10 items-center justify-center gap-2 rounded-xl bg-primary text-sm font-semibold text-primary-foreground disabled:opacity-50"
      >
        {busy && <Loader2 className="size-4 animate-spin" />} Plan order
      </button>
    </div>
  );
}

function OrderCard({ order: o, logs, onChange }: { order: Order; logs: Log[]; onChange: () => void }) {
  const [openCard, setOpenCard] = useState(false);
  const [busy, setBusy] = useState(false);
  const [entry, setEntry] = useState<Record<string, string>>({});
  const prog = useMemo(() => orderProgress(o.stages, logs), [o.stages, logs]);
  const closed = o.status === "done" || o.status === "cancelled";
  const madeNow = closed ? Number(o.qty_done) : prog.done;
  const pct = Math.min(100, Math.round((madeNow / Number(o.qty_planned)) * 100));
  const stage = o.stages[o.stage_index] ?? o.stages[0];

  const patch = async (body: Record<string, unknown>, ok?: string) => {
    setBusy(true);
    try {
      const r = await api<{ stock: string | null }>(`/api/production/${o.id}`, { method: "PATCH", body: JSON.stringify(body) });
      if (ok) toast.success(r.stock ? `${ok} · ${r.stock}` : ok);
      onChange();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  const logWork = async () => {
    setBusy(true);
    try {
      await api(`/api/production/${o.id}/logs`, { method: "POST", body: JSON.stringify({ stage: entry.stage ?? stage, ...entry }) });
      toast.success("Work saved");
      setEntry({});
      onChange();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <li className="rounded-2xl border bg-card">
      <button onClick={() => setOpenCard((x) => !x)} className="flex w-full items-center gap-3 p-3 text-left" aria-expanded={openCard}>
        <Factory className="size-5 flex-none text-primary" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="font-semibold">{o.number}</span>
            <span className={cn("rounded-full px-2 text-[10px] font-bold uppercase", STATUS_CLS[o.status])}>{STATUS_LABEL[o.status]}</span>
            {o.due_on && !closed && o.due_on < new Date().toISOString().slice(0, 10) && <span className="text-[10px] font-bold uppercase text-destructive">Late</span>}
          </div>
          <div className="truncate text-xs text-muted-foreground">
            {o.product_name} · {n(madeNow)} of {n(o.qty_planned)}
            {!closed && stage ? ` · ${stage}` : ""}
            {o.assigned_to ? ` · ${o.assigned_to}` : ""}
          </div>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted">
            <div className="h-full bg-primary" style={{ width: `${pct}%` }} />
          </div>
        </div>
        <ChevronDown className={cn("size-4 flex-none transition-transform", openCard && "rotate-180")} aria-hidden="true" />
      </button>
      {openCard && (
        <div className="flex flex-col gap-2 border-t p-3">
          <div className="flex gap-1.5 overflow-x-auto">
            {o.stages.map((s, i) => (
              <button key={s} disabled={closed || busy} onClick={() => patch({ stage_index: i })} className={chip(i === o.stage_index)}>
                {i + 1}. {s}
              </button>
            ))}
          </div>
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-muted-foreground">
                <th className="py-1">Stage</th>
                <th className="py-1 text-right">Good</th>
                <th className="py-1 text-right">Rejected</th>
              </tr>
            </thead>
            <tbody>
              {prog.byStage.map((s) => (
                <tr key={s.stage} className="border-t">
                  <td className="py-1">{s.stage}</td>
                  <td className="py-1 text-right">{n(s.good)}</td>
                  <td className="py-1 text-right">{n(s.rejected)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {o.notes && <p className="text-xs text-muted-foreground">{o.notes}</p>}

          {!closed && (
            <div className="flex flex-col gap-2 rounded-xl border p-2.5">
              <div className="text-xs font-semibold">Log work</div>
              <div className="grid grid-cols-2 gap-2">
                <select aria-label="Stage" value={entry.stage ?? stage} onChange={(e) => setEntry((x) => ({ ...x, stage: e.target.value }))} className={fieldCls}>
                  {o.stages.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
                <input aria-label="Worker" placeholder="Worker" value={entry.worker ?? ""} onChange={(e) => setEntry((x) => ({ ...x, worker: e.target.value }))} className={fieldCls} />
                <input aria-label="Good pieces" inputMode="decimal" placeholder="Good" value={entry.qty_good ?? ""} onChange={(e) => setEntry((x) => ({ ...x, qty_good: e.target.value }))} className={fieldCls} />
                <input aria-label="Rejected pieces" inputMode="decimal" placeholder="Rejected" value={entry.qty_rejected ?? ""} onChange={(e) => setEntry((x) => ({ ...x, qty_rejected: e.target.value }))} className={fieldCls} />
              </div>
              <div className="flex gap-1.5">
                <span className="self-center text-[11px] text-muted-foreground">Quality check:</span>
                {(["pass", "fail"] as const).map((q) => (
                  <button key={q} onClick={() => setEntry((x) => ({ ...x, qc: x.qc === q ? "" : q }))} className={chip(entry.qc === q)}>
                    {q === "pass" ? "Pass" : "Fail"}
                  </button>
                ))}
              </div>
              <input aria-label="Note" placeholder="Note (optional)" value={entry.note ?? ""} onChange={(e) => setEntry((x) => ({ ...x, note: e.target.value }))} className={fieldCls} />
              <button disabled={busy} onClick={logWork} className="h-9 rounded-xl border text-sm font-semibold disabled:opacity-50">
                Save work
              </button>
            </div>
          )}

          {!closed && (
            <div className="flex flex-wrap gap-2">
              {o.status === "planned" && (
                <button disabled={busy} onClick={() => patch({ status: "in_progress" }, "Started")} className="h-9 rounded-xl border px-3 text-sm font-semibold">
                  Start
                </button>
              )}
              <button disabled={busy} onClick={() => patch({ status: "done" }, `${o.number} finished`)} className="h-9 rounded-xl bg-primary px-3 text-sm font-semibold text-primary-foreground">
                Finish{o.variant_id ? " and add to stock" : ""}
              </button>
              <button disabled={busy} onClick={() => patch({ status: "cancelled" }, "Cancelled")} className="h-9 rounded-xl border px-3 text-sm font-semibold text-destructive">
                Cancel
              </button>
            </div>
          )}
          {logs.length > 0 && (
            <details className="text-xs">
              <summary className="cursor-pointer text-muted-foreground">{logs.length} work entries</summary>
              <ul className="mt-1 flex flex-col gap-1">
                {logs.map((l) => (
                  <li key={l.id} className="text-muted-foreground">
                    {l.created_at.slice(0, 16).replace("T", " ")} · {l.stage} · {l.worker ?? "Not named"} · {n(l.qty_good)} good
                    {Number(l.qty_rejected) ? `, ${n(l.qty_rejected)} rejected` : ""}
                    {l.qc ? ` · QC ${l.qc}` : ""}
                    {l.note ? ` · ${l.note}` : ""}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}
    </li>
  );
}

function WorkerOutput({ logs }: { logs: Log[] }) {
  const [days, setDays] = useState(7);
  const [now] = useState(() => Date.now());
  const rows = useMemo(() => {
    const since = new Date(now - days * 86_400_000).toISOString();
    const recent = logs.filter((l) => l.created_at >= since);
    return orderProgress([], recent).byWorker;
  }, [logs, days, now]);
  return (
    <div className="flex flex-col gap-2">
      <div className="flex gap-1.5">
        {[1, 7, 30].map((d) => (
          <button key={d} onClick={() => setDays(d)} className={chip(days === d)}>
            {d === 1 ? "Today" : `${d} days`}
          </button>
        ))}
      </div>
      {rows.length === 0 ? (
        <p className="rounded-2xl border bg-card p-4 text-sm text-muted-foreground">No work logged in this period. Log work on an order with the worker’s name.</p>
      ) : (
        <table className="w-full rounded-2xl border bg-card text-sm">
          <thead>
            <tr className="text-left text-xs text-muted-foreground">
              <th className="p-2">Worker</th>
              <th className="p-2 text-right">Good</th>
              <th className="p-2 text-right">Rejected</th>
              <th className="p-2 text-right">Reject %</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((w) => (
              <tr key={w.worker} className="border-t">
                <td className="p-2">{w.worker}</td>
                <td className="p-2 text-right">{n(w.good)}</td>
                <td className="p-2 text-right">{n(w.rejected)}</td>
                <td className={cn("p-2 text-right", rejectRate(w.good, w.rejected) > 5 && "text-destructive")}>{rejectRate(w.good, w.rejected)}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

function Quality({ logs, orders }: { logs: Log[]; orders: Order[] }) {
  const checks = logs.filter((l) => l.qc);
  const fails = checks.filter((l) => l.qc === "fail");
  const good = logs.reduce((s, l) => s + Number(l.qty_good), 0);
  const bad = logs.reduce((s, l) => s + Number(l.qty_rejected), 0);
  const name = (id: string) => orders.find((o) => o.id === id)?.number ?? "";
  return (
    <div className="flex flex-col gap-2">
      <div className="grid grid-cols-3 gap-2.5">
        {[
          { label: "Checks (30 days)", value: checks.length },
          { label: "Failed", value: fails.length, cls: fails.length ? "text-destructive" : undefined },
          { label: "Reject rate", value: `${rejectRate(good, bad)}%` },
        ].map((k) => (
          <div key={k.label} className="rounded-2xl border bg-card p-3">
            <div className="text-xs text-muted-foreground">{k.label}</div>
            <div className={cn("mt-1 text-xl font-bold", k.cls)}>{k.value}</div>
          </div>
        ))}
      </div>
      {checks.length === 0 ? (
        <p className="rounded-2xl border bg-card p-4 text-sm text-muted-foreground">No quality checks yet. Mark Pass or Fail when you log work on an order.</p>
      ) : (
        <ul className="flex flex-col gap-1.5">
          {checks.slice(0, 100).map((l) => (
            <li key={l.id} className="flex items-center gap-2 rounded-xl border bg-card p-2.5 text-sm">
              <span className={cn("rounded-full px-2 text-[10px] font-bold uppercase", l.qc === "pass" ? "bg-primary/15 text-primary" : "bg-destructive/15 text-destructive")}>{l.qc}</span>
              <span className="min-w-0 flex-1 truncate">
                {name(l.order_id)} · {l.stage} · {l.worker ?? "Not named"}
                {l.note ? ` · ${l.note}` : ""}
              </span>
              <span className="text-xs text-muted-foreground">{l.created_at.slice(0, 10)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
