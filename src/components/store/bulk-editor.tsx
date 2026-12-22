"use client";

// Store → Products → select products → Bulk edit. One sheet with every
// selected product and all its options: change names, collections,
// prices, SKUs and low-stock alerts in place, or change many prices at
// once (set to, + / − %, + / − amount). Only changed cells are saved.

import { useMemo, useState } from "react";
import { Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { adjustPrice } from "@/lib/store/bulk-edit";
import { cn } from "@/lib/utils";
import { btn, btnPrimary, inputCls } from "./store-shell";
import type { Product } from "./store-data";

const MAX = 300;

interface Row {
  price: string;
  sku: string;
  low: string;
}

const num = (s: string) => (s.trim() === "" ? null : Number(s));

export function BulkEditor({ products, onClose, onSaved }: { products: Product[]; onClose: () => void; onSaved: () => void }) {
  const list = products.slice(0, MAX);
  const start = useMemo(() => {
    const p: Record<string, { name: string; category: string }> = {};
    const o: Record<string, Row> = {};
    for (const x of list) {
      p[x.id] = { name: x.name, category: x.category ?? "" };
      for (const v of x.variants) o[v.id] = { price: v.price === null || v.price === undefined ? "" : String(v.price), sku: v.sku ?? "", low: String(v.low_stock_at ?? 0) };
    }
    return { p, o };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- snapshot when opened
  }, []);
  const [prod, setProd] = useState(start.p);
  const [opt, setOpt] = useState(start.o);
  const [mode, setMode] = useState<"set" | "percent" | "amount">("percent");
  const [value, setValue] = useState("");
  const [saving, setSaving] = useState(false);
  const [stock, setStock] = useState("");
  const [stocking, setStocking] = useState(false);

  // Stock moves through the stock ledger: options below the number are raised to it (saved right away).
  async function setAllStock() {
    const n = Number(stock);
    if (stock === "" || !Number.isInteger(n)) return toast.error("Enter a number of pieces first.");
    if (!confirm(`Raise every option of these ${list.length} products to ${n} in stock? Options with more stay as they are.`)) return;
    setStocking(true);
    const r = await fetch("/api/products/bulk", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "stock", ids: list.map((p) => p.id), qty: n }) });
    const d = await r.json().catch(() => ({}));
    setStocking(false);
    if (!r.ok) return toast.error(d.error || "Could not update stock.");
    toast.success(`Stock set to ${n} on ${d.changed} option${d.changed === 1 ? "" : "s"}`);
  }

  const changes = useMemo(() => {
    const products = Object.entries(prod)
      .filter(([id, v]) => v.name !== start.p[id].name || v.category !== start.p[id].category)
      .map(([id, v]) => ({ id, ...(v.name !== start.p[id].name ? { name: v.name } : {}), ...(v.category !== start.p[id].category ? { category: v.category } : {}) }));
    const options = Object.entries(opt)
      .filter(([id, v]) => v.price !== start.o[id].price || v.sku !== start.o[id].sku || v.low !== start.o[id].low)
      .map(([id, v]) => ({
        id,
        ...(v.price !== start.o[id].price ? { price: v.price.trim() === "" ? null : v.price } : {}),
        ...(v.sku !== start.o[id].sku ? { sku: v.sku } : {}),
        ...(v.low !== start.o[id].low ? { low_stock_at: v.low } : {}),
      }));
    return { products, options, count: products.length + options.length };
  }, [prod, opt, start]);

  function applyAll() {
    const n = Number(value);
    if (value.trim() === "" || !Number.isFinite(n)) return toast.error("Enter a number first.");
    setOpt((cur) => {
      const next: Record<string, Row> = {};
      for (const [id, r] of Object.entries(cur)) {
        const p = adjustPrice(num(r.price), mode, n);
        next[id] = { ...r, price: p === null ? r.price : String(p) };
      }
      return next;
    });
  }

  async function save() {
    if (!changes.count) return onClose();
    setSaving(true);
    const r = await fetch("/api/products/bulk", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "edit", products: changes.products, options: changes.options }) });
    const d = await r.json().catch(() => ({}));
    setSaving(false);
    if (!r.ok) return toast.error(d.error || "Could not save.");
    toast.success(`${changes.count} change${changes.count === 1 ? "" : "s"} saved`);
    onSaved();
  }

  const cell = cn(inputCls, "h-8 min-w-0 px-2 text-[13px]");
  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-white dark:bg-[#151018]" role="dialog" aria-modal="true" aria-label="Bulk edit products">
      <div className="flex flex-wrap items-center gap-3 border-b border-black/10 px-4 py-3 dark:border-white/10">
        <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-1.5 hover:bg-black/5"><X className="size-5" /></button>
        <div className="min-w-0 flex-1">
          <div className="font-semibold">Bulk edit {list.length} product{list.length === 1 ? "" : "s"}</div>
          <div className="text-xs text-black/50 dark:text-white/50">
            Change any cell, then Save. Stock is raised with the Stock tool above and saved as stock moves.
            {products.length > MAX && ` Showing the first ${MAX}; select fewer to edit the rest.`}
          </div>
        </div>
        <span className="text-[13px] text-black/60 dark:text-white/60">{changes.count} change{changes.count === 1 ? "" : "s"}</span>
        <button type="button" className={btn} onClick={onClose}>Cancel</button>
        <button type="button" className={btnPrimary} disabled={saving || !changes.count} onClick={() => void save()}>
          {saving ? <Loader2 className="size-4 animate-spin" /> : null}
          {saving ? "Saving…" : "Save"}
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2 border-b border-black/5 bg-[#f8f6fb] px-4 py-2 text-[13px] dark:border-white/10 dark:bg-[#1d1530]">
        <span className="font-medium">All prices:</span>
        <select value={mode} onChange={(e) => setMode(e.target.value as typeof mode)} className={cn(inputCls, "h-8 w-auto px-2 text-[13px]")} aria-label="How to change prices">
          <option value="percent">Change by %</option>
          <option value="amount">Change by amount</option>
          <option value="set">Set to</option>
        </select>
        <input value={value} onChange={(e) => setValue(e.target.value)} inputMode="decimal" placeholder={mode === "percent" ? "e.g. 10 or -5" : mode === "amount" ? "e.g. 5 or -2" : "e.g. 49"} className={cn(inputCls, "h-8 w-32 px-2 text-[13px]")} aria-label="Value" />
        <button type="button" className={btn} onClick={applyAll}>Apply to all options</button>
        <span className="text-black/50 dark:text-white/50">You can still change single cells after.</span>
        <span className="mx-2 h-5 w-px bg-black/10" aria-hidden="true" />
        <span className="font-medium">Stock:</span>
        <input value={stock} onChange={(e) => setStock(e.target.value.replace(/\D/g, ""))} inputMode="numeric" placeholder="e.g. 100" className={cn(inputCls, "h-8 w-24 px-2 text-[13px]")} aria-label="Stock for every option" />
        <button type="button" className={btn} disabled={stocking} onClick={() => void setAllStock()}>
          {stocking ? "Updating…" : "Raise all options to this"}
        </button>
      </div>

      <div className="flex-1 overflow-auto">
        <table className="w-full min-w-[760px] border-collapse text-[13px]">
          <thead className="sticky top-0 z-10 bg-white text-left text-xs text-black/50 dark:bg-[#151018] dark:text-white/50">
            <tr>
              <th className="px-3 py-2 font-medium">Product / option</th>
              <th className="w-48 px-2 py-2 font-medium">Collection</th>
              <th className="w-32 px-2 py-2 font-medium">Price</th>
              <th className="w-40 px-2 py-2 font-medium">SKU</th>
              <th className="w-28 px-2 py-2 font-medium">Low-stock alert</th>
            </tr>
          </thead>
          <tbody>
            {list.map((p) => (
              <ProductRows key={p.id} p={p} prod={prod} opt={opt} setProd={setProd} setOpt={setOpt} start={start} cell={cell} />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function ProductRows({
  p,
  prod,
  opt,
  setProd,
  setOpt,
  start,
  cell,
}: {
  p: Product;
  prod: Record<string, { name: string; category: string }>;
  opt: Record<string, Row>;
  setProd: React.Dispatch<React.SetStateAction<Record<string, { name: string; category: string }>>>;
  setOpt: React.Dispatch<React.SetStateAction<Record<string, Row>>>;
  start: { p: Record<string, { name: string; category: string }>; o: Record<string, Row> };
  cell: string;
}) {
  const v = prod[p.id];
  const changed = (a: string, b: string) => (a !== b ? "ring-2 ring-amber-300" : "");
  return (
    <>
      <tr className="border-t border-black/10 bg-black/[0.02] dark:border-white/10 dark:bg-white/[0.03]">
        <td className="px-3 py-1.5">
          <input value={v.name} onChange={(e) => setProd((c) => ({ ...c, [p.id]: { ...c[p.id], name: e.target.value } }))} className={cn(cell, "w-full font-medium", changed(v.name, start.p[p.id].name))} aria-label="Product name" />
        </td>
        <td className="px-2 py-1.5">
          <input value={v.category} onChange={(e) => setProd((c) => ({ ...c, [p.id]: { ...c[p.id], category: e.target.value } }))} className={cn(cell, "w-full", changed(v.category, start.p[p.id].category))} aria-label="Collection" />
        </td>
        <td colSpan={3} className="px-2 py-1.5 text-xs text-black/40 dark:text-white/40">{p.variants.length} option{p.variants.length === 1 ? "" : "s"}</td>
      </tr>
      {p.variants.map((x) => {
        const r = opt[x.id];
        const set = (k: keyof Row, val: string) => setOpt((c) => ({ ...c, [x.id]: { ...c[x.id], [k]: val } }));
        return (
          <tr key={x.id} className="border-t border-black/5 dark:border-white/5">
            <td className="py-1 pl-8 pr-3 text-black/70 dark:text-white/70">{x.name}</td>
            <td />
            <td className="px-2 py-1">
              <input value={r.price} onChange={(e) => set("price", e.target.value)} inputMode="decimal" placeholder={p.price ? `${p.price} ${p.price_currency}` : p.price_currency} className={cn(cell, "w-full", changed(r.price, start.o[x.id].price))} aria-label={`${x.name} price`} />
            </td>
            <td className="px-2 py-1">
              <input value={r.sku} onChange={(e) => set("sku", e.target.value)} className={cn(cell, "w-full", changed(r.sku, start.o[x.id].sku))} aria-label={`${x.name} SKU`} />
            </td>
            <td className="px-2 py-1">
              <input value={r.low} onChange={(e) => set("low", e.target.value)} inputMode="numeric" className={cn(cell, "w-full", changed(r.low, start.o[x.id].low))} aria-label={`${x.name} low-stock alert`} />
            </td>
          </tr>
        );
      })}
    </>
  );
}
