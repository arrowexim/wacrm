"use client";

// Export finance for any business: expenses, supplier payments, money
// received (with e-BRC / FIRC), a monthly GST & LUT summary and cash
// flow. Desktop /finance and the phone app's More → Export finance.

import { useAuth } from "@/hooks/use-auth";
import { formatCurrency } from "@/lib/currency";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Download, Loader2, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { useMenuPrefs } from "@/hooks/use-menu-prefs";
import {
  EXPENSE_CATEGORIES,
  byCategory,
  cashFlowByMonth,
  invoiceReceipts,
  lutStatus,
  supplierOwed,
  type FinanceKind,
} from "@/lib/finance";

export type FinanceTab = "expenses" | "suppliers" | "receipts" | "gst" | "cashflow";

interface Entry {
  id: string;
  kind: FinanceKind;
  entry_date: string;
  category: string | null;
  party: string | null;
  description: string | null;
  amount: number;
  currency: string;
  inr_rate: number;
  amount_inr: number;
  /** Worth in the workspace currency. */
  value: number;
  invoice_id: string | null;
  lot_id: string | null;
  reference: string | null;
  brc_number: string | null;
  brc_status: "pending" | "received" | null;
}
interface Lot {
  id: string;
  code: string;
  supplier: string | null;
  cost: number;
  purchased_on: string;
}
interface Invoice {
  id: string;
  number: string;
  status: string;
  issued_on: string;
  currency: string;
  total: number;
  buyer_name: string | null;
  buyer_company: string | null;
  buyer_country: string | null;
}
interface Data {
  /** What the totals are in: the workspace currency (rupees if today's rate is missing). */
  currency: string;
  workspace_currency: string;
  /** Rupee books and Indian exporters: GST, LUT and e-BRC / FIRC. */
  indian: boolean;
  entries: Entry[];
  lots: Lot[];
  invoices: Invoice[];
  settings: { lut_arn: string | null; lut_valid_until: string | null; tax_id: string | null; iec: string | null } | null;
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
const inr = (n: number) => `₹${Math.round(Number(n)).toLocaleString("en-IN")}`;
/** Whole amounts in the currency of the totals. */
const round = (n: number, c: string) => (c === "INR" ? inr(n) : formatCurrency(Number(n), c));
const money = (n: number, c: string) => {
  try {
    return new Intl.NumberFormat("en", { style: "currency", currency: c }).format(n);
  } catch {
    return `${c} ${Number(n).toFixed(2)}`;
  }
};
const KIND_LABEL: Record<FinanceKind, string> = {
  expense: "Expense",
  supplier_payment: "Supplier payment",
  receipt: "Money received",
  other_income: "Other income",
};

export function FinanceManager({ initialTab = "expenses" }: { initialTab?: FinanceTab }) {
  const [data, setData] = useState<Data | null>(null);
  const { defaultCurrency } = useAuth();
  const [picked, setTab] = useState<FinanceTab>(initialTab);
  const [adding, setAdding] = useState<FinanceKind | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [today] = useState(() => new Date().toISOString().slice(0, 10));

  const load = useCallback(async () => {
    try {
      setData(await api<Data>("/api/finance"));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const thisMonth = today.slice(0, 7);
  const flow = useMemo(() => cashFlowByMonth(data?.entries ?? []), [data]);
  const month = flow.find((f) => f.month === thisMonth) ?? { in: 0, out: 0, net: 0 };

  const currency = data?.currency ?? defaultCurrency;
  const total = (n: number) => round(n, currency);
  // Only Indian books have a GST & LUT page.
  const tab = picked === "gst" && data && !data.indian ? "expenses" : picked;

  const remove = async (id: string) => {
    if (!window.confirm("Remove this entry?")) return;
    try {
      await api(`/api/finance/${id}`, { method: "DELETE" });
      void load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-3 gap-2.5">
        {[
          { label: "In this month", value: total(month.in), cls: "text-primary" },
          { label: "Out this month", value: total(month.out), cls: "text-destructive" },
          { label: "Net", value: total(month.net), cls: month.net < 0 ? "text-destructive" : undefined },
        ].map((k) => (
          <div key={k.label} className="rounded-2xl border bg-card p-3">
            <div className="text-xs text-muted-foreground">{k.label}</div>
            <div className={cn("mt-1 text-lg font-bold", k.cls)}>{k.value}</div>
          </div>
        ))}
      </div>
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {([
          ["expenses", "Expenses"],
          ["suppliers", "Supplier payments"],
          ["receipts", data?.indian === false ? "Money received" : "Export receipts"],
          ["gst", "GST & LUT"],
          ["cashflow", "Cash flow"],
        ] as const).filter(([k]) => k !== "gst" || data?.indian).map(([k, l]) => (
          <button key={k} onClick={() => { setTab(k); setAdding(null); }} className={chip(tab === k)}>
            {l}
          </button>
        ))}
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
      {!data ? (
        <Loader2 className="mx-auto size-5 animate-spin text-muted-foreground" />
      ) : (
        <>
          {tab === "expenses" && (
            <Section
              title="Expenses"
              addLabel="Expense"
              onAdd={() => setAdding(adding === "expense" ? null : "expense")}
              form={adding === "expense" && <EntryForm kind="expense" data={data} onDone={() => { setAdding(null); void load(); }} />}
            >
              <CategoryBars currency={currency} entries={data.entries.filter((e) => e.entry_date.startsWith(thisMonth))} />
              <EntryList currency={currency} entries={data.entries.filter((e) => e.kind === "expense" || e.kind === "other_income")} onRemove={remove} />
            </Section>
          )}
          {tab === "suppliers" && (
            <Section
              title="Supplier payments"
              addLabel="Payment"
              onAdd={() => setAdding(adding === "supplier_payment" ? null : "supplier_payment")}
              form={adding === "supplier_payment" && <EntryForm kind="supplier_payment" data={data} onDone={() => { setAdding(null); void load(); }} />}
            >
              <SupplierOwed data={data} />
              <EntryList currency={currency} entries={data.entries.filter((e) => e.kind === "supplier_payment")} onRemove={remove} />
            </Section>
          )}
          {tab === "receipts" && (
            <Section
              title={data.indian ? "Export receipts" : "Money received"}
              addLabel="Money received"
              onAdd={() => setAdding(adding === "receipt" ? null : "receipt")}
              form={adding === "receipt" && <EntryForm kind="receipt" data={data} onDone={() => { setAdding(null); void load(); }} />}
            >
              <Receipts data={data} onChange={load} onRemove={remove} />
            </Section>
          )}
          {tab === "gst" && <Gst data={data} today={today} />}
          {tab !== "gst" && data.currency !== data.workspace_currency && <p className="text-xs text-destructive">Today&apos;s {data.workspace_currency} rate is not available, so amounts are shown in rupees for now.</p>}
          {tab !== "gst" && currency !== "INR" && data.entries.some((e) => e.currency !== currency) && <p className="text-[11px] text-muted-foreground">Entries in another currency are converted to {currency} at today&apos;s rate.</p>}
          {tab === "cashflow" && <CashFlow flow={flow} currency={currency} />}
        </>
      )}
    </div>
  );
}

function Section({ title, addLabel, onAdd, form, children }: { title: string; addLabel: string; onAdd: () => void; form: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center">
        <h2 className="font-semibold">{title}</h2>
        <button onClick={onAdd} className="ml-auto flex h-9 items-center gap-1.5 rounded-xl bg-primary px-3 text-sm font-semibold text-primary-foreground">
          <Plus className="size-4" aria-hidden="true" /> {addLabel}
        </button>
      </div>
      {form}
      {children}
    </div>
  );
}

function EntryForm({ kind: initialKind, data, onDone }: { kind: FinanceKind; data: Data; onDone: () => void }) {
  const { prefs } = useMenuPrefs();
  const home = data.workspace_currency;
  const [kind, setKind] = useState<FinanceKind>(initialKind);
  const [f, setF] = useState<Record<string, string>>({ currency: home === "INR" && initialKind === "receipt" ? "USD" : home, category: initialKind === "expense" ? "Other" : "" });
  const [busy, setBusy] = useState(false);
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF((x) => ({ ...x, [k]: e.target.value }));
  const foreign = (f.currency || home).toUpperCase() !== home;
  return (
    <div className="flex flex-col gap-2 rounded-2xl border bg-card p-3.5">
      {(initialKind === "expense" || initialKind === "other_income") && (
        <div className="flex gap-1.5">
          {(["expense", "other_income"] as const).map((k) => (
            <button key={k} onClick={() => setKind(k)} className={chip(kind === k)}>
              {KIND_LABEL[k]}
            </button>
          ))}
        </div>
      )}
      <div className="grid grid-cols-2 gap-2">
        <input aria-label="Amount" inputMode="decimal" placeholder="Amount" value={f.amount ?? ""} onChange={set("amount")} className={fieldCls} />
        <input aria-label="Currency" placeholder="Currency (USD, EUR…)" value={f.currency ?? ""} onChange={set("currency")} className={fieldCls} />
        <input aria-label="Date" type="date" value={f.entry_date ?? ""} onChange={set("entry_date")} className={fieldCls} />
        {foreign && home === "INR" && (
          <input
            aria-label="Rupees per unit"
            inputMode="decimal"
            placeholder={(f.currency || "").toUpperCase() === "USD" ? "₹ per $ (blank = today's rate)" : "₹ per 1 unit"}
            value={f.inr_rate ?? ""}
            onChange={set("inr_rate")}
            className={fieldCls}
          />
        )}
        {kind === "expense" && (
          <select aria-label="Category" value={f.category} onChange={set("category")} className={fieldCls}>
            {EXPENSE_CATEGORIES.filter((c) => prefs.hair || c !== "Lace & caps").map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        )}
        <input aria-label="Paid to or from" placeholder={kind === "receipt" || kind === "other_income" ? "From (buyer)" : "Paid to"} value={f.party ?? ""} onChange={set("party")} className={fieldCls} />
        {kind === "supplier_payment" && (
          <select aria-label="Raw lot" value={f.lot_id ?? ""} onChange={set("lot_id")} className={fieldCls}>
            <option value="">Not for a lot</option>
            {data.lots.map((l) => (
              <option key={l.id} value={l.id}>
                {l.code}
                {l.supplier ? ` · ${l.supplier}` : ""}
              </option>
            ))}
          </select>
        )}
        {kind === "receipt" && (
          <select aria-label="Invoice" value={f.invoice_id ?? ""} onChange={set("invoice_id")} className={fieldCls}>
            <option value="">Not for an invoice</option>
            {data.invoices.map((i) => (
              <option key={i.id} value={i.id}>
                {i.number} · {i.buyer_company || i.buyer_name || ""} · {money(Number(i.total), i.currency)}
              </option>
            ))}
          </select>
        )}
        <input aria-label="Reference" placeholder="Bank / UTR reference (optional)" value={f.reference ?? ""} onChange={set("reference")} className={fieldCls} />
        {kind === "receipt" && foreign && data.indian && <input aria-label="e-BRC or FIRC number" placeholder="e-BRC / FIRC no. (add later if not yet)" value={f.brc_number ?? ""} onChange={set("brc_number")} className={fieldCls} />}
      </div>
      <input aria-label="Description" placeholder="Description (optional)" value={f.description ?? ""} onChange={set("description")} className={fieldCls} />
      <button
        disabled={busy || !f.amount}
        onClick={async () => {
          setBusy(true);
          try {
            await api("/api/finance", { method: "POST", body: JSON.stringify({ ...f, kind, category: kind === "expense" ? f.category : f.category || null }) });
            toast.success(`${KIND_LABEL[kind]} saved`);
            onDone();
          } catch (e) {
            toast.error(e instanceof Error ? e.message : String(e));
          } finally {
            setBusy(false);
          }
        }}
        className="flex h-10 items-center justify-center gap-2 rounded-xl bg-primary text-sm font-semibold text-primary-foreground disabled:opacity-50"
      >
        {busy && <Loader2 className="size-4 animate-spin" />} Save
      </button>
    </div>
  );
}

function EntryList({ entries, currency, onRemove }: { entries: Entry[]; currency: string; onRemove: (id: string) => void }) {
  if (!entries.length) return <p className="rounded-2xl border bg-card p-4 text-sm text-muted-foreground">Nothing recorded yet.</p>;
  return (
    <ul className="flex flex-col gap-1.5">
      {entries.slice(0, 200).map((e) => (
        <li key={e.id} className="flex items-center gap-2 rounded-xl border bg-card p-2.5 text-sm">
          <div className="min-w-0 flex-1">
            <div className="truncate font-medium">{[e.category, e.party, e.description].filter(Boolean).join(" · ") || KIND_LABEL[e.kind]}</div>
            <div className="text-xs text-muted-foreground">
              {e.entry_date}
              {e.kind === "other_income" ? " · Other income" : ""}
              {e.currency !== currency ? ` · ${money(Number(e.amount), e.currency)}${currency === "INR" ? ` @ ₹${Number(e.inr_rate)}` : ""}` : ""}
              {e.reference ? ` · ${e.reference}` : ""}
            </div>
          </div>
          <span className={cn("font-semibold", e.kind === "receipt" || e.kind === "other_income" ? "text-primary" : "")}>{round(e.value, currency)}</span>
          <button aria-label="Remove entry" onClick={() => onRemove(e.id)} className="text-muted-foreground">
            <Trash2 className="size-4" aria-hidden="true" />
          </button>
        </li>
      ))}
    </ul>
  );
}

function CategoryBars({ entries, currency }: { entries: Entry[]; currency: string }) {
  const cats = byCategory(entries);
  if (!cats.length) return null;
  const max = cats[0].amount || 1;
  return (
    <div className="rounded-2xl border bg-card p-3">
      <div className="mb-2 text-xs text-muted-foreground">Spent this month by category</div>
      {cats.map((c) => (
        <div key={c.category} className="mb-1.5">
          <div className="flex justify-between text-xs">
            <span>{c.category}</span>
            <span>{round(c.amount, currency)}</span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-muted">
            <div className="h-full bg-destructive" style={{ width: `${(c.amount / max) * 100}%` }} />
          </div>
        </div>
      ))}
    </div>
  );
}

function SupplierOwed({ data }: { data: Data }) {
  const rows = supplierOwed(data.lots, data.entries.filter((e) => e.kind === "supplier_payment")).filter((r) => r.cost > 0);
  if (!rows.length) return null;
  const owed = rows.reduce((s, r) => s + r.owed, 0);
  return (
    <div className="rounded-2xl border bg-card p-3">
      <div className="mb-2 flex justify-between text-xs text-muted-foreground">
        <span>Owed on raw lots</span>
        <span className={cn("font-semibold", owed > 0 && "text-destructive")}>{round(owed, data.currency)}</span>
      </div>
      <table className="w-full text-xs">
        <tbody>
          {rows.slice(0, 30).map((r) => (
            <tr key={r.id} className="border-t">
              <td className="py-1">
                {r.code}
                {r.supplier ? ` · ${r.supplier}` : ""}
              </td>
              <td className="py-1 text-right">{round(r.cost, data.currency)}</td>
              <td className="py-1 text-right text-primary">{round(r.paid, data.currency)} paid</td>
              <td className={cn("py-1 text-right", r.owed > 0 && "text-destructive")}>{r.owed > 0 ? `${round(r.owed, data.currency)} owed` : "Paid"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Receipts({ data, onChange, onRemove }: { data: Data; onChange: () => void; onRemove: (id: string) => void }) {
  const receipts = data.entries.filter((e) => e.kind === "receipt");
  const per = invoiceReceipts(data.invoices, receipts);
  const open = data.invoices.filter((i) => (per.get(i.id)?.due ?? 0) > 0);
  const pendingBrc = receipts.filter((r) => r.brc_status === "pending");
  const addBrc = async (id: string) => {
    const v = window.prompt("e-BRC / FIRC number");
    if (!v) return;
    try {
      await api(`/api/finance/${id}`, { method: "PATCH", body: JSON.stringify({ brc_number: v }) });
      onChange();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };
  return (
    <>
      {open.length > 0 && (
        <div className="rounded-2xl border bg-card p-3">
          <div className="mb-1 text-xs text-muted-foreground">Invoices still to be paid</div>
          {open.slice(0, 30).map((i) => (
            <div key={i.id} className="flex justify-between border-t py-1 text-xs">
              <span>
                {i.number} · {i.buyer_company || i.buyer_name || ""} {i.buyer_country ? `· ${i.buyer_country}` : ""}
              </span>
              <span className="text-destructive">{money(per.get(i.id)?.due ?? 0, i.currency)} due</span>
            </div>
          ))}
        </div>
      )}
      {pendingBrc.length > 0 && (
        <div className="rounded-2xl border bg-card p-3">
          <div className="mb-1 text-xs text-muted-foreground">Foreign payments waiting for e-BRC / FIRC</div>
          {pendingBrc.map((r) => (
            <div key={r.id} className="flex items-center justify-between border-t py-1 text-xs">
              <span>
                {r.entry_date} · {r.party ?? ""} · {money(Number(r.amount), r.currency)}
              </span>
              <button onClick={() => addBrc(r.id)} className="rounded-lg border px-2 py-0.5 font-semibold">
                Add number
              </button>
            </div>
          ))}
        </div>
      )}
      <EntryList currency={data.currency} entries={receipts} onRemove={onRemove} />
    </>
  );
}

function Gst({ data, today }: { data: Data; today: string }) {
  const [month, setMonth] = useState(today.slice(0, 7));
  const s = data.settings;
  const lut = lutStatus(s?.lut_arn ?? null, s?.lut_valid_until ?? null, today);
  const inv = data.invoices.filter((i) => i.issued_on.startsWith(month));
  const totals = new Map<string, number>();
  for (const i of inv) totals.set(i.currency, (totals.get(i.currency) ?? 0) + Number(i.total));
  const ents = data.entries.filter((e) => e.entry_date.startsWith(month));
  const sum = (k: FinanceKind) => ents.filter((e) => e.kind === k).reduce((a, e) => a + Number(e.amount_inr), 0);
  return (
    <div className="flex flex-col gap-2">
      <div
        className={cn(
          "rounded-2xl border p-3 text-sm",
          lut === "ok" ? "bg-card" : "border-destructive/50 bg-destructive/10",
        )}
      >
        <div className="font-semibold">LUT (export without paying IGST)</div>
        <p className="text-xs text-muted-foreground">
          {lut === "missing" && "No LUT ARN saved. Add it in Invoices → Your details so it prints on export invoices."}
          {lut === "expired" && `Your LUT (${s?.lut_arn}) has expired. File a new one on the GST portal for this financial year, then update it in Invoices → Your details.`}
          {lut === "ending" && `Your LUT (${s?.lut_arn}) ends soon (${s?.lut_valid_until ?? "31 March"}). File the next year's LUT on the GST portal before then.`}
          {lut === "ok" && `LUT ${s?.lut_arn} is valid${s?.lut_valid_until ? ` until ${s.lut_valid_until}` : " for this financial year"}.`}
        </p>
        {(s?.tax_id || s?.iec) && <p className="mt-1 text-xs text-muted-foreground">{[s?.tax_id && `GSTIN ${s.tax_id}`, s?.iec && `IEC ${s.iec}`].filter(Boolean).join(" · ")}</p>}
      </div>
      <div className="flex items-center gap-2">
        <input aria-label="Month" type="month" value={month} onChange={(e) => setMonth(e.target.value)} className={cn(fieldCls, "w-44")} />
        <a href={`/api/finance/summary?month=${month}`} className="ml-auto flex h-10 items-center gap-1.5 rounded-xl border px-3 text-sm font-semibold">
          <Download className="size-4" aria-hidden="true" /> CSV for accountant
        </a>
      </div>
      <div className="rounded-2xl border bg-card p-3 text-sm">
        <div className="flex justify-between border-b py-1">
          <span>Export invoices</span>
          <span>{inv.length}</span>
        </div>
        {[...totals.entries()].map(([c, t]) => (
          <div key={c} className="flex justify-between border-b py-1">
            <span>Invoiced in {c}</span>
            <span>{money(t, c)}</span>
          </div>
        ))}
        <div className="flex justify-between border-b py-1">
          <span>Money received</span>
          <span className="text-primary">{inr(sum("receipt") + sum("other_income"))}</span>
        </div>
        <div className="flex justify-between border-b py-1">
          <span>Supplier payments</span>
          <span>{inr(sum("supplier_payment"))}</span>
        </div>
        <div className="flex justify-between py-1">
          <span>Expenses</span>
          <span>{inr(sum("expense"))}</span>
        </div>
      </div>
      <p className="text-[11px] text-muted-foreground">This is a summary of what you recorded here, for your accountant. It is not a GST return.</p>
    </div>
  );
}

function CashFlow({ flow, currency }: { currency: string; flow: { month: string; in: number; out: number; net: number }[] }) {
  if (!flow.length) return <p className="rounded-2xl border bg-card p-4 text-sm text-muted-foreground">Record money in and out to see your cash flow by month.</p>;
  const max = Math.max(...flow.map((f) => Math.max(f.in, f.out)), 1);
  return (
    <div className="flex flex-col gap-2">
      {flow.slice(0, 13).map((f) => (
        <div key={f.month} className="rounded-2xl border bg-card p-3">
          <div className="flex justify-between text-sm">
            <span className="font-semibold">{f.month}</span>
            <span className={cn("font-semibold", f.net < 0 ? "text-destructive" : "text-primary")}>{round(f.net, currency)}</span>
          </div>
          <div className="mt-1.5 flex flex-col gap-1">
            <div className="flex items-center gap-2 text-xs">
              <span className="w-8 text-muted-foreground">In</span>
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                <div className="h-full bg-primary" style={{ width: `${(f.in / max) * 100}%` }} />
              </div>
              <span className="w-24 text-right">{round(f.in, currency)}</span>
            </div>
            <div className="flex items-center gap-2 text-xs">
              <span className="w-8 text-muted-foreground">Out</span>
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                <div className="h-full bg-destructive" style={{ width: `${(f.out / max) * 100}%` }} />
              </div>
              <span className="w-24 text-right">{round(f.out, currency)}</span>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
