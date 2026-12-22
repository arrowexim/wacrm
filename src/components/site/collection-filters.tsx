"use client";

// Filters and sort for a product grid: facets come from the products
// (lengths, textures, colours, sizes), plus in-stock, price and sort. The
// choice lives in the address (?length=18"&sort=price-asc) so a filtered
// list can be shared. Two looks: a bar of dropdowns over the grid, or a
// sidebar beside it; on phones both open as a panel.

import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import type { StoreProduct } from "@/lib/site/data";
import { activeCount, applyFilters, lowestPrice, priceBands, buildFacets, EMPTY_FILTERS, FACET_KEYS, filtersToSearch, parseFilters, SORTS, type Facet, type FacetKey, type FilterState, type SortKey } from "@/lib/site/facets";
import type { Tr } from "@/lib/site/markets";

const box: CSSProperties = { border: "1px solid var(--border)", borderRadius: "var(--btn-radius)", color: "var(--text)", background: "var(--bg)" };
const on: CSSProperties = { background: "var(--btn)", color: "var(--btn-text)", borderRadius: "var(--btn-radius)", border: "1px solid var(--btn)" };

export function CollectionFilters({
  products,
  t,
  money,
  layout = "Bar",
  sync = true,
  children,
}: {
  products: StoreProduct[];
  t: Tr;
  money: (usd: number) => string;
  layout?: "Bar" | "Sidebar";
  /** Keep the choice in the page address (off in the editor). */
  sync?: boolean;
  children: (list: StoreProduct[]) => ReactNode;
}) {
  const [f, setF] = useState<FilterState>(EMPTY_FILTERS);
  const [panel, setPanel] = useState(false);
  const facets = useMemo(() => buildFacets(products), [products]);
  const list = useMemo(() => applyFilters(products, f), [products, f]);

  useEffect(() => {
    if (!sync) return;
    // Read once from the address after the page loads.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setF(parseFilters(window.location.search));
  }, [sync]);

  const update = (next: FilterState) => {
    setF(next);
    if (sync) window.history.replaceState(null, "", `${window.location.pathname}${filtersToSearch(window.location.search, next)}${window.location.hash}`);
  };
  const toggle = (k: FacetKey, v: string) => {
    const cur = f.picked[k] ?? [];
    update({ ...f, picked: { ...f.picked, [k]: cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v] } });
  };
  const n = activeCount(f);
  const clear = () => update({ ...EMPTY_FILTERS, sort: f.sort });

  const sortBox = (
    <label className="flex items-center gap-2 text-sm">
      <span className="sr-only @3xl:not-sr-only opacity-70">{t("Sort by")}</span>
      <select value={f.sort} onChange={(e) => update({ ...f, sort: e.target.value as SortKey })} className="min-h-10 px-2 text-sm" style={box} aria-label={t("Sort by")}>
        {SORTS.map((s) => <option key={s.key} value={s.key}>{t(s.label)}</option>)}
      </select>
    </label>
  );

  const groups = (stacked: boolean) => (
    <>
      {facets.map((fc) => <FacetGroup key={fc.key} fc={fc} picked={f.picked[fc.key] ?? []} toggle={toggle} t={t} stacked={stacked} />)}
      <Group label={t("Availability")} count={f.inStock ? 1 : 0} stacked={stacked}>
        <label className="flex min-h-9 cursor-pointer items-center gap-2 text-sm">
          <input type="checkbox" checked={f.inStock} onChange={(e) => update({ ...f, inStock: e.target.checked })} />
          {t("In stock only")}
        </label>
      </Group>
      <Group label={t("Price")} count={f.min !== null || f.max !== null ? 1 : 0} stacked={stacked}>
        <PriceBox f={f} update={update} t={t} money={money} products={products} />
      </Group>
    </>
  );

  const chips = n > 0 && (
    <div className="flex flex-wrap items-center gap-2">
      {FACET_KEYS.flatMap((k) => (f.picked[k] ?? []).map((v) => (
        <button key={`${k}${v}`} type="button" onClick={() => toggle(k, v)} className="inline-flex min-h-8 items-center gap-1 px-3 text-xs" style={box} aria-label={`${t("Remove")} ${v}`}>
          {v} <span aria-hidden>×</span>
        </button>
      )))}
      {f.inStock && <button type="button" onClick={() => update({ ...f, inStock: false })} className="inline-flex min-h-8 items-center gap-1 px-3 text-xs" style={box}>{t("In stock only")} <span aria-hidden>×</span></button>}
      {(f.min !== null || f.max !== null) && (
        <button type="button" onClick={() => update({ ...f, min: null, max: null })} className="inline-flex min-h-8 items-center gap-1 px-3 text-xs" style={box}>
          {f.min === null ? `${t("Under")} ${money(f.max ?? 0)}` : f.max === null ? `${money(f.min)} ${t("and up")}` : `${money(f.min)} – ${money(f.max)}`} <span aria-hidden>×</span>
        </button>
      )}
      <button type="button" onClick={clear} className="min-h-8 px-2 text-xs underline" style={{ color: "var(--text)", background: "none" }}>{t("Clear all")}</button>
    </div>
  );

  const countText = `${list.length} ${list.length === 1 ? t("product") : t("products")}`;
  const mobileButton = (
    <button type="button" onClick={() => setPanel(true)} className="inline-flex min-h-10 items-center gap-2 px-4 text-sm font-semibold @3xl:hidden" style={n ? on : box} aria-haspopup="dialog">
      <FilterIcon /> {t("Filters")}{n ? ` (${n})` : ""}
    </button>
  );

  return (
    <div className="flex flex-col gap-5" data-ob-filters>
      {layout === "Bar" ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-sm opacity-70" aria-live="polite">{countText}</span>
          <div className="flex flex-wrap items-center gap-2">
            {mobileButton}
            <div className="hidden flex-wrap items-center gap-2 @3xl:flex">{groups(false)}</div>
            {sortBox}
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-sm opacity-70" aria-live="polite">{countText}</span>
          <div className="flex items-center gap-2">{mobileButton}{sortBox}</div>
        </div>
      )}
      {chips}
      {layout === "Sidebar" ? (
        <div className="grid gap-8 @3xl:grid-cols-[220px_minmax(0,1fr)]">
          <aside className="hidden flex-col gap-1 @3xl:flex" aria-label={t("Filters")}>{groups(true)}</aside>
          <div>{list.length ? children(list) : <Empty t={t} clear={clear} />}</div>
        </div>
      ) : list.length ? children(list) : <Empty t={t} clear={clear} />}
      {panel && (
        <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label={t("Filters")}>
          <button type="button" className="absolute inset-0" style={{ background: "rgba(0,0,0,.45)" }} onClick={() => setPanel(false)} aria-label={t("Close")} />
          <div className="relative flex h-full w-[86%] max-w-sm flex-col" style={{ background: "var(--bg)", color: "var(--text)" }}>
            <div className="flex items-center justify-between p-4" style={{ borderBottom: "1px solid var(--border)" }}>
              <strong>{t("Filters")}</strong>
              <button type="button" onClick={() => setPanel(false)} className="min-h-10 px-3 text-xl" style={{ background: "none", color: "var(--text)" }} aria-label={t("Close")}>×</button>
            </div>
            <div className="flex-1 overflow-y-auto p-4">{groups(true)}</div>
            <div className="flex gap-2 p-4" style={{ borderTop: "1px solid var(--border)" }}>
              <button type="button" onClick={clear} className="min-h-11 flex-1 text-sm" style={box}>{t("Clear all")}</button>
              <button type="button" onClick={() => setPanel(false)} className="min-h-11 flex-1 text-sm font-semibold" style={on}>{t("Show")} {list.length}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Empty({ t, clear }: { t: Tr; clear: () => void }) {
  return (
    <div className="flex flex-col items-start gap-3 py-6">
      <p className="m-0 text-sm opacity-70">{t("No products match these filters.")}</p>
      <button type="button" onClick={clear} className="min-h-10 px-4 text-sm font-semibold" style={on}>{t("Clear all")}</button>
    </div>
  );
}

/** A facet: a dropdown in the bar, an open list in the sidebar and phone panel. */
function Group({ label, count, stacked, children }: { label: string; count: number; stacked: boolean; children: ReactNode }) {
  if (stacked) {
    return (
      <details open className="py-2" style={{ borderBottom: "1px solid var(--border)" }}>
        <summary className="flex min-h-10 cursor-pointer list-none items-center justify-between text-sm font-semibold">
          <span>{label}{count ? ` (${count})` : ""}</span><span aria-hidden className="opacity-60">⌄</span>
        </summary>
        <div className="flex flex-col pt-1">{children}</div>
      </details>
    );
  }
  return (
    <details className="relative" onToggle={(e) => {
      // One dropdown open at a time.
      const el = e.currentTarget;
      if (el.open) el.parentElement?.querySelectorAll("details[open]").forEach((d) => { if (d !== el) d.removeAttribute("open"); });
    }}>
      <summary className="inline-flex min-h-10 cursor-pointer list-none items-center gap-2 px-3 text-sm" style={count ? on : box}>
        {label}{count ? ` (${count})` : ""} <span aria-hidden className="text-xs opacity-70">▾</span>
      </summary>
      <div className="absolute right-0 z-30 mt-2 flex max-h-80 min-w-56 flex-col overflow-y-auto p-3 shadow-lg" style={{ background: "var(--bg)", border: "1px solid var(--border)", borderRadius: "var(--radius)" }}>
        {children}
      </div>
    </details>
  );
}

function FacetGroup({ fc, picked, toggle, t, stacked }: { fc: Facet; picked: string[]; toggle: (k: FacetKey, v: string) => void; t: Tr; stacked: boolean }) {
  const pills = fc.key === "length" || fc.key === "size";
  return (
    <Group label={t(fc.label)} count={picked.length} stacked={stacked}>
      {pills ? (
        <div className="flex flex-wrap gap-2 py-1">
          {fc.values.map((v) => (
            <button key={v.value} type="button" onClick={() => toggle(fc.key, v.value)} aria-pressed={picked.includes(v.value)} className="min-h-9 min-w-12 px-2 text-sm" style={picked.includes(v.value) ? on : box}>
              {v.value}
            </button>
          ))}
        </div>
      ) : (
        fc.values.map((v) => (
          <label key={v.value} className="flex min-h-9 cursor-pointer items-center gap-2 text-sm">
            <input type="checkbox" checked={picked.includes(v.value)} onChange={() => toggle(fc.key, v.value)} />
            {fc.key === "colour" && <Swatch name={v.value} />}
            <span className="flex-1">{t(v.value)}</span>
            <span className="text-xs opacity-60">{v.count}</span>
          </label>
        ))
      )}
    </Group>
  );
}

const SWATCH: Record<string, string> = {
  "Natural black (1B)": "#1c1714", "Jet black": "#050505", Black: "#111", "613 Blonde": "#ecd8a4", Blonde: "#e3c37e", Honey: "#b57a3c",
  Grey: "#a3a3a3", Brown: "#6b4426", Burgundy: "#6d1f2c", White: "#fff", Red: "#c62828", Pink: "#ec8fb1", Blue: "#2a5db0",
  Green: "#3f7d4e", Gold: "#c9a24a", "Rose gold": "#d4a08b", Beige: "#e6d3b8",
};
function Swatch({ name }: { name: string }) {
  return <span aria-hidden className="inline-block h-4 w-4 shrink-0 rounded-full" style={{ background: SWATCH[name] ?? "var(--border)", border: "1px solid var(--border)" }} />;
}

function PriceBox({ f, update, t, money, products }: { f: FilterState; update: (f: FilterState) => void; t: Tr; money: (usd: number) => string; products: StoreProduct[] }) {
  // Price bands from the products' own prices, shown in the buyer's currency.
  const bands = priceBands(products.map(lowestPrice).filter((x) => x > 0));
  return (
    <div className="flex flex-col py-1">
      {bands.map(([lo, hi]) => {
        const picked = f.min === lo && f.max === hi;
        return (
          <label key={`${lo}-${hi}`} className="flex min-h-9 cursor-pointer items-center gap-2 text-sm">
            <input type="radio" name="ob-price" checked={picked} onChange={() => update({ ...f, min: lo, max: hi })} />
            {lo === null ? `${t("Under")} ${money(hi ?? 0)}` : hi === null ? `${money(lo)} ${t("and up")}` : `${money(lo)} – ${money(hi)}`}
          </label>
        );
      })}
      {(f.min !== null || f.max !== null) && <button type="button" onClick={() => update({ ...f, min: null, max: null })} className="mt-1 self-start text-xs underline" style={{ background: "none", color: "var(--text)" }}>{t("Any price")}</button>}
    </div>
  );
}

function FilterIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <path d="M4 6h16M7 12h10M10 18h4" strokeLinecap="round" />
    </svg>
  );
}
