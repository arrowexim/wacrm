"use client";

// Invoices for any business: list, make one (from a quote, a store order
// or typed in) and the seller details printed on every invoice.
// Desktop /invoices and the phone app's More → Invoices.

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { FileText, Loader2, Plus, Settings2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

type Kind = "proforma" | "commercial";
interface InvoiceRow {
  id: string;
  kind: Kind;
  number: string;
  status: "issued" | "paid" | "void";
  issued_on: string;
  currency: string;
  buyer_name: string | null;
  buyer_company: string | null;
  buyer_country: string | null;
  total: number;
}
interface QuoteRow {
  id: string;
  status: string;
  total_usd: number;
  created_at: string;
  contact: { name: string | null; phone: string | null } | null;
}
interface OrderRow {
  id: string;
  number: string | null;
  buyer_name: string | null;
  currency: string | null;
  total: number | null;
  ordered_at: string | null;
}
type Settings = Record<string, string | null>;

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) } });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body?.error ?? `Request failed (${res.status})`);
  return body as T;
}

const fieldCls = "h-10 w-full rounded-xl border bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring";
const chip = (on: boolean) =>
  cn("h-8 flex-none rounded-full px-3 text-xs font-semibold", on ? "bg-primary text-primary-foreground" : "bg-card text-muted-foreground border");
const fmt = (n: number, c: string) => {
  try {
    return new Intl.NumberFormat("en", { style: "currency", currency: c }).format(n);
  } catch {
    return `${c} ${Number(n).toFixed(2)}`;
  }
};
const KIND_LABEL: Record<Kind, string> = { proforma: "Proforma", commercial: "Invoice" };

