"use client";

// Stores → Products and Inventory. Products: a table you can search and
// filter, with a side panel to edit a product, its options, prices and
// stock. Inventory: every option's stock, with alerts and quick counts.

import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { ImageOff, Plus, Search, Tag, X } from "lucide-react";
import { StorePage, card } from "./store-shell";
import { isLow, money, useStoreData, type Product, type Variant } from "./store-data";
import { AddOptions, MoveForm, NewProduct } from "@/components/inventory/products-manager";
import { cn } from "@/lib/utils";

const field = "min-h-10 w-full rounded-lg border bg-background px-3 text-sm";
const num = (n: number) => new Intl.NumberFormat(undefined, { maximumFractionDigits: 3 }).format(Number(n));

async function send(url: string, body: unknown): Promise<boolean> {
  const r = await fetch(url, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) toast.error(d.error || "Could not save.");
  return r.ok;
}

function priceRange(p: Product): string {
  const prices = p.variants.map((v) => v.price).filter((x): x is number => x !== null && x !== undefined).map(Number);
  if (!prices.length) return p.price !== null ? money(Number(p.price), p.price_currency) : "—";
  const lo = Math.min(...prices);
  const hi = Math.max(...prices);
  return lo === hi ? money(lo, p.price_currency) : `${money(lo, p.price_currency)} – ${money(hi, p.price_currency)}`;
}

function Thumb({ src, name }: { src: string | null; name: string }) {
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element -- product photos come from many hosts
    <img src={src} alt="" className="size-10 flex-none rounded-lg border object-cover" />
  ) : (
    <span aria-hidden="true" className="flex size-10 flex-none items-center justify-center rounded-lg border bg-muted text-xs font-semibold text-muted-foreground">{name.slice(0, 1).toUpperCase()}</span>
  );
}

