"use client";

// Stores → Products, a product's page, Inventory and Collections, laid out
// like Shopify's admin.

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { Download, ExternalLink, ImageOff, Plus, Search, Sparkles, Tag } from "lucide-react";
import { StoreEmpty, StorePage, btn, btnPrimary, card, inputCls, muted, td, th } from "./store-shell";
import { isLow, money, useStoreData, type Product, type Variant } from "./store-data";
import { AddOptions, MoveForm, NewProduct } from "@/components/inventory/products-manager";
import { BulkEditor } from "./bulk-editor";
import { useAuth } from "@/hooks/use-auth";
import { cn } from "@/lib/utils";

const num = (n: number) => new Intl.NumberFormat(undefined, { maximumFractionDigits: 3 }).format(Number(n));

export async function storeSend(url: string, body: unknown, method = "PATCH"): Promise<Record<string, unknown> | null> {
  const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) {
    toast.error(d.error || "Could not save.");
    return null;
  }
  return d;
}

export function priceRange(p: Product): string {
  const prices = p.variants.map((v) => v.price).filter((x): x is number => x !== null && x !== undefined).map(Number);
  if (!prices.length) return p.price !== null ? money(Number(p.price), p.price_currency) : "—";
  const lo = Math.min(...prices);
  const hi = Math.max(...prices);
  return lo === hi ? money(lo, p.price_currency) : `${money(lo, p.price_currency)} – ${money(hi, p.price_currency)}`;
}

export function Thumb({ src, name, size = 36 }: { src: string | null; name: string; size?: number }) {
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element -- product photos come from many hosts
    <img src={src} alt="" width={size} height={size} className="flex-none rounded-md border border-black/10 bg-white object-cover dark:border-white/10" style={{ width: size, height: size }} />
  ) : (
    <span aria-hidden="true" className="flex flex-none items-center justify-center rounded-md border border-black/10 bg-[#f8f6fb] text-[11px] font-semibold text-[#8a80a0] dark:border-white/10 dark:bg-[#221a35]" style={{ width: size, height: size }}>
      {name.slice(0, 1).toUpperCase()}
    </span>
  );
}

export function Pill({ tone, children }: { tone: "green" | "yellow" | "grey" | "red" | "blue"; children: React.ReactNode }) {
  const c = { green: "bg-[#affebf] text-[#014b40]", yellow: "bg-[#ffeb78] text-[#4f4700]", grey: "bg-[#ebe5f3] text-[#6b6280] dark:bg-[#333] dark:text-[#bbb]", red: "bg-[#fedad9] text-[#8e1f0b]", blue: "bg-[#e0f0ff] text-[#00527c]" }[tone];
  return <span className={cn("inline-flex items-center whitespace-nowrap rounded-md px-2 py-0.5 text-[12px] font-medium capitalize", c)}>{children}</span>;
}

export function Tabs<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: [T, string][] }) {
  return (
    <div role="tablist" className="flex flex-wrap gap-1">
      {items.map(([v, l]) => (
        <button key={v} type="button" role="tab" aria-selected={value === v} onClick={() => onChange(v)} className={cn("min-h-7 rounded-lg px-2.5 text-[13px] font-medium", value === v ? "bg-[#ebe5f3] text-[#2a2238] dark:bg-[#333] dark:text-white" : `${muted} hover:bg-black/5 dark:hover:bg-white/10`)}>
          {l}
        </button>
      ))}
    </div>
  );
}

export function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <label className="flex min-h-8 flex-1 items-center gap-2 rounded-lg border border-black/10 bg-white px-2.5 dark:border-white/15 dark:bg-[#221a35]">
      <Search className="size-4 text-[#8a80a0]" aria-hidden="true" />
      <span className="sr-only">{placeholder}</span>
      <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className="min-w-0 flex-1 bg-transparent text-[13px] outline-none" />
    </label>
  );
}

export function csv(rows: (string | number | null)[][]): string {
  return rows.map((r) => r.map((c) => `"${String(c ?? "").replace(/"/g, '""')}"`).join(",")).join("\n");
}
export function download(name: string, text: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "text/csv" }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

const thead = "border-b border-black/5 bg-[#f8f6fb] dark:border-white/10 dark:bg-[#1d1530]";
const trow = "border-b border-black/5 last:border-0 hover:bg-[#f8f6fb] dark:border-white/10 dark:hover:bg-[#1d1530]";
export const tableStyles = { thead, trow };

// ─── Products list ──────────────────────────────────────────────────────

