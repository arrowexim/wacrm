"use client";

// Universal products & stock screen, for any business. Used on the
// desktop /products page and the phone app's Stock tab.

import { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronDown, Combine, Loader2, Plus, Search } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { useAuth } from "@/hooks/use-auth";
import { useMenuPrefs } from "@/hooks/use-menu-prefs";

interface Variant {
  id: string;
  name: string;
  sku: string | null;
  price: number | null;
  qty: number;
  avg_cost: number;
  low_stock_at: number;
}
interface Product {
  id: string;
  name: string;
  sku: string | null;
  category: string | null;
  unit: string;
  option_name: string | null;
  price: number | null;
  price_currency: string;
  cost_currency: string;
  active: boolean;
  variants: Variant[];
}

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) } });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body?.error ?? `Request failed (${res.status})`);
  return body as T;
}

const num = (n: number) => Number(n).toLocaleString("en-IN", { maximumFractionDigits: 3 });
const money = (n: number, cur: string) => {
  try {
    return new Intl.NumberFormat("en-IN", { style: "currency", currency: cur, maximumFractionDigits: 2 }).format(n);
  } catch {
    return `${cur} ${n.toFixed(2)}`;
  }
};
const isLow = (v: Variant) => Number(v.qty) <= 0 || Number(v.qty) <= Number(v.low_stock_at);

const fieldCls = "h-10 w-full rounded-xl border bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring";

