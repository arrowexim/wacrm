"use client";
import { PageHeroShell } from "@/components/layout/page-hero";

// ARROW EXIM export desk: raw lots (by length grade) -> production batches
// (yield / wastage) -> finished stock by product + length -> USD quotes
// sent on WhatsApp -> paid orders with INR profit at the live rate.

import { useCallback, useEffect, useMemo, useState } from "react";
import { Loader2, Plus, RefreshCw, Send, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useMenuPrefs } from "@/hooks/use-menu-prefs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { createClient } from "@/lib/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { ShipBox } from "@/components/mobile/ship-form";
import { cn } from "@/lib/utils";

type Grade = "10-18" | "18-28" | "28-30";
const GRADES: { value: Grade; label: string; max: number }[] = [
  { value: "10-18", label: '10" – 18"', max: 18 },
  { value: "18-28", label: '18" – 28"', max: 28 },
  { value: "28-30", label: '28" – 30"', max: 30 },
];
const LENGTHS = [10, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30];

interface Lot {
  id: string;
  code: string;
  purchased_on: string;
  supplier: string | null;
  grade: Grade;
  weight_kg: number;
  cost_inr: number;
  processing_inr_per_piece: number;
  used_kg: number;
  output_kg: number;
  pieces_made: number;
  raw_cost_per_kg: number;
}
interface StockRow {
  product: string;
  length: number;
  qty: number;
  avg_cost_inr: number;
  label: string;
}
interface Fx {
  inr_per_usd: number;
  day?: string;
  source?: string;
}
interface Quotation {
  id: string;
  status: "draft" | "sent" | "paid" | "cancelled";
  source: "manual" | "bot";
  total_usd: number;
  goods_usd: number;
  payment_provider: string | null;
  payment_url: string | null;
  profit_inr: number | null;
  revenue_inr: number | null;
  cost_inr: number | null;
  stock_short: boolean | null;
  carrier: string | null;
  tracking_number: string | null;
  created_at: string;
  paid_at: string | null;
  items: { product: string; length?: number; qty: number }[];
  contact: { id: string; name: string | null; phone: string } | null;
}
interface Line {
  product: string;
  length: number;
  qty: number;
}

const inr = (n: number | null | undefined) =>
  n == null ? "—" : `₹${Math.round(Number(n)).toLocaleString("en-IN")}`;
const usd = (n: number | null | undefined) =>
  n == null ? "—" : `$${Number(n).toFixed(2)}`;

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body?.error ?? `Request failed (${res.status})`);
  return body as T;
}

/** ARROW EXIM's own desk: other workspaces see a short note instead. */
export default function ExportPage() {
  const { prefs, loaded } = useMenuPrefs();
  if (!loaded) return <Loader2 className="mx-auto mt-10 size-5 animate-spin text-muted-foreground" />;
  if (!prefs.hair) return <p className="mx-auto mt-10 max-w-md text-center text-sm text-muted-foreground">Export & quotes is not part of this workspace. Make quotes from Leads, and invoices from Invoices.</p>;
  return <ExportDesk />;
}