export function InvoicesManager({ viewHref = (id: string) => `/invoices/${id}` }: { viewHref?: (id: string) => string }) {
  const [rows, setRows] = useState<InvoiceRow[] | null>(null);
  const [quotes, setQuotes] = useState<QuoteRow[]>([]);
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [panel, setPanel] = useState<"none" | "new" | "settings">("none");
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await api<{ invoices: InvoiceRow[]; quotes: QuoteRow[]; orders: OrderRow[] }>("/api/invoices");
      setRows(r.invoices);
      setQuotes(r.quotes);
      setOrders(r.orders);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const unpaid = (rows ?? []).filter((r) => r.kind === "commercial" && r.status === "issued");
  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-3 gap-2.5">
        {[
          { label: "Invoices", value: String((rows ?? []).filter((r) => r.status !== "void").length) },
          { label: "Unpaid", value: String(unpaid.length), cls: unpaid.length ? "text-destructive" : undefined },
          { label: "Paid", value: String((rows ?? []).filter((r) => r.status === "paid").length), cls: "text-primary" },
        ].map((k) => (
          <div key={k.label} className="rounded-2xl border bg-card p-3">
            <div className="text-xs text-muted-foreground">{k.label}</div>
            <div className={cn("mt-1 text-xl font-bold", k.cls)}>{k.value}</div>
          </div>
        ))}
      </div>

      <div className="flex gap-2">
        <button onClick={() => setPanel(panel === "settings" ? "none" : "settings")} className="flex h-10 flex-none items-center gap-1.5 rounded-xl border px-3 text-sm font-semibold">
          <Settings2 className="size-4" aria-hidden="true" /> Your details
        </button>
        <button onClick={() => setPanel(panel === "new" ? "none" : "new")} className="ml-auto flex h-10 flex-none items-center gap-1.5 rounded-xl bg-primary px-3.5 text-sm font-semibold text-primary-foreground">
          <Plus className="size-4" aria-hidden="true" /> New invoice
        </button>
      </div>

      {panel === "settings" && <InvoiceSettings onDone={() => setPanel("none")} />}
      {panel === "new" && <NewInvoice quotes={quotes} orders={orders} onDone={() => { setPanel("none"); void load(); }} />}

      {error && <p className="text-sm text-destructive">{error}</p>}
      {rows === null ? (
        <Loader2 className="mx-auto size-5 animate-spin text-muted-foreground" />
      ) : rows.length === 0 ? (
        <p className="rounded-2xl border bg-card p-4 text-sm text-muted-foreground">
          No invoices yet. Add your details first, then make one from a paid quote, a store order, or type the lines in.
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {rows.map((r) => (
            <li key={r.id}>
              <Link href={viewHref(r.id)} className="flex items-center gap-3 rounded-2xl border bg-card p-3">
                <FileText className="size-5 flex-none text-primary" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold">{r.number}</span>
                    <span className="text-xs text-muted-foreground">{KIND_LABEL[r.kind]}</span>
                    <span
                      className={cn(
                        "rounded-full px-2 text-[10px] font-bold uppercase",
                        r.status === "paid" ? "bg-primary/15 text-primary" : r.status === "void" ? "bg-muted text-muted-foreground" : "bg-destructive/15 text-destructive",
                      )}
                    >
                      {r.status === "issued" ? (r.kind === "proforma" ? "sent" : "unpaid") : r.status}
                    </span>
                  </div>
                  <div className="truncate text-xs text-muted-foreground">
                    {[r.buyer_company || r.buyer_name, r.buyer_country, r.issued_on].filter(Boolean).join(" · ")}
                  </div>
                </div>
                <div className={cn("text-sm font-semibold", r.status === "void" && "line-through text-muted-foreground")}>{fmt(Number(r.total), r.currency)}</div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

interface DraftLine {
  description: string;
  qty: string;
  unit_price: string;
}

function NewInvoice({ quotes, orders, onDone }: { quotes: QuoteRow[]; orders: OrderRow[]; onDone: () => void }) {
  const [kind, setKind] = useState<Kind>("commercial");
  const [from, setFrom] = useState<"quote" | "order" | "manual">(quotes.length ? "quote" : orders.length ? "order" : "manual");
  const [quoteId, setQuoteId] = useState(quotes[0]?.id ?? "");
  const [orderId, setOrderId] = useState(orders[0]?.id ?? "");
  const [buyer, setBuyer] = useState<Record<string, string>>({});
  const [lines, setLines] = useState<DraftLine[]>([{ description: "", qty: "1", unit_price: "" }]);
  const [extra, setExtra] = useState<Record<string, string>>({ currency: "USD" });
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setBusy(true);
    try {
      const body: Record<string, unknown> = { kind, ...buyer, notes: extra.notes, due_on: extra.due_on };
      if (from === "quote") body.quotation_id = quoteId;
      else if (from === "order") body.channel_order_id = orderId;
      else Object.assign(body, { lines, currency: extra.currency, shipping: extra.shipping, discount: extra.discount, tax: extra.tax });
      const r = await api<{ id: string; number: string }>("/api/invoices", { method: "POST", body: JSON.stringify(body) });
      toast.success(`${r.number} saved`);
      onDone();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-2 rounded-2xl border bg-card p-3.5">
      <div className="flex gap-1.5">
        {(["commercial", "proforma"] as Kind[]).map((k) => (
          <button key={k} onClick={() => setKind(k)} className={chip(kind === k)}>
            {k === "commercial" ? "Commercial invoice" : "Proforma invoice"}
          </button>
        ))}
      </div>
      <div className="flex gap-1.5 overflow-x-auto">
        {([["quote", "From a quote"], ["order", "From a store order"], ["manual", "Type it in"]] as const).map(([k, l]) => (
          <button key={k} onClick={() => setFrom(k)} className={chip(from === k)}>
            {l}
          </button>
        ))}
      </div>

      {from === "quote" &&
        (quotes.length ? (
          <select aria-label="Quote" value={quoteId} onChange={(e) => setQuoteId(e.target.value)} className={fieldCls}>
            {quotes.map((q) => (
              <option key={q.id} value={q.id}>
                {[q.contact?.name || q.contact?.phone || "Buyer", fmt(Number(q.total_usd), "USD"), q.status, q.created_at.slice(0, 10)].join(" · ")}
              </option>
            ))}
          </select>
        ) : (
          <p className="text-xs text-muted-foreground">No quotes yet.</p>
        ))}
      {from === "order" &&
        (orders.length ? (
          <select aria-label="Store order" value={orderId} onChange={(e) => setOrderId(e.target.value)} className={fieldCls}>
            {orders.map((o) => (
              <option key={o.id} value={o.id}>
                {[`#${o.number ?? "?"}`, o.buyer_name, o.total !== null ? fmt(Number(o.total), o.currency ?? "USD") : null, o.ordered_at?.slice(0, 10)].filter(Boolean).join(" · ")}
              </option>
            ))}
          </select>
        ) : (
          <p className="text-xs text-muted-foreground">No store orders yet.</p>
        ))}

      <p className="pt-1 text-[11px] text-muted-foreground">
        Buyer {from === "manual" ? "" : "(leave blank to use the quote or order's details)"}
      </p>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {[
          ["buyer_name", "Name"],
          ["buyer_company", "Company"],
          ["buyer_country", "Country"],
          ["buyer_phone", "Phone"],
          ["buyer_email", "Email"],
        ].map(([k, l]) => (
          <input key={k} aria-label={l} placeholder={l} value={buyer[k] ?? ""} onChange={(e) => setBuyer((b) => ({ ...b, [k]: e.target.value }))} className={fieldCls} autoComplete="off" />
        ))}
      </div>
      <textarea aria-label="Buyer address" placeholder="Address" rows={2} value={buyer.buyer_address ?? ""} onChange={(e) => setBuyer((b) => ({ ...b, buyer_address: e.target.value }))} className={cn(fieldCls, "h-auto py-2")} />

      {from === "manual" && (
        <>
          <p className="pt-1 text-[11px] text-muted-foreground">Lines</p>
          {lines.map((l, i) => (
            <div key={i} className="flex gap-1.5">
              <input aria-label="Description" placeholder="Description" value={l.description} onChange={(e) => setLines((ls) => ls.map((x, j) => (j === i ? { ...x, description: e.target.value } : x)))} className={cn(fieldCls, "flex-1")} />
              <input aria-label="Quantity" inputMode="decimal" placeholder="Qty" value={l.qty} onChange={(e) => setLines((ls) => ls.map((x, j) => (j === i ? { ...x, qty: e.target.value } : x)))} className={cn(fieldCls, "w-16")} />
              <input aria-label="Unit price" inputMode="decimal" placeholder="Price" value={l.unit_price} onChange={(e) => setLines((ls) => ls.map((x, j) => (j === i ? { ...x, unit_price: e.target.value } : x)))} className={cn(fieldCls, "w-24")} />
              <button aria-label="Remove line" onClick={() => setLines((ls) => (ls.length > 1 ? ls.filter((_, j) => j !== i) : ls))} className="flex size-10 flex-none items-center justify-center rounded-xl border">
                <Trash2 className="size-4" aria-hidden="true" />
              </button>
            </div>
          ))}
          <button onClick={() => setLines((ls) => [...ls, { description: "", qty: "1", unit_price: "" }])} className="h-9 rounded-xl border text-sm font-semibold">
            + Add line
          </button>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[
              ["currency", "Currency"],
              ["shipping", "Shipping"],
              ["discount", "Discount"],
              ["tax", "Tax"],
            ].map(([k, l]) => (
              <input key={k} aria-label={l} placeholder={l} value={extra[k] ?? ""} onChange={(e) => setExtra((x) => ({ ...x, [k]: e.target.value }))} className={fieldCls} />
            ))}
          </div>
        </>
      )}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <label className="text-[11px] text-muted-foreground">
          Due date (optional)
          <input type="date" value={extra.due_on ?? ""} onChange={(e) => setExtra((x) => ({ ...x, due_on: e.target.value }))} className={fieldCls} />
        </label>
        <label className="text-[11px] text-muted-foreground">
          Note on the invoice (optional)
          <input value={extra.notes ?? ""} onChange={(e) => setExtra((x) => ({ ...x, notes: e.target.value }))} className={fieldCls} />
        </label>
      </div>
      <button
        disabled={busy || (from === "quote" && !quoteId) || (from === "order" && !orderId)}
        onClick={submit}
        className="flex h-11 items-center justify-center gap-2 rounded-xl bg-primary font-semibold text-primary-foreground disabled:opacity-50"
      >
        {busy && <Loader2 className="size-4 animate-spin" />} Make {kind === "commercial" ? "invoice" : "proforma"}
      </button>
    </div>
  );
}

const SETTING_FIELDS: [string, string, boolean?][] = [
  ["seller_name", "Business name"],
  ["seller_address", "Address", true],
  ["seller_country", "Country"],
  ["seller_phone", "Phone"],
  ["seller_email", "Email"],
  ["tax_id", "Tax ID (GSTIN / VAT)"],
  ["iec", "IEC (importer-exporter code)"],
  ["lut_arn", "LUT ARN (export without tax)"],
  ["lut_valid_until", "LUT valid until (YYYY-MM-DD, usually 31 March)"],
  ["default_hs_code", "Default HS code, e.g. 6703"],
  ["bank_details", "Bank details for payment", true],
  ["default_terms", "Payment terms", true],
  ["footer", "Footer line", true],
  ["invoice_prefix", "Invoice number prefix, e.g. INV-"],
  ["proforma_prefix", "Proforma number prefix, e.g. PI-"],
  ["default_currency", "Currency, e.g. USD"],
];

function InvoiceSettings({ onDone }: { onDone: () => void }) {
  const [s, setS] = useState<Settings | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api<{ settings: Settings | null }>("/api/invoices/settings")
      .then((r) => setS(r.settings ?? {}))
      .catch((e) => toast.error(e instanceof Error ? e.message : String(e)));
  }, []);
  if (!s) return <Loader2 className="mx-auto size-5 animate-spin text-muted-foreground" />;
  return (
    <div className="flex flex-col gap-2 rounded-2xl border bg-card p-3.5">
      <p className="text-xs text-muted-foreground">Printed on every new invoice. Invoices already made keep the details they were made with.</p>
      {SETTING_FIELDS.map(([k, l, long]) =>
        long ? (
          <textarea key={k} aria-label={l} placeholder={l} rows={2} value={s[k] ?? ""} onChange={(e) => setS({ ...s, [k]: e.target.value })} className={cn(fieldCls, "h-auto py-2")} />
        ) : (
          <input key={k} aria-label={l} placeholder={l} value={s[k] ?? ""} onChange={(e) => setS({ ...s, [k]: e.target.value })} className={fieldCls} autoComplete="off" />
        ),
      )}
      <button
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            const body = Object.fromEntries(SETTING_FIELDS.map(([k]) => [k, s[k] ?? ""]));
            await api("/api/invoices/settings", { method: "PUT", body: JSON.stringify(body) });
            toast.success("Details saved");
            onDone();
          } catch (e) {
            toast.error(e instanceof Error ? e.message : String(e));
          } finally {
            setBusy(false);
          }
        }}
        className="flex h-10 items-center justify-center gap-2 rounded-xl bg-primary text-sm font-semibold text-primary-foreground disabled:opacity-50"
      >
        {busy && <Loader2 className="size-4 animate-spin" />} Save details
      </button>
    </div>
  );
}