export function ProductsManager({ compact = false }: { compact?: boolean }) {
  const [products, setProducts] = useState<Product[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [onlyLow, setOnlyLow] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [dupes, setDupes] = useState<{ groups: { name: string; keep: { category: string | null }; merge: { category: string | null }[] }[]; duplicates: number } | null>(null);
  const [merging, setMerging] = useState<"ask" | "busy" | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await api<{ products: Product[] }>("/api/products");
      setProducts(r.products);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, []);

  const loadDupes = useCallback(async () => {
    const r = await fetch("/api/products/merge").then((x) => x.json()).catch(() => null);
    if (r?.groups) setDupes(r);
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
    void loadDupes();
  }, [load, loadDupes]);
  async function merge() {
    setMerging("busy");
    const r = await fetch("/api/products/merge", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ confirm: true }) });
    const d = await r.json().catch(() => ({}));
    setMerging(null);
    if (!r.ok) { toast.error(d.error || "Could not merge"); return; }
    toast.success(`Merged ${d.merged} duplicates into one product each (${d.options_combined} options combined, ${d.options_moved} moved). Duplicates are archived.`);
    void load();
    void loadDupes();
  }

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (products ?? []).filter(
      (p) =>
        (showArchived || p.active) &&
        (!q || p.name.toLowerCase().includes(q) || (p.sku ?? "").toLowerCase().includes(q) || (p.category ?? "").toLowerCase().includes(q)) &&
        (!onlyLow || p.variants.some(isLow)),
    );
  }, [products, query, onlyLow, showArchived]);

  const lowCount = (products ?? []).filter((p) => p.active).reduce((s, p) => s + p.variants.filter(isLow).length, 0);
  const valueByCur = useMemo(() => {
    const m = new Map<string, number>();
    for (const p of products ?? []) {
      if (!p.active) continue;
      const v = p.variants.reduce((s, x) => s + Math.max(0, Number(x.qty)) * Number(x.avg_cost), 0);
      m.set(p.cost_currency, (m.get(p.cost_currency) ?? 0) + v);
    }
    return [...m.entries()].filter(([, v]) => v > 0);
  }, [products]);

  return (
    <div className="flex flex-col gap-3">
      <div className={cn("grid gap-2.5", compact ? "grid-cols-2" : "grid-cols-2 md:grid-cols-4")}>
        <div className="rounded-2xl border bg-card p-3.5">
          <div className="text-xs text-muted-foreground">Products</div>
          <div className="mt-1 text-xl font-bold">{(products ?? []).filter((p) => p.active).length}</div>
        </div>
        <button
          onClick={() => setOnlyLow((v) => !v)}
          className={cn("rounded-2xl border bg-card p-3.5 text-left", onlyLow && "ring-2 ring-destructive")}
        >
          <div className="text-xs text-muted-foreground">Low or out of stock</div>
          <div className={cn("mt-1 text-xl font-bold", lowCount > 0 && "text-destructive")}>{lowCount}</div>
        </button>
        {!compact &&
          (valueByCur.length ? valueByCur : [["INR", 0] as [string, number]]).slice(0, 2).map(([cur, v]) => (
            <div key={cur} className="rounded-2xl border bg-card p-3.5">
              <div className="text-xs text-muted-foreground">Stock value at cost ({cur})</div>
              <div className="mt-1 text-xl font-bold">{money(v, cur)}</div>
            </div>
          ))}
      </div>

      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <label htmlFor="product-search" className="sr-only">Search products</label>
          <input
            id="product-search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search name, SKU or category"
            className={cn(fieldCls, "pl-9")}
          />
        </div>
        <button
          onClick={() => setAdding((v) => !v)}
          className="flex h-10 flex-none items-center gap-1.5 rounded-xl bg-primary px-3.5 text-sm font-semibold text-primary-foreground"
        >
          <Plus className="size-4" aria-hidden="true" /> Product
        </button>
      </div>

      {!compact && !!dupes?.duplicates && (
        <div className="flex flex-col gap-2 rounded-2xl border border-amber-500/30 bg-amber-500/5 p-3.5 text-sm">
          <div className="flex items-center gap-3">
            <Combine className="size-5 flex-none text-amber-600" aria-hidden="true" />
            <span className="min-w-0 flex-1"><b>{dupes.duplicates} duplicate products</b> share a name with another (often one per marketplace). Merge them into one product each.</span>
            {merging !== "ask" && <button type="button" onClick={() => setMerging("ask")} className="h-9 flex-none rounded-xl bg-foreground px-3 text-xs font-semibold text-background">Review</button>}
          </div>
          {merging && (
            <>
              <ul className="max-h-56 space-y-1 overflow-y-auto rounded-xl bg-card p-2 text-xs">
                {dupes.groups.slice(0, 80).map((g, i) => <li key={i} className="flex gap-2"><span className="min-w-0 flex-1 truncate font-medium">{g.name}</span><span className="text-muted-foreground">{g.merge.length + 1} copies → 1</span></li>)}
              </ul>
              <p className="text-xs text-muted-foreground">Stock, history and marketplace links move to one product. The extra copies are archived (not deleted), so you can still see them under archived products.</p>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setMerging(null)} className="h-9 rounded-xl px-3 text-xs hover:bg-muted">Cancel</button>
                <button type="button" onClick={() => void merge()} disabled={merging === "busy"} className="flex h-9 items-center gap-1.5 rounded-xl bg-primary px-3 text-xs font-semibold text-primary-foreground">{merging === "busy" && <Loader2 className="size-3.5 animate-spin" />}Merge {dupes.duplicates} duplicates</button>
              </div>
            </>
          )}
        </div>
      )}

      {adding && (
        <NewProduct
          onDone={() => {
            setAdding(false);
            void load();
          }}
        />
      )}

      {error && <p className="text-sm text-destructive">{error}</p>}
      {!products && !error && <Loader2 className="mx-auto mt-8 size-6 animate-spin text-muted-foreground" />}
      {products && shown.length === 0 && (
        <p className="mt-4 text-center text-sm text-muted-foreground">
          {products.length === 0 ? "No products yet. Tap + Product to add your first one." : "Nothing matches."}
        </p>
      )}

      {shown.map((p) => (
        <ProductCard key={p.id} p={p} open={open === p.id} onToggle={() => setOpen(open === p.id ? null : p.id)} onChange={load} />
      ))}

      {(products ?? []).some((p) => !p.active) && (
        <button onClick={() => setShowArchived((v) => !v)} className="text-xs text-muted-foreground underline">
          {showArchived ? "Hide archived products" : "Show archived products"}
        </button>
      )}
    </div>
  );
}