function ExportDesk() {
  const [products, setProducts] = useState<{ code: string; label: string }[]>([]);
  const [stock, setStock] = useState<StockRow[]>([]);
  const [fx, setFx] = useState<Fx | null>(null);
  const [lots, setLots] = useState<Lot[]>([]);
  const [quotes, setQuotes] = useState<Quotation[]>([]);
  const [loading, setLoading] = useState(true);

  const loadAll = useCallback(async () => {
    try {
      const [s, l, q] = await Promise.all([
        api<{ stock: StockRow[]; fx: Fx; products: { code: string; label: string }[] }>("/api/export/stock"),
        api<{ lots: Lot[] }>("/api/export/lots"),
        api<{ quotations: Quotation[] }>("/api/export/quotations"),
      ]);
      setStock(s.stock);
      setFx(s.fx);
      setProducts(s.products);
      setLots(l.lots);
      setQuotes(q.quotations);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadAll();
  }, [loadAll]);

  const paid = quotes.filter((q) => q.status === "paid");
  const profitTotal = paid.reduce((s, q) => s + Number(q.profit_inr ?? 0), 0);
  const stockPieces = stock.reduce((s, r) => s + r.qty, 0);
  const stockValue = stock.reduce((s, r) => s + Math.max(r.qty, 0) * Number(r.avg_cost_inr), 0);

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 md:p-6">
      <PageHeroShell className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Export & Stock</h1>
          <p className="text-sm text-muted-foreground">
            Raw lots → production → stock → USD quotes → profit
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => {
            setLoading(true);
            void loadAll();
          }}
          disabled={loading}
        >
          {loading ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
          Refresh
        </Button>
      </PageHeroShell>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Today's rate" value={fx ? `₹${Number(fx.inr_per_usd).toFixed(2)} / $` : "—"} />
        <Stat label="Pieces in stock" value={stockPieces.toLocaleString("en-IN")} />
        <Stat label="Stock value (cost)" value={inr(stockValue)} />
        <Stat label={`Profit, ${paid.length} paid orders`} value={inr(profitTotal)} />
      </div>

      <Tabs defaultValue="quotes">
        <TabsList>
          <TabsTrigger value="quotes">Quotes & orders</TabsTrigger>
          <TabsTrigger value="stock">Stock</TabsTrigger>
          <TabsTrigger value="lots">Raw lots</TabsTrigger>
        </TabsList>
        <TabsContent value="quotes" className="space-y-6 pt-4">
          <NewQuote products={products} stock={stock} onDone={loadAll} />
          <QuoteList quotes={quotes} onDone={loadAll} />
        </TabsContent>
        <TabsContent value="stock" className="space-y-6 pt-4">
          <StockGrid stock={stock} products={products} />
          <StockAdjust products={products} onDone={loadAll} />
        </TabsContent>
        <TabsContent value="lots" className="space-y-6 pt-4">
          <NewLot onDone={loadAll} />
          <LotList lots={lots} products={products} onDone={loadAll} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border bg-card p-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="mt-1 text-lg font-semibold">{value}</div>
    </div>
  );
}

function Section({ title, children, right }: { title: string; children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <section className="rounded-lg border bg-card p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="font-semibold">{title}</h2>
        {right}
      </div>
      {children}
    </section>
  );
}

const selectCls =
  "h-9 w-full rounded-md border border-input bg-background px-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring";

// ---------------- Lines editor (shared by quotes and batches) ----------------

