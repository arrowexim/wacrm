"use client";

// Phone Products, Shopify-style: photo list or grid, stock filters, and a
// product screen with quick stock +/− per option, price and status.

import Link from "next/link";
import { useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Boxes, ImageOff, LayoutGrid, List, Loader2, Minus, Plus, Search } from "lucide-react";
import { toast } from "sonner";
import { isLow, useStoreData, type Product } from "@/components/store/store-data";
import { Card, Chips, Empty, Pill, money } from "./ui";
import { cn } from "@/lib/utils";

type F = "all" | "low" | "out" | "archived";
const stock = (p: Product) => p.variants.reduce((s, v) => s + Number(v.qty || 0), 0);

function Thumb({ p, big }: { p: Product; big?: boolean }) {
  return p.image_url ? (
    // eslint-disable-next-line @next/next/no-img-element -- remote product photos
    <img src={p.image_url} alt="" className={cn("shrink-0 rounded-2xl bg-muted object-cover", big ? "aspect-square w-full" : "size-14")} loading="lazy" />
  ) : (
    <span className={cn("grid shrink-0 place-items-center rounded-2xl bg-muted", big ? "aspect-square w-full" : "size-14")}><ImageOff className="size-5 text-muted-foreground" /></span>
  );
}

export function ShopProducts() {
  const params = useSearchParams();
  const [f, setF] = useState<F>((["low", "out", "archived"].includes(params.get("f") ?? "") ? params.get("f") : "all") as F);
  const [grid, setGrid] = useState(false);
  const [q, setQ] = useState("");
  const { products } = useStoreData({ products: true });
  const counts = useMemo(() => ({
    low: (products ?? []).filter((p) => p.active && p.variants.some(isLow)).length,
    out: (products ?? []).filter((p) => p.active && stock(p) <= 0).length,
    archived: (products ?? []).filter((p) => !p.active).length,
  }), [products]);
  const list = (products ?? []).filter((p) => {
    if (f === "archived" ? p.active : !p.active) return false;
    if (f === "low" && !p.variants.some(isLow)) return false;
    if (f === "out" && stock(p) > 0) return false;
    if (!q) return true;
    const s = q.toLowerCase();
    return [p.name, p.sku, p.category, ...p.variants.map((v) => v.sku)].some((x) => (x ?? "").toLowerCase().includes(s));
  });

  return (
    <div className="flex flex-col gap-3">
      <div className="flex gap-2">
        <label className="flex h-11 min-w-0 flex-1 items-center gap-2 rounded-2xl border border-border/70 bg-card px-3.5">
          <Search className="size-4 text-muted-foreground" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search products or SKU" className="min-w-0 flex-1 bg-transparent text-[15px] outline-none" />
        </label>
        <button type="button" aria-label={grid ? "List view" : "Grid view"} onClick={() => setGrid(!grid)} className="grid size-11 place-items-center rounded-2xl border border-border/70 bg-card">{grid ? <List className="size-5" /> : <LayoutGrid className="size-5" />}</button>
      </div>
      <Chips value={f} onChange={setF} options={[["all", "Active"], ["low", "Low stock", counts.low], ["out", "Out of stock", counts.out], ["archived", "Archived", counts.archived]] as const} />
      {!products && <Loader2 className="mx-auto mt-10 size-6 animate-spin text-muted-foreground" />}
      {products && list.length === 0 && <Empty icon={Boxes} title={q ? "No matching products" : "Nothing here"} sub={f === "all" ? "Add products on the computer, or connect a marketplace." : undefined} />}
      {grid ? (
        <div className="grid grid-cols-2 gap-3">
          {list.slice(0, 300).map((p) => (
            <Link key={p.id} href={`/app/products/${p.id}`} className="overflow-hidden rounded-3xl border border-border/70 bg-card p-2 active:scale-[.99]">
              <Thumb p={p} big />
              <p className="mt-2 line-clamp-2 px-1 text-[13px] font-semibold leading-snug">{p.name}</p>
              <div className="flex items-center justify-between px-1 pb-1 pt-1">
                <span className="text-[13px] font-bold">{p.price != null ? money(p.price, p.price_currency) : ""}</span>
                <span className={cn("text-[11px]", stock(p) <= 0 ? "text-red-500" : p.variants.some(isLow) ? "text-amber-600" : "text-muted-foreground")}>{stock(p)} in stock</span>
              </div>
            </Link>
          ))}
        </div>
      ) : list.length > 0 && (
        <Card className="divide-y divide-border/60 overflow-hidden">
          {list.slice(0, 300).map((p) => (
            <Link key={p.id} href={`/app/products/${p.id}`} className="flex items-center gap-3 px-3 py-3 active:bg-muted/60">
              <Thumb p={p} />
              <div className="min-w-0 flex-1">
                <p className="line-clamp-2 text-[14px] font-semibold leading-snug">{p.name}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">{p.variants.length > 1 ? `${p.variants.length} options · ` : ""}<span className={cn(stock(p) <= 0 ? "text-red-500" : p.variants.some(isLow) ? "text-amber-600" : "")}>{stock(p)} in stock</span></p>
              </div>
              {p.price != null && <span className="text-[14px] font-bold">{money(p.price, p.price_currency)}</span>}
            </Link>
          ))}
        </Card>
      )}
    </div>
  );
}