function ProductCard({ p, open, onToggle, onChange }: { p: Product; open: boolean; onToggle: () => void; onChange: () => void }) {
  const total = p.variants.reduce((s, v) => s + Number(v.qty), 0);
  const low = p.variants.filter(isLow).length;
  const [picked, setPicked] = useState<Variant | null>(null);
  const [addingOpts, setAddingOpts] = useState(false);

  return (
    <div className={cn("rounded-2xl border bg-card", !p.active && "opacity-60")}>
      <button onClick={onToggle} className="flex w-full items-center gap-3 p-3.5 text-left" aria-expanded={open}>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="truncate text-sm font-semibold">{p.name}</span>
          <span className="truncate text-xs text-muted-foreground">
            {[p.category, p.sku, p.option_name ? `${p.variants.length} ${p.option_name.toLowerCase()} options` : null].filter(Boolean).join(" · ") || p.unit}
          </span>
        </span>
        <span className="flex flex-col items-end">
          <span className="text-sm font-bold">{num(total)} {p.unit === "piece" ? "pcs" : p.unit}</span>
          {low > 0 && <span className="text-[11px] font-semibold text-destructive">{low} low</span>}
        </span>
        <ChevronDown className={cn("size-4 flex-none text-muted-foreground transition", open && "rotate-180")} aria-hidden="true" />
      </button>

      {open && (
        <div className="flex flex-col gap-2 border-t px-3.5 pb-3.5 pt-2">
          {p.variants.map((v) => (
            <div key={v.id}>
              <button
                onClick={() => setPicked(picked?.id === v.id ? null : v)}
                className="flex w-full items-center justify-between gap-2 border-b py-2.5 text-left text-sm last:border-0"
              >
                <span className="min-w-0 truncate">{v.name === "Default" ? "Stock" : v.name}</span>
                <span className="flex-none text-xs text-muted-foreground">
                  {Number(v.avg_cost) > 0 ? `avg ${money(Number(v.avg_cost), p.cost_currency)}` : ""}
                  {(v.price ?? p.price) != null ? ` · ${money(Number(v.price ?? p.price), p.price_currency)}` : ""}
                </span>
                <span className={cn("flex-none font-bold", isLow(v) && "text-destructive")}>{num(v.qty)}</span>
              </button>
              {picked?.id === v.id && (
                <MoveForm
                  variant={v}
                  costCurrency={p.cost_currency}
                  onDone={() => {
                    setPicked(null);
                    onChange();
                  }}
                />
              )}
            </div>
          ))}
          <div className="flex flex-wrap gap-2 pt-1">
            {p.option_name && (
              <button onClick={() => setAddingOpts((v) => !v)} className="h-9 rounded-xl border px-3 text-xs font-semibold">
                + {p.option_name} option
              </button>
            )}
            <button
              onClick={async () => {
                try {
                  await api(`/api/products/${p.id}`, { method: "PATCH", body: JSON.stringify({ active: !p.active }) });
                  onChange();
                } catch (e) {
                  toast.error(e instanceof Error ? e.message : String(e));
                }
              }}
              className="h-9 rounded-xl border px-3 text-xs font-semibold text-muted-foreground"
            >
              {p.active ? "Archive" : "Restore"}
            </button>
          </div>
          {addingOpts && (
            <AddOptions
              productId={p.id}
              optionName={p.option_name ?? "Option"}
              onDone={() => {
                setAddingOpts(false);
                onChange();
              }}
            />
          )}
        </div>
      )}
    </div>
  );
}

const REASONS = [
  { id: "purchase", label: "Bought", sign: 1 },
  { id: "produce", label: "Made", sign: 1 },
  { id: "return", label: "Returned", sign: 1 },
  { id: "sale", label: "Sold", sign: -1 },
  { id: "adjust", label: "Damaged / lost", sign: -1 },
  { id: "count", label: "Stock count", sign: 0 },
] as const;