function LinesEditor({
  lines,
  setLines,
  products,
  maxLength,
  allowKit,
}: {
  lines: Line[];
  setLines: (l: Line[]) => void;
  products: { code: string; label: string }[];
  maxLength?: number;
  allowKit?: boolean;
}) {
  const lengths = LENGTHS.filter((l) => !maxLength || l <= maxLength);
  const update = (i: number, patch: Partial<Line>) =>
    setLines(lines.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  return (
    <div className="space-y-2">
      {lines.map((l, i) => (
        <div key={i} className="grid grid-cols-[1fr_90px_80px_36px] gap-2">
          <select className={selectCls} value={l.product} onChange={(e) => update(i, { product: e.target.value })}>
            {allowKit && <option value="sample_kit">Reseller Sample Kit ($199, 3 × 16&quot;)</option>}
            {products.map((p) => (
              <option key={p.code} value={p.code}>
                {p.label}
              </option>
            ))}
          </select>
          <select
            className={selectCls}
            value={l.length}
            disabled={l.product === "sample_kit"}
            onChange={(e) => update(i, { length: Number(e.target.value) })}
          >
            {lengths.map((len) => (
              <option key={len} value={len}>
                {len}&quot;
              </option>
            ))}
          </select>
          <Input
            type="number"
            min={1}
            value={l.qty}
            onChange={(e) => update(i, { qty: Math.max(0, Math.floor(Number(e.target.value))) })}
          />
          <Button
            variant="ghost"
            size="icon"
            aria-label="Remove line"
            onClick={() => setLines(lines.filter((_, j) => j !== i))}
          >
            <Trash2 className="size-4" />
          </Button>
        </div>
      ))}
      <Button
        variant="outline"
        size="sm"
        onClick={() =>
          setLines([...lines, { product: products[0]?.code ?? "straight_1b", length: lengths[Math.min(4, lengths.length - 1)], qty: 1 }])
        }
      >
        <Plus className="size-4" /> Add line
      </Button>
    </div>
  );
}

// ---------------- Quotes ----------------

function NewQuote({
  products,
  stock,
  onDone,
}: {
  products: { code: string; label: string }[];
  stock: StockRow[];
  onDone: () => void;
}) {
  const { accountId } = useAuth();
  const [search, setSearch] = useState("");
  const [matches, setMatches] = useState<{ id: string; name: string | null; phone: string }[]>([]);
  const [contact, setContact] = useState<{ id: string; name: string | null; phone: string } | null>(null);
  const [lines, setLines] = useState<Line[]>([{ product: "straight_1b", length: 18, qty: 1 }]);
  const [shipping, setShipping] = useState<"standard" | "express">("express");
  const [send, setSend] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!accountId || search.trim().length < 2 || contact) return;
    const q = search.trim().replace(/[%,()]/g, "");
    const t = setTimeout(async () => {
      const { data } = await createClient()
        .from("contacts")
        .select("id, name, phone")
        .eq("account_id", accountId)
        .or(`name.ilike.%${q}%,phone.ilike.%${q.replace(/\D/g, "") || q}%`)
        .limit(8);
      setMatches(data ?? []);
    }, 250);
    return () => clearTimeout(t);
  }, [search, accountId, contact]);

  const shortages = useMemo(() => {
    const out: string[] = [];
    for (const l of lines) {
      if (l.product === "sample_kit") continue;
      const have = stock.find((s) => s.product === l.product && s.length === l.length)?.qty ?? 0;
      if (have < l.qty) out.push(`${l.length}" ${products.find((p) => p.code === l.product)?.label ?? l.product}: ${have} in stock`);
    }
    return out;
  }, [lines, stock, products]);

  const submit = async () => {
    setBusy(true);
    try {
      const res = await api<{
        quote: { total: number };
        link: { url: string; provider: string } | null;
        sent: boolean;
        send_error: string | null;
      }>("/api/export/quotations", {
        method: "POST",
        body: JSON.stringify({
          contact_id: contact?.id ?? null,
          items: lines.map((l) => (l.product === "sample_kit" ? { product: l.product, qty: l.qty } : l)),
          shipping,
          send,
        }),
      });
      if (res.sent) toast.success(`Quote $${res.quote.total.toFixed(2)} sent on WhatsApp`);
      else if (res.send_error) toast.warning(res.send_error);
      else toast.success(`Quote $${res.quote.total.toFixed(2)} created`);
      if (!res.link) toast.warning("Payment link failed - check PayPal/Wix settings.");
      setLines([{ product: "straight_1b", length: 18, qty: 1 }]);
      onDone();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Section title="New quotation (USD)">
      <div className="space-y-4">
        <div className="space-y-1">
          <Label>Buyer</Label>
          {contact ? (
            <div className="flex items-center gap-2 text-sm">
              <span className="font-medium">{contact.name ?? "Unnamed"}</span>
              <span className="text-muted-foreground">+{contact.phone}</span>
              <Button variant="ghost" size="sm" onClick={() => setContact(null)}>
                Change
              </Button>
            </div>
          ) : (
            <div className="relative">
              <Input placeholder="Search name or phone" value={search} onChange={(e) => setSearch(e.target.value)} />
              {matches.length > 0 && search.trim().length >= 2 && (
                <div className="absolute z-10 mt-1 w-full rounded-md border bg-popover shadow">
                  {matches.map((m) => (
                    <button
                      key={m.id}
                      className="block w-full px-3 py-2 text-left text-sm hover:bg-muted"
                      onClick={() => {
                        setContact(m);
                        setSearch("");
                      }}
                    >
                      {m.name ?? "Unnamed"} <span className="text-muted-foreground">+{m.phone}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
        <LinesEditor lines={lines} setLines={setLines} products={products} allowKit />
        {shortages.length > 0 && (
          <p className="text-xs text-amber-500">Not enough stock: {shortages.join(" · ")}</p>
        )}
        <div className="flex flex-wrap items-center gap-4">
          <select
            className={cn(selectCls, "w-auto")}
            value={shipping}
            onChange={(e) => setShipping(e.target.value as "standard" | "express")}
          >
            <option value="express">Express DHL / FedEx, flat $59 (5–7 days delivery)</option>
          </select>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={send} onChange={(e) => setSend(e.target.checked)} disabled={!contact} />
            Send on WhatsApp with payment link
          </label>
          <Button onClick={() => void submit()} disabled={busy || lines.length === 0}>
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
            Create quote
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          List prices, volume discount, shipping and the 7% payment fee are added automatically.
        </p>
      </div>
    </Section>
  );
}

const STATUS_CLS: Record<Quotation["status"], string> = {
  draft: "bg-muted text-muted-foreground",
  sent: "bg-blue-500/15 text-blue-400",
  paid: "bg-emerald-500/15 text-emerald-400",
  cancelled: "bg-muted text-muted-foreground line-through",
};

function QuoteList({ quotes, onDone }: { quotes: Quotation[]; onDone: () => void }) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const act = async (id: string, action: "mark_paid" | "cancel") => {
    if (action === "mark_paid" && !window.confirm("Mark this order paid? Stock will be reduced.")) return;
    setBusyId(id);
    try {
      await api(`/api/export/quotations/${id}`, { method: "POST", body: JSON.stringify({ action }) });
      toast.success(action === "mark_paid" ? "Marked paid - stock reduced" : "Cancelled");
      onDone();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusyId(null);
    }
  };
  return (
    <Section title="Quotes & orders">
      {quotes.length === 0 ? (
        <p className="text-sm text-muted-foreground">No quotations yet.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted-foreground">
              <tr>
                <th className="py-2 pr-3">Date</th>
                <th className="py-2 pr-3">Buyer</th>
                <th className="py-2 pr-3">Pieces</th>
                <th className="py-2 pr-3">Total</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 pr-3">Profit</th>
                <th className="py-2"></th>
              </tr>
            </thead>
            <tbody>
              {quotes.map((q) => (
                <tr key={q.id} className="border-t align-top">
                  <td className="py-2 pr-3 whitespace-nowrap">{new Date(q.created_at).toLocaleDateString("en-IN")}</td>
                  <td className="py-2 pr-3">
                    {q.contact ? `${q.contact.name ?? ""} +${q.contact.phone}` : "—"}
                    {q.source === "bot" && <span className="ml-1 text-xs text-muted-foreground">(bot)</span>}
                  </td>
                  <td className="py-2 pr-3">{q.items.reduce((s, i) => s + Number(i.qty) * (i.product === "sample_kit" ? 3 : 1), 0)}</td>
                  <td className="py-2 pr-3 whitespace-nowrap">
                    {usd(q.total_usd)}
                    {q.payment_url && (
                      <a className="ml-2 text-xs text-primary underline" href={q.payment_url} target="_blank" rel="noreferrer">
                        {q.payment_provider ?? "link"}
                      </a>
                    )}
                  </td>
                  <td className="py-2 pr-3">
                    <span className={cn("rounded px-2 py-0.5 text-xs", STATUS_CLS[q.status])}>{q.status}</span>
                    {q.stock_short && <div className="text-xs text-amber-500">stock short</div>}
                    {q.status === "paid" && (
                      <div className="mt-1 min-w-56">
                        <ShipBox id={q.id} carrier={q.carrier} trackingNumber={q.tracking_number} onDone={onDone} />
                      </div>
                    )}
                  </td>
                  <td className="py-2 pr-3 whitespace-nowrap">
                    {q.status === "paid" ? (
                      <span className={Number(q.profit_inr) < 0 ? "text-red-400" : "text-emerald-400"}>
                        {inr(q.profit_inr)}
                      </span>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="py-2 text-right whitespace-nowrap">
                    {q.status === "sent" && (
                      <>
                        <Button size="sm" variant="outline" disabled={busyId === q.id} onClick={() => void act(q.id, "mark_paid")}>
                          Mark paid
                        </Button>
                        <Button size="sm" variant="ghost" disabled={busyId === q.id} onClick={() => void act(q.id, "cancel")}>
                          Cancel
                        </Button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-3 text-xs text-muted-foreground">
        Paid PayPal/Wix links are detected automatically when this page loads. Profit = goods (after discount) × today&apos;s
        rate − stock cost; shipping and the 7% fee are pass-through.
      </p>
    </Section>
  );
}

// ---------------- Stock ----------------

function StockGrid({ stock, products }: { stock: StockRow[]; products: { code: string; label: string }[] }) {
  const rows = products.filter((p) => stock.some((s) => s.product === p.code && s.qty !== 0));
  return (
    <Section title="Finished stock (pieces)">
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">No stock yet - record a production batch under Raw lots.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-xs text-muted-foreground">
              <tr>
                <th className="py-2 pr-3 text-left">Product</th>
                {LENGTHS.map((l) => (
                  <th key={l} className="px-1 py-2 text-center">
                    {l}&quot;
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => (
                <tr key={p.code} className="border-t">
                  <td className="py-2 pr-3">{p.label}</td>
                  {LENGTHS.map((l) => {
                    const s = stock.find((x) => x.product === p.code && x.length === l);
                    return (
                      <td
                        key={l}
                        className={cn("px-1 py-2 text-center", s && s.qty < 0 && "text-red-400")}
                        title={s ? `Avg cost ${inr(s.avg_cost_inr)} / piece` : undefined}
                      >
                        {s?.qty ? s.qty : <span className="text-muted-foreground">·</span>}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-2 text-xs text-muted-foreground">Hover a number to see its average cost per piece.</p>
    </Section>
  );
}

function StockAdjust({ products, onDone }: { products: { code: string; label: string }[]; onDone: () => void }) {
  const [product, setProduct] = useState("straight_1b");
  const [length, setLength] = useState(18);
  const [change, setChange] = useState(0);
  const [cost, setCost] = useState(0);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true);
    try {
      await api("/api/export/stock", {
        method: "POST",
        body: JSON.stringify({ product, length, qty_change: change, unit_cost_inr: cost, note }),
      });
      toast.success("Stock adjusted");
      setChange(0);
      setNote("");
      onDone();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Section title="Adjust stock (after a physical count)">
      <div className="grid gap-2 md:grid-cols-[1fr_90px_100px_120px_1fr_auto]">
        <select className={selectCls} value={product} onChange={(e) => setProduct(e.target.value)}>
          {products.map((p) => (
            <option key={p.code} value={p.code}>
              {p.label}
            </option>
          ))}
        </select>
        <select className={selectCls} value={length} onChange={(e) => setLength(Number(e.target.value))}>
          {LENGTHS.map((l) => (
            <option key={l} value={l}>
              {l}&quot;
            </option>
          ))}
        </select>
        <Input type="number" placeholder="+/- pieces" value={change || ""} onChange={(e) => setChange(Math.trunc(Number(e.target.value)))} />
        <Input type="number" placeholder="₹ cost / piece" value={cost || ""} onChange={(e) => setCost(Number(e.target.value))} />
        <Input placeholder="Note" value={note} onChange={(e) => setNote(e.target.value)} />
        <Button onClick={() => void submit()} disabled={busy || !change}>
          Save
        </Button>
      </div>
      <p className="mt-2 text-xs text-muted-foreground">₹ cost is only used when adding pieces (e.g. opening stock).</p>
    </Section>
  );
}

// ---------------- Raw lots & production ----------------

function NewLot({ onDone }: { onDone: () => void }) {
  const [f, setF] = useState({ code: "", grade: "18-28" as Grade, weight_kg: "", cost_inr: "", processing: "", supplier: "", purchased_on: "" });
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setF({ ...f, [k]: e.target.value });
  const perKg = Number(f.weight_kg) > 0 ? Number(f.cost_inr) / Number(f.weight_kg) : 0;
  const submit = async () => {
    setBusy(true);
    try {
      await api("/api/export/lots", {
        method: "POST",
        body: JSON.stringify({
          code: f.code,
          grade: f.grade,
          weight_kg: Number(f.weight_kg),
          cost_inr: Number(f.cost_inr),
          processing_inr_per_piece: Number(f.processing || 0),
          supplier: f.supplier,
          purchased_on: f.purchased_on || undefined,
        }),
      });
      toast.success("Lot added");
      setF({ code: "", grade: f.grade, weight_kg: "", cost_inr: "", processing: f.processing, supplier: "", purchased_on: "" });
      onDone();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Section title="Add raw hair lot">
      <div className="grid gap-3 md:grid-cols-4">
        <Field label="Lot code">
          <Input value={f.code} onChange={set("code")} placeholder="e.g. TN-DEC-01" />
        </Field>
        <Field label="Length grade">
          <select className={selectCls} value={f.grade} onChange={set("grade")}>
            {GRADES.map((g) => (
              <option key={g.value} value={g.value}>
                {g.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Weight (kg)">
          <Input type="number" value={f.weight_kg} onChange={set("weight_kg")} placeholder="100" />
        </Field>
        <Field label="Total cost (₹)">
          <Input type="number" value={f.cost_inr} onChange={set("cost_inr")} />
        </Field>
        <Field label="Processing ₹ / finished piece">
          <Input type="number" value={f.processing} onChange={set("processing")} placeholder="wefting, washing, packing" />
        </Field>
        <Field label="Supplier / temple">
          <Input value={f.supplier} onChange={set("supplier")} />
        </Field>
        <Field label="Purchase date">
          <Input type="date" value={f.purchased_on} onChange={set("purchased_on")} />
        </Field>
        <div className="flex items-end">
          <Button className="w-full" onClick={() => void submit()} disabled={busy || !f.code || !f.weight_kg || !f.cost_inr}>
            Add lot {perKg > 0 && `(${inr(perKg)}/kg)`}
          </Button>
        </div>
      </div>
    </Section>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <Label className="text-xs">{label}</Label>
      {children}
    </div>
  );
}

function LotList({ lots, products, onDone }: { lots: Lot[]; products: { code: string; label: string }[]; onDone: () => void }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <Section title="Raw lots">
      {lots.length === 0 ? (
        <p className="text-sm text-muted-foreground">No lots yet.</p>
      ) : (
        <div className="space-y-3">
          {lots.map((lot) => {
            const left = Number(lot.weight_kg) - Number(lot.used_kg);
            const yieldPct = Number(lot.used_kg) > 0 ? (Number(lot.output_kg) / Number(lot.used_kg)) * 100 : null;
            return (
              <div key={lot.id} className="rounded-md border p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-sm">
                    <span className="font-semibold">{lot.code}</span>{" "}
                    <span className="text-muted-foreground">
                      · {GRADES.find((g) => g.value === lot.grade)?.label} · {Number(lot.weight_kg)} kg · {inr(lot.raw_cost_per_kg)}/kg
                      {lot.supplier ? ` · ${lot.supplier}` : ""}
                    </span>
                  </div>
                  <Button size="sm" variant={open === lot.id ? "secondary" : "outline"} onClick={() => setOpen(open === lot.id ? null : lot.id)} disabled={left <= 0}>
                    Record batch
                  </Button>
                </div>
                <div className="mt-1 text-xs text-muted-foreground">
                  Used {Number(lot.used_kg).toFixed(2)} kg · left {left.toFixed(2)} kg · made {lot.pieces_made} pieces (
                  {Number(lot.output_kg).toFixed(2)} kg)
                  {yieldPct != null && ` · yield ${yieldPct.toFixed(1)}% · wastage ${(Number(lot.used_kg) - Number(lot.output_kg)).toFixed(2)} kg`}
                </div>
                {open === lot.id && (
                  <BatchForm
                    lot={lot}
                    left={left}
                    products={products}
                    onDone={() => {
                      setOpen(null);
                      onDone();
                    }}
                  />
                )}
              </div>
            );
          })}
        </div>
      )}
    </Section>
  );
}

function BatchForm({
  lot,
  left,
  products,
  onDone,
}: {
  lot: Lot;
  left: number;
  products: { code: string; label: string }[];
  onDone: () => void;
}) {
  const grade = GRADES.find((g) => g.value === lot.grade) ?? GRADES[1];
  const [rawKg, setRawKg] = useState("1");
  const [lines, setLines] = useState<Line[]>([{ product: "straight_1b", length: grade.max, qty: 1 }]);
  const [busy, setBusy] = useState(false);
  const pieces = lines.reduce((s, l) => s + l.qty, 0);
  const outKg = pieces * 0.1;
  const raw = Number(rawKg);
  const submit = async () => {
    setBusy(true);
    try {
      const res = await api<{ batch: { yield_pct: number; wastage_kg: number; pieces: number } }>(
        `/api/export/lots/${lot.id}/produce`,
        { method: "POST", body: JSON.stringify({ raw_kg: raw, items: lines }) },
      );
      toast.success(`${res.batch.pieces} pieces added · yield ${res.batch.yield_pct}% · wastage ${res.batch.wastage_kg} kg`);
      onDone();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="mt-3 space-y-3 border-t pt-3">
      <div className="flex flex-wrap items-end gap-3">
        <Field label={`Raw hair used (kg, ${left.toFixed(2)} left)`}>
          <Input type="number" step="0.1" className="w-40" value={rawKg} onChange={(e) => setRawKg(e.target.value)} />
        </Field>
        <p className="pb-2 text-sm text-muted-foreground">
          Output {pieces} pieces = {outKg.toFixed(2)} kg
          {raw > 0 && ` · yield ${((outKg / raw) * 100).toFixed(1)}% · wastage ${Math.max(raw - outKg, 0).toFixed(2)} kg`}
        </p>
      </div>
      <LinesEditor lines={lines} setLines={setLines} products={products} maxLength={grade.max} />
      <p className="text-xs text-muted-foreground">
        Each piece is 100 g. The raw cost is shared across pieces by list price, so longer bundles carry more of it.
      </p>
      <Button onClick={() => void submit()} disabled={busy || !(raw > 0) || pieces === 0 || outKg > raw + 0.0005}>
        {busy && <Loader2 className="size-4 animate-spin" />} Save batch to stock
      </Button>
    </div>
  );
}