export function ShopProduct({ id }: { id: string }) {
  const { products, reload } = useStoreData({ products: true });
  const p = products?.find((x) => x.id === id);
  const [busy, setBusy] = useState<string | null>(null);
  const [price, setPrice] = useState<string | null>(null);
  if (!products) return <Loader2 className="mx-auto mt-10 size-6 animate-spin text-muted-foreground" />;
  if (!p) return <Empty icon={Boxes} title="Product not found" />;

  async function move(variant: string, change: number, cost: number) {
    setBusy(variant + change);
    const r = await fetch("/api/inventory/move", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ variant_id: variant, qty_change: change, reason: "adjust", unit_cost: cost, note: "Phone app" }) });
    const d = await r.json().catch(() => ({}));
    setBusy(null);
    if (!r.ok) { toast.error(d.error || "Could not change stock"); return; }
    void reload();
  }
  async function patch(body: Record<string, unknown>, label: string) {
    setBusy(label);
    const r = await fetch(`/api/products/${p!.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    setBusy(null);
    if (!r.ok) { toast.error(d.error || "Could not save"); return; }
    toast.success("Saved");
    setPrice(null);
    void reload();
  }
  const total = stock(p);

  return (
    <div className="flex flex-col gap-3 pb-4">
      <div className="overflow-hidden rounded-[28px] border border-border/70 bg-card">
        <Thumb p={p} big />
      </div>
      <div className="px-1">
        <h2 className="text-xl font-bold leading-snug">{p.name}</h2>
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {p.active ? <Pill tone="green">Active</Pill> : <Pill tone="gray">Archived</Pill>}
          {total <= 0 ? <Pill tone="red">Out of stock</Pill> : p.variants.some(isLow) ? <Pill tone="amber">Low stock</Pill> : <Pill tone="violet">{total} in stock</Pill>}
          {p.category && <Pill tone="gray">{p.category}</Pill>}
        </div>
      </div>

      <Card className="p-4">
        <p className="mb-2 text-sm font-bold">Price</p>
        <div className="flex gap-2">
          <label className="flex h-11 flex-1 items-center gap-2 rounded-2xl border bg-background px-3">
            <span className="text-sm text-muted-foreground">{p.price_currency}</span>
            <input inputMode="decimal" value={price ?? (p.price ?? "").toString()} onChange={(e) => setPrice(e.target.value)} className="min-w-0 flex-1 bg-transparent text-[15px] font-semibold outline-none" aria-label="Price" />
          </label>
          {price !== null && <button type="button" disabled={!!busy} onClick={() => void patch({ price }, "price")} className="h-11 rounded-2xl bg-primary px-4 text-sm font-semibold text-primary-foreground">{busy === "price" ? <Loader2 className="size-4 animate-spin" /> : "Save"}</button>}
        </div>
      </Card>

      <Card className="p-4">
        <p className="mb-1 text-sm font-bold">{p.variants.length > 1 ? `Stock by ${p.option_name || "option"}` : "Stock"}</p>
        <div className="divide-y divide-border/60">
          {p.variants.map((v) => (
            <div key={v.id} className="flex items-center gap-3 py-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-[14px] font-semibold">{v.name === "Default" ? "In stock" : v.name}</p>
                <p className="text-xs text-muted-foreground">{v.sku || "No SKU"}{v.price != null ? ` · ${money(v.price, p.price_currency)}` : ""}</p>
              </div>
              <div className="flex items-center gap-1 rounded-2xl border bg-background p-1">
                <button type="button" aria-label="Remove one" disabled={!!busy} onClick={() => void move(v.id, -1, Number(v.avg_cost) || 0)} className="grid size-9 place-items-center rounded-xl active:bg-muted"><Minus className="size-4" /></button>
                <span className={cn("w-10 text-center text-[15px] font-bold", isLow(v) && "text-amber-600", Number(v.qty) <= 0 && "text-red-500")}>{busy?.startsWith(v.id) ? <Loader2 className="mx-auto size-4 animate-spin" /> : Number(v.qty)}</span>
                <button type="button" aria-label="Add one" disabled={!!busy} onClick={() => void move(v.id, 1, Number(v.avg_cost) || 0)} className="grid size-9 place-items-center rounded-xl active:bg-muted"><Plus className="size-4" /></button>
              </div>
            </div>
          ))}
        </div>
      </Card>

      {p.description && <Card className="p-4 text-sm"><p className="mb-1 font-bold">Description</p><p className="whitespace-pre-line text-muted-foreground">{p.description}</p></Card>}

      <button type="button" disabled={!!busy} onClick={() => void patch({ active: !p.active }, "active")} className={cn("h-12 rounded-2xl border text-sm font-semibold", p.active ? "text-red-600" : "text-primary")}>
        {busy === "active" ? <Loader2 className="mx-auto size-4 animate-spin" /> : p.active ? "Archive product" : "Make active again"}
      </button>
      <Link href="/store/products" className="text-center text-xs text-muted-foreground underline">Full editor (photos, options, SEO) on the computer view</Link>
    </div>
  );
}
