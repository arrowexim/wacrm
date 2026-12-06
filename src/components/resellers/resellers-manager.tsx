"use client";

// Resellers for any business: who resells, their price tier, when they
// usually reorder, and standing orders. Reminders arrive as Tasks; the
// CRM never messages a reseller by itself.

import { useCallback, useEffect, useMemo, useState } from "react";
import { Loader2, Plus, Store } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { RESELLER_KINDS, reorderDueOn, tierPrice } from "@/lib/resellers";

export type ResellerTab = "resellers" | "tiers" | "standing" | "due";

interface Tier {
  id: string;
  name: string;
  discount_pct: number;
  min_order_value: number;
  currency: string;
  notes: string | null;
}
interface Reseller {
  id: string;
  name: string;
  company: string | null;
  kind: string;
  country: string | null;
  phone: string | null;
  email: string | null;
  tier_id: string | null;
  reorder_days: number | null;
  last_order_on: string | null;
  notes: string | null;
}
interface Standing {
  id: string;
  reseller_id: string;
  description: string;
  every_days: number;
  next_due_on: string;
  approx_value: number | null;
  currency: string;
  active: boolean;
  last_done_on: string | null;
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
const KIND_LABEL: Record<string, string> = { salon: "Salon", shop: "Shop", distributor: "Distributor", wholesaler: "Wholesaler", online: "Online seller", other: "Other" };

export function ResellersManager({ initialTab = "resellers" }: { initialTab?: ResellerTab }) {
  const [data, setData] = useState<{ resellers: Reseller[]; tiers: Tier[]; standing: Standing[] } | null>(null);
  const [tab, setTab] = useState<ResellerTab>(initialTab);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [today] = useState(() => new Date().toISOString().slice(0, 10));

  const load = useCallback(async () => {
    try {
      setData(await api("/api/resellers"));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const tierName = useCallback((id: string | null) => data?.tiers.find((t) => t.id === id)?.name ?? null, [data]);
  const due = useMemo(
    () =>
      (data?.resellers ?? [])
        .map((r) => ({ r, on: reorderDueOn(r.last_order_on, r.reorder_days) }))
        .filter((x): x is { r: Reseller; on: string } => !!x.on && x.on <= addWeek(today))
        .sort((a, b) => a.on.localeCompare(b.on)),
    [data, today],
  );
  const standingDue = (data?.standing ?? []).filter((s) => s.active && s.next_due_on <= addWeek(today));

  const patch = async (id: string, body: Record<string, unknown>, ok?: string) => {
    try {
      await api(`/api/resellers/${id}`, { method: "PATCH", body: JSON.stringify(body) });
      if (ok) toast.success(ok);
      void load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-3 gap-2.5">
        {[
          { label: "Resellers", value: data?.resellers.length ?? 0 },
          { label: "Due this week", value: due.length + standingDue.length, cls: due.length + standingDue.length ? "text-destructive" : undefined },
          { label: "Standing orders", value: (data?.standing ?? []).filter((s) => s.active).length },
        ].map((k) => (
          <div key={k.label} className="rounded-2xl border bg-card p-3">
            <div className="text-xs text-muted-foreground">{k.label}</div>
            <div className={cn("mt-1 text-xl font-bold", k.cls)}>{k.value}</div>
          </div>
        ))}
      </div>
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {([["resellers", "Resellers"], ["due", "Reorder reminders"], ["standing", "Standing orders"], ["tiers", "Price tiers"]] as const).map(([k, l]) => (
          <button key={k} onClick={() => { setTab(k); setAdding(false); }} className={chip(tab === k)}>
            {l}
          </button>
        ))}
        {tab !== "due" && (
          <button onClick={() => setAdding((a) => !a)} className="ml-auto flex h-8 flex-none items-center gap-1 rounded-full bg-primary px-3 text-xs font-semibold text-primary-foreground">
            <Plus className="size-3.5" aria-hidden="true" /> Add
          </button>
        )}
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
      {!data ? (
        <Loader2 className="mx-auto size-5 animate-spin text-muted-foreground" />
      ) : tab === "resellers" ? (
        <>
          {adding && <ResellerForm tiers={data.tiers} onDone={() => { setAdding(false); void load(); }} />}
          {data.resellers.length === 0 ? (
            <p className="rounded-2xl border bg-card p-4 text-sm text-muted-foreground">No resellers yet. Add the salons, shops and distributors who buy from you again and again.</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {data.resellers.map((r) => {
                const on = reorderDueOn(r.last_order_on, r.reorder_days);
                return (
                  <li key={r.id} className="flex flex-col gap-2 rounded-2xl border bg-card p-3">
                    <div className="flex items-center gap-3">
                      <Store className="size-5 flex-none text-primary" aria-hidden="true" />
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-semibold">{r.company || r.name}</div>
                        <div className="truncate text-xs text-muted-foreground">
                          {[KIND_LABEL[r.kind] ?? r.kind, r.company ? r.name : null, r.country, tierName(r.tier_id)].filter(Boolean).join(" · ")}
                        </div>
                        <div className={cn("text-xs", on && on <= today ? "text-destructive" : "text-muted-foreground")}>
                          {r.last_order_on ? `Last order ${r.last_order_on}` : "No order recorded"}
                          {on ? ` · reorder ${on <= today ? "due" : "expected"} ${on}` : r.reorder_days ? "" : " · set a reorder gap to get reminders"}
                        </div>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button onClick={() => patch(r.id, { action: "record_order" }, "Order recorded")} className="h-8 rounded-lg border px-2.5 text-xs font-semibold">
                        Ordered today
                      </button>
                      <select aria-label="Price tier" value={r.tier_id ?? ""} onChange={(e) => patch(r.id, { tier_id: e.target.value || null })} className="h-8 rounded-lg border bg-background px-2 text-xs">
                        <option value="">No tier</option>
                        {data.tiers.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name} ({t.discount_pct}% off)
                          </option>
                        ))}
                      </select>
                      <input
                        aria-label="Reorder every (days)"
                        inputMode="numeric"
                        defaultValue={r.reorder_days ?? ""}
                        placeholder="Reorder every … days"
                        onBlur={(e) => {
                          const v = e.target.value.trim();
                          if (String(r.reorder_days ?? "") !== v) void patch(r.id, { reorder_days: v === "" ? null : Number(v) });
                        }}
                        className="h-8 w-40 rounded-lg border bg-background px-2 text-xs"
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      ) : tab === "due" ? (
        <div className="flex flex-col gap-2">
          <p className="text-xs text-muted-foreground">Due now or this week. When one falls due, you also get a task in Tasks. Nothing is sent to the reseller.</p>
          {due.length + standingDue.length === 0 ? (
            <p className="rounded-2xl border bg-card p-4 text-sm text-muted-foreground">Nobody is due to reorder this week.</p>
          ) : (
            <ul className="flex flex-col gap-1.5">
              {due.map(({ r, on }) => (
                <li key={r.id} className="flex items-center gap-2 rounded-xl border bg-card p-2.5 text-sm">
                  <span className="min-w-0 flex-1 truncate">
                    {r.company || r.name}
                    {r.phone ? ` · ${r.phone}` : ""}
                  </span>
                  <span className={cn("text-xs", on <= today ? "text-destructive" : "text-muted-foreground")}>{on <= today ? `due ${on}` : on}</span>
                  <button onClick={() => patch(r.id, { action: "record_order" }, "Order recorded")} className="h-8 rounded-lg border px-2 text-xs font-semibold">
                    Ordered
                  </button>
                </li>
              ))}
              {standingDue.map((s) => {
                const r = data.resellers.find((x) => x.id === s.reseller_id);
                return (
                  <li key={s.id} className="flex items-center gap-2 rounded-xl border bg-card p-2.5 text-sm">
                    <span className="min-w-0 flex-1 truncate">
                      Standing: {r?.company || r?.name} · {s.description}
                    </span>
                    <span className={cn("text-xs", s.next_due_on <= today ? "text-destructive" : "text-muted-foreground")}>{s.next_due_on}</span>
                    <button onClick={() => patch(s.id, { type: "standing", action: "done" }, "Done; next date set")} className="h-8 rounded-lg border px-2 text-xs font-semibold">
                      Done
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      ) : tab === "standing" ? (
        <>
          {adding && <StandingForm resellers={data.resellers} onDone={() => { setAdding(false); void load(); }} />}
          {data.standing.length === 0 ? (
            <p className="rounded-2xl border bg-card p-4 text-sm text-muted-foreground">No standing orders. Add one when a reseller agrees to a repeat order, e.g. 2 kg every 30 days.</p>
          ) : (
            <ul className="flex flex-col gap-1.5">
              {data.standing.map((s) => {
                const r = data.resellers.find((x) => x.id === s.reseller_id);
                return (
                  <li key={s.id} className={cn("flex flex-col gap-1 rounded-xl border bg-card p-2.5 text-sm", !s.active && "opacity-60")}>
                    <div className="font-medium">
                      {r?.company || r?.name}: {s.description}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      Every {s.every_days} days · next {s.next_due_on}
                      {s.approx_value ? ` · about ${s.currency} ${Number(s.approx_value).toFixed(2)}` : ""}
                      {s.last_done_on ? ` · last done ${s.last_done_on}` : ""}
                    </div>
                    <div className="flex gap-2">
                      {s.active && (
                        <button onClick={() => patch(s.id, { type: "standing", action: "done" }, "Done; next date set")} className="h-8 rounded-lg border px-2 text-xs font-semibold">
                          Mark done
                        </button>
                      )}
                      <button onClick={() => patch(s.id, { type: "standing", active: !s.active })} className="h-8 rounded-lg border px-2 text-xs font-semibold">
                        {s.active ? "Pause" : "Resume"}
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      ) : (
        <>
          {adding && <TierForm onDone={() => { setAdding(false); void load(); }} />}
          {data.tiers.length === 0 ? (
            <p className="rounded-2xl border bg-card p-4 text-sm text-muted-foreground">No price tiers. Add levels like Silver 5% off, Gold 10% off, with a minimum order.</p>
          ) : (
            <ul className="flex flex-col gap-1.5">
              {data.tiers.map((t) => (
                <li key={t.id} className="flex items-center gap-2 rounded-xl border bg-card p-2.5 text-sm">
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold">
                      {t.name} · {t.discount_pct}% off
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {Number(t.min_order_value) > 0 ? `Minimum order ${t.currency} ${Number(t.min_order_value).toFixed(0)} · ` : ""}a $100 list price becomes ${tierPrice(100, Number(t.discount_pct)).toFixed(2)}
                      {` · ${data.resellers.filter((r) => r.tier_id === t.id).length} resellers`}
                    </div>
                  </div>
                  <button
                    onClick={() => {
                      if (window.confirm(`Remove the ${t.name} tier? Resellers on it keep their details.`)) void patch(t.id, { type: "tier_delete" }, "Tier removed");
                    }}
                    className="h-8 rounded-lg border px-2 text-xs font-semibold text-destructive"
                  >
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

function addWeek(d: string) {
  const x = new Date(`${d}T00:00:00Z`);
  x.setUTCDate(x.getUTCDate() + 7);
  return x.toISOString().slice(0, 10);
}

function useSave(onDone: () => void) {
  const [busy, setBusy] = useState(false);
  const save = async (body: Record<string, unknown>, ok: string) => {
    setBusy(true);
    try {
      await api("/api/resellers", { method: "POST", body: JSON.stringify(body) });
      toast.success(ok);
      onDone();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  return { busy, save };
}

function ResellerForm({ tiers, onDone }: { tiers: Tier[]; onDone: () => void }) {
  const [f, setF] = useState<Record<string, string>>({ kind: "shop" });
  const { busy, save } = useSave(onDone);
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF((x) => ({ ...x, [k]: e.target.value }));
  return (
    <div className="flex flex-col gap-2 rounded-2xl border bg-card p-3.5">
      <div className="grid grid-cols-2 gap-2">
        <input aria-label="Name" placeholder="Name" value={f.name ?? ""} onChange={set("name")} className={fieldCls} />
        <input aria-label="Business" placeholder="Business (optional)" value={f.company ?? ""} onChange={set("company")} className={fieldCls} />
        <select aria-label="Type" value={f.kind} onChange={set("kind")} className={fieldCls}>
          {RESELLER_KINDS.map((k) => (
            <option key={k} value={k}>
              {KIND_LABEL[k]}
            </option>
          ))}
        </select>
        <input aria-label="Country" placeholder="Country" value={f.country ?? ""} onChange={set("country")} className={fieldCls} />
        <input aria-label="Phone" placeholder="Phone / WhatsApp" value={f.phone ?? ""} onChange={set("phone")} className={fieldCls} />
        <input aria-label="Email" placeholder="Email" value={f.email ?? ""} onChange={set("email")} className={fieldCls} />
        <select aria-label="Price tier" value={f.tier_id ?? ""} onChange={set("tier_id")} className={fieldCls}>
          <option value="">No tier</option>
          {tiers.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name} ({t.discount_pct}% off)
            </option>
          ))}
        </select>
        <input aria-label="Reorder every (days)" inputMode="numeric" placeholder="Reorders every … days" value={f.reorder_days ?? ""} onChange={set("reorder_days")} className={fieldCls} />
        <label className="col-span-2 text-[11px] text-muted-foreground">
          Last order (optional)
          <input type="date" value={f.last_order_on ?? ""} onChange={set("last_order_on")} className={fieldCls} />
        </label>
      </div>
      <button disabled={busy || !f.name?.trim()} onClick={() => save(f, "Reseller added")} className="flex h-10 items-center justify-center gap-2 rounded-xl bg-primary text-sm font-semibold text-primary-foreground disabled:opacity-50">
        {busy && <Loader2 className="size-4 animate-spin" />} Add reseller
      </button>
    </div>
  );
}

function TierForm({ onDone }: { onDone: () => void }) {
  const [f, setF] = useState<Record<string, string>>({ currency: "USD" });
  const { busy, save } = useSave(onDone);
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement>) => setF((x) => ({ ...x, [k]: e.target.value }));
  return (
    <div className="flex flex-col gap-2 rounded-2xl border bg-card p-3.5">
      <div className="grid grid-cols-2 gap-2">
        <input aria-label="Tier name" placeholder="Name, e.g. Gold" value={f.name ?? ""} onChange={set("name")} className={fieldCls} />
        <input aria-label="Discount percent" inputMode="decimal" placeholder="Discount %" value={f.discount_pct ?? ""} onChange={set("discount_pct")} className={fieldCls} />
        <input aria-label="Minimum order" inputMode="decimal" placeholder="Minimum order (optional)" value={f.min_order_value ?? ""} onChange={set("min_order_value")} className={fieldCls} />
        <input aria-label="Currency" placeholder="Currency" value={f.currency ?? ""} onChange={set("currency")} className={fieldCls} />
      </div>
      <button disabled={busy || !f.name?.trim()} onClick={() => save({ ...f, type: "tier" }, "Tier saved")} className="flex h-10 items-center justify-center gap-2 rounded-xl bg-primary text-sm font-semibold text-primary-foreground disabled:opacity-50">
        {busy && <Loader2 className="size-4 animate-spin" />} Save tier
      </button>
    </div>
  );
}

function StandingForm({ resellers, onDone }: { resellers: Reseller[]; onDone: () => void }) {
  const [f, setF] = useState<Record<string, string>>({ currency: "USD", reseller_id: resellers[0]?.id ?? "" });
  const { busy, save } = useSave(onDone);
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF((x) => ({ ...x, [k]: e.target.value }));
  if (!resellers.length) return <p className="rounded-2xl border bg-card p-3 text-sm text-muted-foreground">Add a reseller first.</p>;
  return (
    <div className="flex flex-col gap-2 rounded-2xl border bg-card p-3.5">
      <select aria-label="Reseller" value={f.reseller_id} onChange={set("reseller_id")} className={fieldCls}>
        {resellers.map((r) => (
          <option key={r.id} value={r.id}>
            {r.company || r.name}
          </option>
        ))}
      </select>
      <input aria-label="What they order" placeholder="What they order, e.g. 2 kg wavy 18–22 inch" value={f.description ?? ""} onChange={set("description")} className={fieldCls} />
      <div className="grid grid-cols-2 gap-2">
        <input aria-label="Every (days)" inputMode="numeric" placeholder="Every … days" value={f.every_days ?? ""} onChange={set("every_days")} className={fieldCls} />
        <input aria-label="Next due" type="date" value={f.next_due_on ?? ""} onChange={set("next_due_on")} className={fieldCls} />
        <input aria-label="Approximate value" inputMode="decimal" placeholder="About how much (optional)" value={f.approx_value ?? ""} onChange={set("approx_value")} className={fieldCls} />
        <input aria-label="Currency" placeholder="Currency" value={f.currency ?? ""} onChange={set("currency")} className={fieldCls} />
      </div>
      <button
        disabled={busy || !f.description?.trim() || !f.every_days || !f.next_due_on}
        onClick={() => save({ ...f, type: "standing" }, "Standing order saved")}
        className="flex h-10 items-center justify-center gap-2 rounded-xl bg-primary text-sm font-semibold text-primary-foreground disabled:opacity-50"
      >
        {busy && <Loader2 className="size-4 animate-spin" />} Save standing order
      </button>
    </div>
  );
}