export function MoveForm({ variant, costCurrency, onDone }: { variant: Variant; costCurrency: string; onDone: () => void }) {
  const [reason, setReason] = useState<(typeof REASONS)[number]["id"]>("purchase");
  const [qty, setQty] = useState("");
  const [cost, setCost] = useState("");
  const [busy, setBusy] = useState(false);
  const r = REASONS.find((x) => x.id === reason)!;
  const n = Number(qty);
  // A stock count sets the total; everything else adds or removes.
  const change = r.sign === 0 ? n - Number(variant.qty) : r.sign * n;
  const adds = change > 0;

  const save = async () => {
    setBusy(true);
    try {
      await api("/api/inventory/move", {
        method: "POST",
        body: JSON.stringify({
          variant_id: variant.id,
          qty_change: change,
          reason: r.sign === 0 ? "count" : reason,
          unit_cost: adds ? Number(cost || variant.avg_cost || 0) : 0,
        }),
      });
      toast.success(`${change > 0 ? "+" : ""}${num(change)} saved`);
      onDone();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="my-2 flex flex-col gap-2 rounded-xl bg-muted/40 p-3">
      <div className="flex flex-wrap gap-1.5">
        {REASONS.map((x) => (
          <button
            key={x.id}
            onClick={() => setReason(x.id)}
            className={cn(
              "h-8 rounded-full px-3 text-xs font-semibold",
              reason === x.id ? "bg-primary text-primary-foreground" : "bg-background text-muted-foreground",
            )}
          >
            {x.label}
          </button>
        ))}
      </div>
      <div className="flex gap-2">
        <div className="flex-1">
          <label htmlFor={`q-${variant.id}`} className="text-[11px] text-muted-foreground">
            {r.sign === 0 ? "Counted total" : "Quantity"}
          </label>
          <input id={`q-${variant.id}`} type="number" inputMode="decimal" min={0} value={qty} onChange={(e) => setQty(e.target.value)} className={fieldCls} />
        </div>
        {adds && (
          <div className="flex-1">
            <label htmlFor={`c-${variant.id}`} className="text-[11px] text-muted-foreground">
              Cost each ({costCurrency})
            </label>
            <input
              id={`c-${variant.id}`}
              type="number"
              inputMode="decimal"
              min={0}
              value={cost}
              placeholder={Number(variant.avg_cost) > 0 ? String(variant.avg_cost) : "0"}
              onChange={(e) => setCost(e.target.value)}
              className={fieldCls}
            />
          </div>
        )}
      </div>
      <button
        onClick={() => void save()}
        disabled={busy || !qty || !Number.isFinite(n) || n < 0 || change === 0}
        className="flex h-10 items-center justify-center gap-2 rounded-xl bg-primary text-sm font-semibold text-primary-foreground disabled:opacity-50"
      >
        {busy && <Loader2 className="size-4 animate-spin" />}
        {change === 0 || !qty ? "Save" : `Save ${change > 0 ? "+" : ""}${num(change)}`}
      </button>
    </div>
  );
}

export function AddOptions({ productId, optionName, onDone }: { productId: string; optionName: string; onDone: () => void }) {
  const [val, setVal] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <div className="flex gap-2">
      <label htmlFor={`opt-${productId}`} className="sr-only">New {optionName} options</label>
      <input id={`opt-${productId}`} value={val} onChange={(e) => setVal(e.target.value)} placeholder={`New ${optionName.toLowerCase()} options, comma separated`} className={fieldCls} />
      <button
        disabled={busy || !val.trim()}
        onClick={async () => {
          setBusy(true);
          try {
            await api(`/api/products/${productId}/variants`, { method: "POST", body: JSON.stringify({ options: val }) });
            onDone();
          } catch (e) {
            toast.error(e instanceof Error ? e.message : String(e));
          } finally {
            setBusy(false);
          }
        }}
        className="h-10 flex-none rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-50"
      >
        Add
      </button>
    </div>
  );
}

function L({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <label htmlFor={id} className="text-[11px] text-muted-foreground">
      {children}
    </label>
  );
}

const OPTION_PRESETS = ["", "Size", "Colour", "Length", "Weight", "Model"];