export function StoreProducts() {
  const sp = useSearchParams();
  const router = useRouter();
  const { products, error, reload } = useStoreData({ products: true });
  const [q, setQ] = useState(sp.get("q") ?? "");
  const [cat, setCat] = useState(sp.get("collection") ?? "all");
  const [tab, setTab] = useState<"all" | "active" | "archived">("all");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [sampling, setSampling] = useState(false);
  const [sureRemove, setSureRemove] = useState(false);
  const samples = useMemo(() => (products ?? []).filter((p) => p.external_key?.startsWith("sample:")).length, [products]);

  async function addSamples() {
    setSampling(true);
    const d = await storeSend("/api/products/samples", {}, "POST");
    setSampling(false);
    if (d) {
      toast.success(d.added ? `Added ${d.added} sample products from the ${d.theme} theme` : "The sample products are already here");
      void reload();
    }
  }
  async function removeSamples() {
    setSampling(true);
    const r = await fetch("/api/products/samples", { method: "DELETE" });
    const d = await r.json().catch(() => ({}));
    setSampling(false);
    setSureRemove(false);
    if (!r.ok) return toast.error(d.error ?? "Could not remove the samples");
    toast.success(`Removed ${d.removed} sample product${d.removed === 1 ? "" : "s"}`);
    void reload();
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- follow the top search box
    setQ(sp.get("q") ?? "");
  }, [sp]);

  const cats = useMemo(() => Array.from(new Set((products ?? []).map((p) => p.category || "Uncategorised"))).sort(), [products]);
  const rows = useMemo(() => {
    if (!products) return null;
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    return products
      .filter((p) => (tab === "all" ? true : tab === "active" ? p.active : !p.active))
      .filter((p) => cat === "all" || (p.category || "Uncategorised") === cat)
      .filter((p) => words.every((w) => `${p.name} ${p.sku ?? ""} ${p.category ?? ""} ${p.variants.map((v) => `${v.name} ${v.sku ?? ""}`).join(" ")}`.toLowerCase().includes(w)));
  }, [products, q, cat, tab]);
  const stats = useMemo(() => {
    if (!products) return null;
    const act = products.filter((p) => p.active);
    const out = act.filter((p) => p.variants.length > 0 && p.variants.every((v) => Number(v.qty) <= 0)).length;
    const low = act.filter((p) => p.variants.some((v) => Number(v.low_stock_at) > 0 && isLow(v))).length;
    return { active: act.length, archived: products.length - act.length, out, low };
  }, [products]);
  const shown = rows?.slice(0, 500) ?? [];
  const allPicked = shown.length > 0 && shown.every((p) => picked.has(p.id));

  const [editing, setEditing] = useState(false);

  async function bulk(action: string, extra: Record<string, unknown> = {}) {
    setBusy(true);
    const d = await storeSend("/api/products/bulk", { ids: [...picked], action, ...extra }, "POST");
    setBusy(false);
    if (d) {
      toast.success(`${d.changed} product${d.changed === 1 ? "" : "s"} updated`);
      setPicked(new Set());
      void reload();
    }
  }

  return (
    <StorePage
      title="Products"
      wide
      actions={
        <>
          <button
            type="button"
            className={btn}
            disabled={!rows}
            onClick={() =>
              download(
                "products.csv",
                csv([["Product", "Variant", "SKU", "Collection", "Status", "Price", "Stock"], ...(rows ?? []).flatMap((p) => p.variants.map((v) => [p.name, v.name, v.sku ?? "", p.category ?? "", p.active ? "active" : "archived", v.price ?? "", Number(v.qty)]))]),
              )
            }
          >
            <Download className="size-4" aria-hidden="true" /> Export
          </button>
          <Link href="/store/products/new" className={btnPrimary}>
            <Plus className="size-4" aria-hidden="true" /> Add product
          </Link>
        </>
      }
    >
      <section className={cn(card, "grid grid-cols-2 sm:grid-cols-4")} aria-label="Product numbers">
        {(
          [
            ["For sale", stats?.active],
            ["Out of stock", stats?.out],
            ["Running low", stats?.low],
            ["Archived", stats?.archived],
          ] as const
        ).map(([l, v], i) => (
          <div key={l} className={cn("px-4 py-3", i > 0 && "sm:border-l sm:border-black/5 sm:dark:border-white/10")}>
            <div className={cn("text-[12px]", muted)}>{l}</div>
            <div className="mt-0.5 text-lg font-semibold tabular-nums">{v ?? "…"}</div>
          </div>
        ))}
      </section>

      {samples > 0 && (
        <section aria-label="Sample products" className={cn(card, "flex flex-wrap items-center gap-3 border-[#a855f7]/30 bg-gradient-to-r from-[#4f46e5]/[0.05] via-[#a855f7]/[0.05] to-[#ec4899]/[0.05] p-4")}>
          <Sparkles className="size-5 flex-none text-[#7c3aed]" aria-hidden="true" />
          <p className="m-0 min-w-0 flex-1 text-[13px]">
            <span className="font-semibold">{samples} sample product{samples === 1 ? "" : "s"}</span>{" "}
            <span className={muted}>from your theme show how your store looks. Buyers can see them too, so replace them with your own before you go live.</span>
          </p>
          {sureRemove ? (
            <span className="flex gap-2">
              <button type="button" className={cn(btnPrimary, "bg-destructive hover:bg-destructive/90")} disabled={sampling} onClick={removeSamples}>Yes, remove {samples}</button>
              <button type="button" className={btn} onClick={() => setSureRemove(false)}>Keep</button>
            </span>
          ) : (
            <button type="button" className={btn} disabled={sampling} onClick={() => setSureRemove(true)}>Remove all samples</button>
          )}
        </section>
      )}

      {error && <p role="alert" className="rounded-lg bg-[#fedad9] p-3 text-[13px] text-[#8e1f0b]">{error}</p>}
      <section className={card}>
        <div className="flex flex-wrap items-center gap-2 border-b border-black/5 p-2 dark:border-white/10">
          <Tabs value={tab} onChange={setTab} items={[["all", "All"], ["active", "Active"], ["archived", "Archived"]]} />
          <SearchBox value={q} onChange={setQ} placeholder="Search products, variants or SKU" />
          <label className="sr-only" htmlFor="p-cat">Collection</label>
          <select id="p-cat" value={cat} onChange={(e) => setCat(e.target.value)} className="min-h-8 max-w-[14rem] rounded-lg border border-black/10 bg-white px-2 text-[13px] dark:border-white/15 dark:bg-[#221a35]">
            <option value="all">All collections</option>
            {cats.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </div>
        {editing && (
          <BulkEditor
            products={(products ?? []).filter((p) => picked.has(p.id))}
            onClose={() => setEditing(false)}
            onSaved={() => {
              setEditing(false);
              setPicked(new Set());
              void reload();
            }}
          />
        )}
        {picked.size > 0 && (
          <div className="flex flex-wrap items-center gap-2 border-b border-black/5 bg-[#f8f6fb] px-3 py-2 text-[13px] dark:border-white/10 dark:bg-[#1d1530]">
            <span className="font-medium">{picked.size} selected</span>
            <button type="button" className={btnPrimary} disabled={busy} onClick={() => setEditing(true)}>Bulk edit</button>
            <button type="button" className={btn} disabled={busy} onClick={() => bulk("activate")}>Set as active</button>
            <button type="button" className={btn} disabled={busy} onClick={() => confirm(`Archive ${picked.size} products? They stop showing to buyers and the AI agent.`) && bulk("archive")}>Archive</button>
            <button
              type="button"
              className={btn}
              disabled={busy}
              onClick={() => {
                const c = prompt("Move to which collection?", cat !== "all" ? cat : "");
                if (c !== null) void bulk("category", { category: c });
              }}
            >
              Move to collection
            </button>
            <button type="button" className={cn("ml-auto", btn)} onClick={() => setPicked(new Set())}>Clear</button>
          </div>
        )}
        {!rows ? (
          <p className={cn("p-6 text-[13px]", muted)}>Loading…</p>
        ) : rows.length === 0 && (products?.length ?? 0) === 0 ? (
          <StoreEmpty
            icon={Tag}
            title="Add your first product"
            text="Add what you sell with photos, prices and options like size or colour. It shows on your online store, your catalogue link and in WhatsApp replies."
            action={{ label: "Add product", href: "/store/products/new" }}
            secondary={{ label: sampling ? "Adding samples…" : "Add sample products", onClick: addSamples, disabled: sampling }}
          />
        ) : rows.length === 0 ? (
          <div className="flex flex-col items-center gap-2 p-12 text-center">
            <Tag className="size-8 text-[#8a80a0]" aria-hidden="true" />
            <p className={cn("text-[13px]", muted)}>No products match. Try another search or filter.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px]">
              <thead className={thead}>
                <tr>
                  <th scope="col" className={cn(th, "w-10")}>
                    <input type="checkbox" aria-label="Select all shown" checked={allPicked} onChange={(e) => setPicked(e.target.checked ? new Set(shown.map((p) => p.id)) : new Set())} />
                  </th>
                  <th scope="col" className={th}>Product</th>
                  <th scope="col" className={th}>Status</th>
                  <th scope="col" className={th}>Inventory</th>
                  <th scope="col" className={th}>Collection</th>
                  <th scope="col" className={cn(th, "text-right")}>Price</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((p) => {
                  const stock = p.variants.reduce((s, v) => s + Number(v.qty), 0);
                  const on = picked.has(p.id);
                  return (
                    <tr key={p.id} onClick={() => router.push(`/store/products/${p.id}`)} className={cn("cursor-pointer", trow, on && "bg-[#f4f0f9] dark:bg-[#1d1530]")}>
                      <td className={td} onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          aria-label={`Select ${p.name}`}
                          checked={on}
                          onChange={(e) => {
                            const n = new Set(picked);
                            if (e.target.checked) n.add(p.id);
                            else n.delete(p.id);
                            setPicked(n);
                          }}
                        />
                      </td>
                      <th scope="row" className={cn(td, "text-left font-normal")}>
                        <span className="flex items-center gap-3">
                          <Thumb src={p.image_url} name={p.name} />
                          <Link href={`/store/products/${p.id}`} onClick={(e) => e.stopPropagation()} className="min-w-0 max-w-[28rem] truncate font-semibold hover:underline">{p.name}</Link>
                          {p.external_key?.startsWith("sample:") && <span className="flex-none rounded-full bg-[#f3e8ff] px-2 py-0.5 text-[11px] font-semibold text-[#7c3aed] dark:bg-[#2e1f4d] dark:text-[#c4b5fd]">Sample</span>}
                        </span>
                      </th>
                      <td className={td}><Pill tone={p.active ? "green" : "grey"}>{p.active ? "Active" : "Archived"}</Pill></td>
                      <td className={cn(td, stock <= 0 ? "text-[#8e1f0b] dark:text-[#ff8a7a]" : "")}>
                        {num(stock)} in stock{p.variants.length > 1 ? <span className={muted}> for {p.variants.length} variants</span> : null}
                      </td>
                      <td className={cn(td, muted)}>{p.category || "—"}</td>
                      <td className={cn(td, "text-right tabular-nums")}>{priceRange(p)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {rows.length > 500 && <p className={cn("border-t border-black/5 p-3 text-center text-[12px]", muted)}>Showing 500 of {rows.length}. Search or pick a collection to narrow it down.</p>}
          </div>
        )}
      </section>
    </StorePage>
  );
}

// ─── One product ────────────────────────────────────────────────────────

export function StoreProductPage({ id }: { id: string }) {
  const { products, reload } = useStoreData({ products: true });
  const p = products?.find((x) => x.id === id);
  const cats = useMemo(() => Array.from(new Set((products ?? []).map((x) => x.category).filter((c): c is string => !!c))).sort(), [products]);
  if (!products) return <StorePage title="Product" back="/store/products"><p className={cn("text-[13px]", muted)}>Loading…</p></StorePage>;
  if (!p) return <StorePage title="Product not found" back="/store/products"><p className={cn("text-[13px]", muted)}>It may have been deleted.</p></StorePage>;
  return <ProductForm key={`${p.id}-${p.variants.length}`} p={p} cats={cats} onChange={reload} />;
}

function ProductForm({ p, cats, onChange }: { p: Product; cats: string[]; onChange: () => void }) {
  const start = { name: p.name, category: p.category ?? "", description: p.description ?? "", image_url: p.image_url ?? "", sku: p.sku ?? "", unit: p.unit ?? "" };
  const [f, setF] = useState(start);
  const [saved, setSaved] = useState(start);
  const [busy, setBusy] = useState(false);
  const [sel, setSel] = useState<string | null>(p.variants[0]?.id ?? null);
  const [adding, setAdding] = useState(false);
  const [storeUrl, setStoreUrl] = useState<string | null>(null);
  const dirty = JSON.stringify(f) !== JSON.stringify(saved);
  const variants = [...p.variants].sort((a, b) => a.position - b.position);
  const v = variants.find((x) => x.id === sel) ?? variants[0] ?? null;

  useEffect(() => {
    fetch("/api/catalogue")
      .then((r) => r.json())
      .then((c) => c?.link?.token && setStoreUrl(`${window.location.origin}/c/${c.link.token}`))
      .catch(() => undefined);
  }, []);

  async function save() {
    setBusy(true);
    if (await storeSend(`/api/products/${p.id}`, f)) {
      toast.success("Product saved");
      setSaved(f);
      onChange();
    }
    setBusy(false);
  }
  async function setActive(active: boolean) {
    if (!active && !confirm(`Archive ${p.name}? It stops showing to buyers and the AI agent.`)) return;
    if (await storeSend(`/api/products/${p.id}`, { active })) {
      toast.success(active ? "Product is active" : "Product archived");
      onChange();
    }
  }

  return (
    <StorePage
      title={f.name || p.name}
      back="/store/products"
      wide
      actions={
        <>
          {storeUrl && p.active && (
            <a href={`${storeUrl}/products/${p.id}`} target="_blank" rel="noopener noreferrer" className={btn}>
              Preview <ExternalLink className="size-3.5" aria-hidden="true" />
            </a>
          )}
          {dirty && <button type="button" className={btn} onClick={() => setF(saved)}>Discard</button>}
          <button type="button" className={btnPrimary} disabled={!dirty || busy} onClick={save}>{busy ? "Saving…" : "Save"}</button>
        </>
      }
    >
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="flex min-w-0 flex-col gap-4">
          <section className={cn(card, "flex flex-col gap-3 p-4")}>
            <label className="flex flex-col gap-1 text-[13px] font-medium">Title<input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} className={inputCls} /></label>
            <label className="flex flex-col gap-1 text-[13px] font-medium">Description<textarea rows={6} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} className={cn(inputCls, "py-2")} /></label>
          </section>

          <section className={cn(card, "flex flex-col gap-3 p-4")}>
            <h2 className="text-[13px] font-semibold">Media</h2>
            <div className="flex flex-wrap items-start gap-3">
              {f.image_url ? (
                // eslint-disable-next-line @next/next/no-img-element -- product photos come from many hosts
                <img src={f.image_url} alt="" className="size-28 rounded-lg border border-black/10 object-cover" />
              ) : (
                <span className="flex size-28 items-center justify-center rounded-lg border border-dashed border-black/20 text-[#8a80a0]"><ImageOff className="size-6" aria-label="No photo" /></span>
              )}
              <label className="flex min-w-[16rem] flex-1 flex-col gap-1 text-[13px] font-medium">
                Photo link
                <input value={f.image_url} onChange={(e) => setF({ ...f, image_url: e.target.value })} placeholder="https://…" className={inputCls} />
                <span className={cn("text-[12px] font-normal", muted)}>Paste an https:// image link. Photos from your marketplaces fill in by themselves.</span>
              </label>
            </div>
          </section>

          <section className={card}>
            <div className="flex items-center justify-between border-b border-black/5 px-4 py-3 dark:border-white/10">
              <h2 className="text-[13px] font-semibold">Variants{p.option_name ? ` · ${p.option_name}` : ""}</h2>
              <button type="button" className={btn} onClick={() => setAdding((a) => !a)}><Plus className="size-3.5" aria-hidden="true" /> Add variants</button>
            </div>
            {adding && <div className="border-b border-black/5 p-4 dark:border-white/10"><AddOptions productId={p.id} optionName={p.option_name ?? "Option"} onDone={() => { setAdding(false); onChange(); }} /></div>}
            {v ? (
              <div className="grid md:grid-cols-[230px_minmax(0,1fr)]">
                <ul className="max-h-[460px] overflow-y-auto border-b border-black/5 p-2 dark:border-white/10 md:border-b-0 md:border-r" aria-label="Variants">
                  {variants.map((x) => (
                    <li key={x.id}>
                      <button type="button" onClick={() => setSel(x.id)} aria-current={x.id === v.id} className={cn("flex w-full items-center gap-2 rounded-lg p-2 text-left", x.id === v.id ? "bg-[#f4f0f9] dark:bg-[#221a35]" : "hover:bg-[#f8f6fb] dark:hover:bg-[#1d1530]")}>
                        <Thumb src={p.image_url} name={p.name} size={32} />
                        <span className="min-w-0">
                          <span className="block truncate text-[13px] font-medium">{x.name}</span>
                          <span className={cn("block text-[12px]", muted)}>{x.price !== null ? money(Number(x.price), p.price_currency) : "No price"} · {num(x.qty)} available</span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
                <VariantEditor key={v.id} v={v} p={p} onChange={onChange} />
              </div>
            ) : (
              <p className={cn("p-4 text-[13px]", muted)}>No variants yet.</p>
            )}
          </section>

          <section className={cn(card, "flex flex-col gap-2 p-4")}>
            <h2 className="text-[13px] font-semibold">Search engine listing</h2>
            <div className="rounded-lg bg-[#f8f6fb] p-3 dark:bg-[#1d1530]">
              <div className="text-[15px] text-[#1a0dab] dark:text-[#8ab4f8]">{f.name}</div>
              <div className="truncate text-[12px] text-[#006621] dark:text-[#7cc98a]">{storeUrl ? `${storeUrl}/products/${p.id}` : ""}</div>
              <p className={cn("mt-1 line-clamp-2 text-[13px]", muted)}>{f.description || "Add a description so buyers find this in search."}</p>
            </div>
          </section>
        </div>

        <aside className="flex flex-col gap-4">
          <section className={cn(card, "flex flex-col gap-2 p-4")}>
            <h2 className="text-[13px] font-semibold">Status</h2>
            <select value={p.active ? "active" : "archived"} onChange={(e) => setActive(e.target.value === "active")} className={inputCls} aria-label="Status">
              <option value="active">Active</option>
              <option value="archived">Archived</option>
            </select>
            <p className={cn("text-[12px]", muted)}>{p.active ? "On your online store, catalogue link and the AI agent's price list." : "Hidden from buyers and the AI agent. History is kept."}</p>
          </section>
          <section className={cn(card, "flex flex-col gap-3 p-4")}>
            <h2 className="text-[13px] font-semibold">Product organisation</h2>
            <label className="flex flex-col gap-1 text-[13px] font-medium">
              Collection
              <input list="store-cats" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} className={inputCls} placeholder="e.g. T-shirts" />
              <datalist id="store-cats">{cats.map((c) => <option key={c} value={c} />)}</datalist>
            </label>
            <label className="flex flex-col gap-1 text-[13px] font-medium">SKU<input value={f.sku} onChange={(e) => setF({ ...f, sku: e.target.value })} className={inputCls} /></label>
            <label className="flex flex-col gap-1 text-[13px] font-medium">Unit<input value={f.unit} onChange={(e) => setF({ ...f, unit: e.target.value })} className={inputCls} placeholder="piece" /></label>
          </section>
          <section className={cn(card, "flex flex-col gap-1 p-4 text-[13px]")}>
            <h2 className="font-semibold">Inventory</h2>
            <p>{num(p.variants.reduce((s, x) => s + Number(x.qty), 0))} in stock across {p.variants.length} variant{p.variants.length === 1 ? "" : "s"}</p>
            <Link href={`/store/inventory?q=${encodeURIComponent(p.name)}`} className="mt-1 font-medium text-[#5b3df0] hover:underline dark:text-[#7aa7ff]">Open in inventory</Link>
          </section>
        </aside>
      </div>
    </StorePage>
  );
}

function VariantEditor({ v, p, onChange }: { v: Variant; p: Product; onChange: () => void }) {
  const [price, setPrice] = useState(v.price === null ? "" : String(v.price));
  const [sku, setSku] = useState(v.sku ?? "");
  const [low, setLow] = useState(String(Number(v.low_stock_at)));
  const [moving, setMoving] = useState(false);
  const dirty = price !== (v.price === null ? "" : String(v.price)) || sku !== (v.sku ?? "") || low !== String(Number(v.low_stock_at));
  async function save() {
    if (await storeSend(`/api/variants/${v.id}`, { price: price === "" ? null : Number(price), sku, low_stock_at: Number(low) || 0 })) {
      toast.success("Variant saved");
      onChange();
    }
  }
  return (
    <div className="flex flex-col gap-4 p-4">
      <div className="text-[14px] font-semibold">{v.name}</div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-[13px] font-medium">Price ({p.price_currency})<input inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} className={inputCls} /></label>
        <label className="flex flex-col gap-1 text-[13px] font-medium">
          Cost per item ({p.cost_currency})
          <input value={Number(v.avg_cost) ? String(v.avg_cost) : "—"} readOnly className={cn(inputCls, "bg-[#f8f6fb] dark:bg-[#1d1530]")} aria-describedby={`cost-${v.id}`} />
          <span id={`cost-${v.id}`} className={cn("text-[12px] font-normal", muted)}>Average of what you paid, from stock received.</span>
        </label>
        <label className="flex flex-col gap-1 text-[13px] font-medium">SKU<input value={sku} onChange={(e) => setSku(e.target.value)} className={inputCls} /></label>
        <label className="flex flex-col gap-1 text-[13px] font-medium">Low-stock alert at<input inputMode="decimal" value={low} onChange={(e) => setLow(e.target.value)} className={inputCls} /></label>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-black/10 p-3 dark:border-white/10">
        <div className="text-[13px]">
          <span className="font-medium">Available</span>{" "}
          <span className={cn("ml-1 text-lg font-semibold tabular-nums", isLow(v) && Number(v.low_stock_at) > 0 && "text-[#8e1f0b] dark:text-[#ff8a7a]")}>{num(v.qty)}</span> <span className={muted}>{p.unit}</span>
        </div>
        <button type="button" className={btn} onClick={() => setMoving((m) => !m)} aria-expanded={moving}>Adjust stock</button>
      </div>
      {moving && <MoveForm variant={v} costCurrency={p.cost_currency} onDone={() => { setMoving(false); onChange(); }} />}
      <div><button type="button" className={btnPrimary} disabled={!dirty} onClick={save}>Save variant</button></div>
    </div>
  );
}

export function StoreNewProduct() {
  const router = useRouter();
  return (
    <StorePage title="Add product" back="/store/products" narrow>
      <section className={cn(card, "p-4")}>
        <NewProduct onDone={() => router.push("/store/products")} />
      </section>
    </StorePage>
  );
}

// ─── Inventory ─────────────────────────────────────────────────────────

export function StoreInventory() {
  const sp = useSearchParams();
  const { products, reload } = useStoreData({ products: true });
  const { defaultCurrency } = useAuth();
  const [q, setQ] = useState(sp.get("q") ?? "");
  const [tab, setTab] = useState<"all" | "low" | "out">(sp.get("view") === "low" ? "low" : "all");
  const [moving, setMoving] = useState<string | null>(null);
  const rows = useMemo(() => {
    if (!products) return null;
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    return products
      .filter((p) => p.active)
      .flatMap((p) => p.variants.map((v) => ({ p, v })))
      .filter(({ v }) => (tab === "low" ? Number(v.low_stock_at) > 0 && isLow(v) : tab === "out" ? Number(v.qty) <= 0 : true))
      .filter(({ p, v }) => words.every((w) => `${p.name} ${v.name} ${v.sku ?? ""} ${p.category ?? ""}`.toLowerCase().includes(w)));
  }, [products, q, tab]);
  const value = useMemo(() => (products ?? []).reduce((s, p) => s + p.variants.reduce((t, v) => t + Math.max(0, Number(v.qty)) * Number(v.avg_cost), 0), 0), [products]);

  return (
    <StorePage
      title="Inventory"
      sub={products ? `Stock value at cost: ${money(value, products[0]?.cost_currency || defaultCurrency)}. Click a number to receive, sell, count or write off stock.` : undefined}
      wide
      actions={
        <button type="button" className={btn} disabled={!rows} onClick={() => download("inventory.csv", csv([["Product", "Variant", "SKU", "Available", "Alert at", "Avg cost"], ...(rows ?? []).map(({ p, v }) => [p.name, v.name, v.sku ?? "", Number(v.qty), Number(v.low_stock_at), Number(v.avg_cost)])]))}>
          <Download className="size-4" aria-hidden="true" /> Export
        </button>
      }
    >
      <section className={card}>
        <div className="flex flex-wrap items-center gap-2 border-b border-black/5 p-2 dark:border-white/10">
          <Tabs value={tab} onChange={setTab} items={[["all", "All"], ["low", "Low stock"], ["out", "Out of stock"]]} />
          <SearchBox value={q} onChange={setQ} placeholder="Search product, variant or SKU" />
        </div>
        {!rows ? (
          <p className={cn("p-6 text-[13px]", muted)}>Loading…</p>
        ) : rows.length === 0 ? (
          <p className={cn("p-10 text-center text-[13px]", muted)}>Nothing here.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px]">
              <thead className={thead}>
                <tr>
                  <th scope="col" className={th}>Product</th>
                  <th scope="col" className={th}>SKU</th>
                  <th scope="col" className={cn(th, "text-right")}>Alert at</th>
                  <th scope="col" className={cn(th, "text-right")}>Cost</th>
                  <th scope="col" className={cn(th, "text-right")}>Available</th>
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, 800).flatMap(({ p, v }) => {
                  const low = Number(v.low_stock_at) > 0 && isLow(v);
                  const main = (
                    <tr key={v.id} className={trow}>
                      <th scope="row" className={cn(td, "text-left font-normal")}>
                        <span className="flex items-center gap-3">
                          <Thumb src={p.image_url} name={p.name} />
                          <span className="min-w-0">
                            <Link href={`/store/products/${p.id}`} className="block max-w-[26rem] truncate font-semibold hover:underline">{p.name}</Link>
                            {v.name !== "Default" && <span className="mt-0.5 inline-block rounded bg-[#ebe5f3] px-1.5 text-[11px] dark:bg-[#333]">{v.name}</span>}
                          </span>
                        </span>
                      </th>
                      <td className={cn(td, muted)}>{v.sku || "No SKU"}</td>
                      <td className={cn(td, "text-right tabular-nums", muted)}>{Number(v.low_stock_at) > 0 ? num(v.low_stock_at) : "—"}</td>
                      <td className={cn(td, "text-right tabular-nums", muted)}>{Number(v.avg_cost) ? money(Number(v.avg_cost), p.cost_currency) : "—"}</td>
                      <td className={cn(td, "text-right")}>
                        <button type="button" onClick={() => setMoving(moving === v.id ? null : v.id)} aria-expanded={moving === v.id} aria-label={`Change stock for ${p.name} ${v.name}, now ${num(v.qty)}`} className={cn("min-h-8 min-w-14 rounded-lg border border-black/10 px-2 text-right font-semibold tabular-nums hover:bg-white dark:border-white/15 dark:hover:bg-[#333]", low && "text-[#8e1f0b] dark:text-[#ff8a7a]")}>
                          {num(v.qty)}
                        </button>
                      </td>
                    </tr>
                  );
                  return moving === v.id
                    ? [
                        main,
                        <tr key={`${v.id}-move`}>
                          <td colSpan={5} className="bg-[#f8f6fb] p-3 dark:bg-[#1d1530]">
                            <MoveForm variant={v} costCurrency={p.cost_currency} onDone={() => { setMoving(null); void reload(); }} />
                          </td>
                        </tr>,
                      ]
                    : [main];
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </StorePage>
  );
}

// ─── Collections ───────────────────────────────────────────────────────

export function StoreCollections() {
  const { products, reload } = useStoreData({ products: true });
  const [q, setQ] = useState("");
  const list = useMemo(() => {
    if (!products) return null;
    const m = new Map<string, { name: string; count: number; image: string | null; active: number }>();
    for (const p of products) {
      const k = p.category || "";
      const c = m.get(k) ?? { name: k, count: 0, image: null, active: 0 };
      c.count++;
      if (p.active) c.active++;
      if (!c.image && p.image_url) c.image = p.image_url;
      m.set(k, c);
    }
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    return [...m.values()].filter((c) => words.every((w) => (c.name || "uncategorised").toLowerCase().includes(w))).sort((a, b) => b.count - a.count);
  }, [products, q]);

  async function rename(from: string) {
    const to = prompt(`Rename the collection "${from}" to:`, from);
    if (!to || to.trim() === from) return;
    const d = await storeSend("/api/products/bulk", { action: "rename_category", from, to }, "POST");
    if (d) {
      toast.success(`${d.changed} products moved to ${to.trim()}`);
      void reload();
    }
  }

  return (
    <StorePage title="Collections" sub="Groups of products buyers browse on your store. Set a product's collection on its page, or move many at once from Products." wide>
      <section className={card}>
        <div className="border-b border-black/5 p-2 dark:border-white/10"><SearchBox value={q} onChange={setQ} placeholder="Search collections" /></div>
        {!list ? (
          <p className={cn("p-6 text-[13px]", muted)}>Loading…</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px]">
              <thead className={thead}>
                <tr>
                  <th scope="col" className={th}>Title</th>
                  <th scope="col" className={cn(th, "text-right")}>Products</th>
                  <th scope="col" className={cn(th, "text-right")}>For sale</th>
                  <th scope="col" className={th}><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {list.map((c) => (
                  <tr key={c.name || "none"} className={trow}>
                    <th scope="row" className={cn(td, "text-left font-normal")}>
                      <Link href={`/store/products?collection=${encodeURIComponent(c.name || "Uncategorised")}`} className="flex items-center gap-3 font-semibold hover:underline">
                        <Thumb src={c.image} name={c.name || "?"} />
                        {c.name || <span className={muted}>Uncategorised</span>}
                      </Link>
                    </th>
                    <td className={cn(td, "text-right tabular-nums")}>{c.count}</td>
                    <td className={cn(td, "text-right tabular-nums")}>{c.active}</td>
                    <td className={cn(td, "text-right")}>{c.name && <button type="button" className={btn} onClick={() => rename(c.name)}>Rename</button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </StorePage>
  );
}