export function StoreProducts() {
  const { products, error, reload } = useStoreData({ products: true });
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("all");
  const [status, setStatus] = useState<"active" | "archived" | "all">("active");
  const [editing, setEditing] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  const cats = useMemo(() => Array.from(new Set((products ?? []).map((p) => p.category || "Uncategorised"))).sort(), [products]);
  const rows = useMemo(() => {
    if (!products) return null;
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    return products
      .filter((p) => (status === "all" ? true : status === "active" ? p.active : !p.active))
      .filter((p) => cat === "all" || (p.category || "Uncategorised") === cat)
      .filter((p) => words.every((w) => `${p.name} ${p.sku ?? ""} ${p.category ?? ""} ${p.variants.map((v) => `${v.name} ${v.sku ?? ""}`).join(" ")}`.toLowerCase().includes(w)));
  }, [products, q, cat, status]);
  const current = products?.find((p) => p.id === editing) ?? null;

  return (
    <StorePage
      title="Products"
      sub={products ? `${products.filter((p) => p.active).length} products for sale` : "Your products, options, prices and photos."}
      wide
      actions={
        <button type="button" onClick={() => setAdding(true)} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-foreground px-4 text-sm font-medium text-background">
          <Plus className="size-4" aria-hidden="true" /> Add product
        </button>
      }
    >
      {error && <p role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
      <section className={card}>
        <div className="flex flex-wrap items-center gap-2 border-b p-3">
          <label className="flex min-h-10 flex-1 items-center gap-2 rounded-lg border bg-background px-3 text-sm">
            <Search className="size-4 text-muted-foreground" aria-hidden="true" />
            <span className="sr-only">Search products</span>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search products, options or SKU" className="min-w-0 flex-1 bg-transparent outline-none" />
          </label>
          <label className="sr-only" htmlFor="p-cat">Category</label>
          <select id="p-cat" value={cat} onChange={(e) => setCat(e.target.value)} className="min-h-10 max-w-[12rem] rounded-lg border bg-background px-2 text-sm">
            <option value="all">All categories</option>
            {cats.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
          <label className="sr-only" htmlFor="p-status">Status</label>
          <select id="p-status" value={status} onChange={(e) => setStatus(e.target.value as typeof status)} className="min-h-10 rounded-lg border bg-background px-2 text-sm">
            <option value="active">Active</option>
            <option value="archived">Archived</option>
            <option value="all">All</option>
          </select>
        </div>
        {!rows ? (
          <p className="p-6 text-sm text-muted-foreground">Loading…</p>
        ) : rows.length === 0 ? (
          <div className="flex flex-col items-center gap-2 p-12 text-center">
            <Tag className="size-8 text-muted-foreground" aria-hidden="true" />
            <p className="text-sm text-muted-foreground">No products match.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm">
              <thead>
                <tr className="border-b text-left text-xs text-muted-foreground">
                  <th scope="col" className="px-4 py-3 font-medium">Product</th>
                  <th scope="col" className="px-4 py-3 font-medium">Status</th>
                  <th scope="col" className="px-4 py-3 font-medium">Inventory</th>
                  <th scope="col" className="px-4 py-3 font-medium">Category</th>
                  <th scope="col" className="px-4 py-3 text-right font-medium">Price</th>
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, 500).map((p) => {
                  const stock = p.variants.reduce((s, v) => s + Number(v.qty), 0);
                  const lowCount = p.variants.filter(isLow).length;
                  return (
                    <tr key={p.id} className="cursor-pointer border-b last:border-0 hover:bg-muted/40" onClick={() => setEditing(p.id)}>
                      <th scope="row" className="px-4 py-2.5 text-left font-normal">
                        <span className="flex items-center gap-3">
                          <Thumb src={p.image_url} name={p.name} />
                          <button type="button" className="min-w-0 truncate text-left font-medium hover:underline" onClick={(e) => { e.stopPropagation(); setEditing(p.id); }}>{p.name}</button>
                        </span>
                      </th>
                      <td className="px-4 py-2.5"><span className={cn("rounded-full px-2 py-0.5 text-xs font-medium", p.active ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400" : "bg-muted text-muted-foreground")}>{p.active ? "Active" : "Archived"}</span></td>
                      <td className={cn("px-4 py-2.5", stock <= 0 && lowCount ? "text-muted-foreground" : "")}>
                        {num(stock)} {p.unit}{p.variants.length > 1 ? ` · ${p.variants.length} options` : ""}
                        {lowCount > 0 && Number(p.variants[0]?.low_stock_at) > 0 && <span className="ml-2 text-xs text-destructive">{lowCount} low</span>}
                      </td>
                      <td className="px-4 py-2.5 text-muted-foreground">{p.category || "—"}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums">{priceRange(p)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {current && <ProductPanel key={current.id} p={current} onClose={() => setEditing(null)} onChange={reload} />}
      {adding && (
        <Drawer title="Add product" onClose={() => setAdding(false)}>
          <NewProduct onDone={() => { setAdding(false); void reload(); }} />
        </Drawer>
      )}
    </StorePage>
  );
}

function Drawer({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()} className="flex h-full w-full max-w-xl flex-col overflow-y-auto bg-background shadow-2xl">
        <div className="sticky top-0 z-10 flex items-center justify-between border-b bg-background px-5 py-4">
          <h2 className="text-lg font-semibold">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="inline-flex size-10 items-center justify-center rounded-lg hover:bg-muted"><X className="size-5" /></button>
        </div>
        <div className="flex flex-col gap-5 p-5">{children}</div>
      </div>
    </div>
  );
}

function ProductPanel({ p, onClose, onChange }: { p: Product; onClose: () => void; onChange: () => void }) {
  const [f, setF] = useState({ name: p.name, category: p.category ?? "", description: p.description ?? "", image_url: p.image_url ?? "", sku: p.sku ?? "" });
  const [busy, setBusy] = useState(false);
  const [moving, setMoving] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const dirty = f.name !== p.name || f.category !== (p.category ?? "") || f.description !== (p.description ?? "") || f.image_url !== (p.image_url ?? "") || f.sku !== (p.sku ?? "");

  async function save() {
    setBusy(true);
    if (await send(`/api/products/${p.id}`, f)) {
      toast.success("Saved");
      onChange();
    }
    setBusy(false);
  }
  async function archive() {
    if (p.active && !confirm(`Archive ${p.name}? It stops showing to buyers and the AI agent. Its history stays.`)) return;
    if (await send(`/api/products/${p.id}`, { active: !p.active })) {
      toast.success(p.active ? "Archived" : "Back on sale");
      onChange();
    }
  }

  return (
    <Drawer title={p.name} onClose={onClose}>
      <section className="flex gap-4">
        {f.image_url ? (
          // eslint-disable-next-line @next/next/no-img-element -- product photos come from many hosts
          <img src={f.image_url} alt="" className="size-24 flex-none rounded-xl border object-cover" />
        ) : (
          <span className="flex size-24 flex-none items-center justify-center rounded-xl border bg-muted text-muted-foreground"><ImageOff className="size-6" aria-label="No photo" /></span>
        )}
        <label className="flex flex-1 flex-col gap-1 text-xs font-medium">
          Photo link
          <input value={f.image_url} onChange={(e) => setF({ ...f, image_url: e.target.value })} placeholder="https://…" className={field} />
          <span className="font-normal text-muted-foreground">Paste an https:// image link. Photos from your marketplaces fill in by themselves.</span>
        </label>
      </section>
      <label className="flex flex-col gap-1 text-xs font-medium">Title<input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} className={field} /></label>
      <label className="flex flex-col gap-1 text-xs font-medium">Description<textarea rows={4} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} className="w-full rounded-lg border bg-background p-3 text-sm" /></label>
      <div className="grid grid-cols-2 gap-3">
        <label className="flex flex-col gap-1 text-xs font-medium">Category<input value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} className={field} placeholder="Bundles" /></label>
        <label className="flex flex-col gap-1 text-xs font-medium">SKU<input value={f.sku} onChange={(e) => setF({ ...f, sku: e.target.value })} className={field} /></label>
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={!dirty || busy} onClick={save} className="min-h-10 rounded-lg bg-foreground px-4 text-sm font-medium text-background disabled:opacity-50">{busy ? "Saving…" : "Save"}</button>
        <button type="button" onClick={archive} className="min-h-10 rounded-lg border px-4 text-sm">{p.active ? "Archive" : "Put back on sale"}</button>
      </div>

      <section className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold">{p.option_name ? `${p.option_name} options` : "Options"}</h3>
          <button type="button" onClick={() => setAdding((a) => !a)} className="min-h-9 rounded-lg px-2 text-sm text-primary">+ Add options</button>
        </div>
        {adding && <AddOptions productId={p.id} optionName={p.option_name ?? "Option"} onDone={() => { setAdding(false); onChange(); }} />}
        <div className="overflow-x-auto rounded-xl border">
          <table className="w-full min-w-[480px] text-sm">
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th scope="col" className="px-3 py-2 font-medium">Option</th>
                <th scope="col" className="px-3 py-2 font-medium">Price ({p.price_currency})</th>
                <th scope="col" className="px-3 py-2 font-medium">Alert at</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">Stock</th>
              </tr>
            </thead>
            <tbody>
              {[...p.variants].sort((a, b) => a.position - b.position).map((v) => (
                <VariantRow key={v.id} v={v} unit={p.unit} onChange={onChange} onMove={() => setMoving(moving === v.id ? null : v.id)} moving={moving === v.id} costCurrency={p.cost_currency} />
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </Drawer>
  );
}

function VariantRow({ v, unit, onChange, onMove, moving, costCurrency }: { v: Variant; unit: string; onChange: () => void; onMove: () => void; moving: boolean; costCurrency: string }) {
  const [price, setPrice] = useState(v.price === null ? "" : String(v.price));
  const [low, setLow] = useState(String(Number(v.low_stock_at)));
  const commit = async (body: Record<string, unknown>) => {
    if (await send(`/api/products/variants/${v.id}`, body)) onChange();
  };
  return (
    <>
      <tr className="border-b last:border-0">
        <th scope="row" className="px-3 py-2 text-left font-medium">{v.name}{v.sku ? <span className="block text-xs font-normal text-muted-foreground">{v.sku}</span> : null}</th>
        <td className="px-3 py-2">
          <label className="sr-only" htmlFor={`pr-${v.id}`}>Price for {v.name}</label>
          <input id={`pr-${v.id}`} inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} onBlur={() => price !== (v.price === null ? "" : String(v.price)) && commit({ price: price === "" ? null : Number(price) })} className="min-h-9 w-24 rounded-md border bg-background px-2" />
        </td>
        <td className="px-3 py-2">
          <label className="sr-only" htmlFor={`lo-${v.id}`}>Low-stock alert for {v.name}</label>
          <input id={`lo-${v.id}`} inputMode="decimal" value={low} onChange={(e) => setLow(e.target.value)} onBlur={() => low !== String(Number(v.low_stock_at)) && commit({ low_stock_at: Number(low) || 0 })} className="min-h-9 w-20 rounded-md border bg-background px-2" />
        </td>
        <td className="px-3 py-2 text-right">
          <button type="button" onClick={onMove} aria-expanded={moving} className={cn("min-h-9 rounded-md px-2 font-semibold tabular-nums hover:bg-muted", isLow(v) && Number(v.low_stock_at) > 0 && "text-destructive")}>
            {num(v.qty)} <span className="text-xs font-normal text-muted-foreground">{unit}</span>
          </button>
        </td>
      </tr>
      {moving && (
        <tr>
          <td colSpan={4} className="bg-muted/30 p-3">
            <MoveForm variant={v} costCurrency={costCurrency} onDone={onChange} />
          </td>
        </tr>
      )}
    </>
  );
}

export function StoreInventory() {
  const sp = useSearchParams();
  const { products, reload } = useStoreData({ products: true });
  const [q, setQ] = useState("");
  const [onlyLow, setOnlyLow] = useState(sp.get("view") === "low");
  const [moving, setMoving] = useState<string | null>(null);
  const rows = useMemo(() => {
    if (!products) return null;
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    return products
      .filter((p) => p.active)
      .flatMap((p) => p.variants.map((v) => ({ p, v })))
      .filter(({ v }) => !onlyLow || (isLow(v) && Number(v.low_stock_at) > 0))
      .filter(({ p, v }) => words.every((w) => `${p.name} ${v.name} ${v.sku ?? ""} ${p.category ?? ""}`.toLowerCase().includes(w)));
  }, [products, q, onlyLow]);
  const value = useMemo(() => (products ?? []).reduce((s, p) => s + p.variants.reduce((t, v) => t + Math.max(0, Number(v.qty)) * Number(v.avg_cost), 0), 0), [products]);

  return (
    <StorePage title="Inventory" sub={products ? `Stock value at cost: ${money(value, products[0]?.cost_currency || "INR")}` : "Stock for every option, with alerts."} wide>
      <section className={card}>
        <div className="flex flex-wrap items-center gap-2 border-b p-3">
          <label className="flex min-h-10 flex-1 items-center gap-2 rounded-lg border bg-background px-3 text-sm">
            <Search className="size-4 text-muted-foreground" aria-hidden="true" />
            <span className="sr-only">Search inventory</span>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search product, option or SKU" className="min-w-0 flex-1 bg-transparent outline-none" />
          </label>
          <label className="flex min-h-10 items-center gap-2 rounded-lg border px-3 text-sm">
            <input type="checkbox" checked={onlyLow} onChange={(e) => setOnlyLow(e.target.checked)} />
            Low stock only
          </label>
        </div>
        {!rows ? (
          <p className="p-6 text-sm text-muted-foreground">Loading…</p>
        ) : rows.length === 0 ? (
          <p className="p-10 text-center text-sm text-muted-foreground">{onlyLow ? "Nothing is under its alert level." : "No stock to show."}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="border-b text-left text-xs text-muted-foreground">
                  <th scope="col" className="px-4 py-3 font-medium">Product</th>
                  <th scope="col" className="px-4 py-3 font-medium">SKU</th>
                  <th scope="col" className="px-4 py-3 font-medium">Alert at</th>
                  <th scope="col" className="px-4 py-3 text-right font-medium">Available</th>
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, 800).map(({ p, v }) => (
                  <InventoryRow key={v.id} p={p} v={v} open={moving === v.id} onToggle={() => setMoving(moving === v.id ? null : v.id)} onDone={() => { setMoving(null); void reload(); }} />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </StorePage>
  );
}

function InventoryRow({ p, v, open, onToggle, onDone }: { p: Product; v: Variant; open: boolean; onToggle: () => void; onDone: () => void }) {
  const low = isLow(v) && Number(v.low_stock_at) > 0;
  return (
    <>
      <tr className="border-b last:border-0 hover:bg-muted/40">
        <th scope="row" className="px-4 py-2.5 text-left font-normal">
          <span className="flex items-center gap-3">
            <Thumb src={p.image_url} name={p.name} />
            <span className="min-w-0"><span className="block truncate font-medium">{p.name}</span>{v.name !== "Default" && <span className="block text-xs text-muted-foreground">{v.name}</span>}</span>
          </span>
        </th>
        <td className="px-4 py-2.5 text-muted-foreground">{v.sku || "—"}</td>
        <td className="px-4 py-2.5 text-muted-foreground">{Number(v.low_stock_at) > 0 ? num(v.low_stock_at) : "—"}</td>
        <td className="px-4 py-2.5 text-right">
          <button type="button" onClick={onToggle} aria-expanded={open} className={cn("min-h-9 rounded-md px-3 font-semibold tabular-nums hover:bg-muted", low && "text-destructive")}>
            {num(v.qty)}
          </button>
        </td>
      </tr>
      {open && (
        <tr>
          <td colSpan={4} className="bg-muted/30 p-3">
            <MoveForm variant={v} costCurrency={p.cost_currency} onDone={onDone} />
          </td>
        </tr>
      )}
    </>
  );
}