export function NewProduct({ onDone }: { onDone: () => void }) {
  const { defaultCurrency } = useAuth();
  const { prefs } = useMenuPrefs();
  const [f, setF] = useState({
    name: "",
    category: "",
    sku: "",
    unit: "piece",
    price: "",
    price_currency: "USD",
    cost_currency: "", // empty = the workspace currency
    option_name: "",
    options: "",
    low_stock_at: "",
    opening_qty: "",
    opening_unit_cost: "",
  });
  // ARROW EXIM buys in rupees whatever its workspace currency is.
  const costIn = f.cost_currency || (prefs.hair ? "INR" : defaultCurrency);
  const sellIn = (f.price_currency || "USD").toUpperCase();
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });

  const save = async () => {
    setBusy(true);
    try {
      await api("/api/products", { method: "POST", body: JSON.stringify({ ...f, cost_currency: costIn }) });
      toast.success("Product added");
      onDone();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-2.5 rounded-2xl border bg-card p-3.5">
      <div>
        <L id="np-name">Product name</L>
        <input id="np-name" value={f.name} onChange={set("name")} className={fieldCls} placeholder="e.g. Cotton T-shirt, Basmati rice 5 kg" />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div>
          <L id="np-cat">Category</L>
          <input id="np-cat" value={f.category} onChange={set("category")} className={fieldCls} />
        </div>
        <div>
          <L id="np-sku">SKU / code</L>
          <input id="np-sku" value={f.sku} onChange={set("sku")} className={fieldCls} />
        </div>
        <div>
          <L id="np-price">Selling price</L>
          <input id="np-price" type="number" inputMode="decimal" value={f.price} onChange={set("price")} className={fieldCls} />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <L id="np-pc">Sell in</L>
            <input id="np-pc" value={f.price_currency} onChange={set("price_currency")} maxLength={3} className={cn(fieldCls, "uppercase")} />
          </div>
          <div>
            <L id="np-cc">Cost in</L>
            <input id="np-cc" value={costIn} onChange={set("cost_currency")} maxLength={3} className={cn(fieldCls, "uppercase")} />
          </div>
        </div>
        {sellIn.length === 3 && sellIn !== "USD" && (
          <p className="col-span-2 text-xs text-amber-700 dark:text-amber-400">Your online store shows and charges US dollars. This price is converted with your {sellIn} rate in Stores → Markets; without a rate there, the product stays off your store.</p>
        )}
        <div>
          <L id="np-unit">Unit</L>
          <select id="np-unit" value={f.unit} onChange={set("unit")} className={fieldCls}>
            {["piece", "kg", "g", "litre", "metre", "box", "pack", "set", "pair", "dozen"].map((u) => (
              <option key={u} value={u}>{u}</option>
            ))}
          </select>
        </div>
        <div>
          <L id="np-opt">Options</L>
          <select id="np-opt" value={f.option_name} onChange={set("option_name")} className={fieldCls}>
            {OPTION_PRESETS.map((o) => (
              <option key={o} value={o}>{o || "None (one item)"}</option>
            ))}
          </select>
        </div>
      </div>
      {f.option_name && (
        <div>
          <L id="np-opts">{f.option_name} options, comma separated</L>
          <input
            id="np-opts"
            value={f.options}
            onChange={set("options")}
            className={fieldCls}
            placeholder={f.option_name === "Size" ? "S, M, L, XL" : f.option_name === "Length" ? '10", 12", 14"' : "Red, Blue, Green"}
          />
        </div>
      )}
      <div className="grid grid-cols-3 gap-2">
        <div>
          <L id="np-low">Alert at or below</L>
          <input id="np-low" type="number" inputMode="decimal" value={f.low_stock_at} onChange={set("low_stock_at")} className={fieldCls} placeholder="0" />
        </div>
        <div>
          <L id="np-oq">Opening stock{f.option_name ? " each" : ""}</L>
          <input id="np-oq" type="number" inputMode="decimal" value={f.opening_qty} onChange={set("opening_qty")} className={fieldCls} placeholder="0" />
        </div>
        <div>
          <L id="np-oc">Cost each</L>
          <input id="np-oc" type="number" inputMode="decimal" value={f.opening_unit_cost} onChange={set("opening_unit_cost")} className={fieldCls} placeholder="0" />
        </div>
      </div>
      <button
        onClick={() => void save()}
        disabled={busy || !f.name.trim()}
        className="flex h-11 items-center justify-center gap-2 rounded-xl bg-primary text-sm font-semibold text-primary-foreground disabled:opacity-50"
      >
        {busy && <Loader2 className="size-4 animate-spin" />} Add product
      </button>
    </div>
  );
}
