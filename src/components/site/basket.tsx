"use client";

// Quote basket for the public storefront. Buyers pick bundles (by length)
// and catalog items, then send the list to the business on WhatsApp,
// where the sales bot prices it and sends the invoice. No payment here.

import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { basketMessage } from "@/lib/site/config";

export interface PriceRow {
  code: string;
  label: string;
  prices: Record<number, number>;
  photo?: string | null;
}
export interface CatalogProduct {
  id: string;
  name: string;
  image: string | null;
  url: string | null;
  options: { id: string; name: string; price: number }[];
}
interface Line {
  key: string;
  label: string;
  length?: number;
  qty: number;
  unit: number;
}
interface Basket {
  lines: Line[];
  add: (l: Omit<Line, "qty">, qty?: number) => void;
  remove: (key: string) => void;
}

const Ctx = createContext<Basket | null>(null);
const useBasket = () => {
  const b = useContext(Ctx);
  if (!b) throw new Error("Basket missing");
  return b;
};

export function BasketProvider({ children, whatsapp, accent, accentText, contained = false }: { children: ReactNode; whatsapp: string | null; accent: string; accentText: string; contained?: boolean }) {
  const [lines, setLines] = useState<Line[]>([]);
  const value = useMemo<Basket>(
    () => ({
      lines,
      add: (l, qty = 1) =>
        setLines((cur) => {
          const i = cur.findIndex((x) => x.key === l.key);
          if (i === -1) return [...cur, { ...l, qty }];
          const next = [...cur];
          next[i] = { ...next[i], qty: Math.min(999, next[i].qty + qty) };
          return next;
        }),
      remove: (key) => setLines((cur) => cur.filter((x) => x.key !== key)),
    }),
    [lines],
  );
  const count = lines.reduce((s, l) => s + l.qty, 0);
  const total = lines.reduce((s, l) => s + l.qty * l.unit, 0);
  const href = whatsapp ? `https://wa.me/${whatsapp}?text=${encodeURIComponent(basketMessage(lines))}` : null;
  return (
    <Ctx.Provider value={value}>
      {children}
      {count > 0 && (
        <div className={`${contained ? "sticky" : "fixed"} inset-x-3 bottom-3 z-50 mx-auto flex max-w-xl flex-col gap-2 rounded-2xl bg-white p-3 text-[#1b1722] shadow-2xl ring-1 ring-black/10`}>
          <ul className="max-h-40 space-y-1 overflow-y-auto text-sm">
            {lines.map((l) => (
              <li key={l.key} className="flex items-center justify-between gap-2">
                <span>
                  {l.qty} × {l.label}
                  {l.length ? ` ${l.length}"` : ""}
                </span>
                <button type="button" onClick={() => value.remove(l.key)} className="min-h-[32px] rounded-lg px-2 text-xs text-[#6b6474] underline">
                  Remove
                </button>
              </li>
            ))}
          </ul>
          <div className="flex items-center justify-between gap-3">
            <div className="flex flex-col">
              <span className="text-xs text-[#6b6474]">{count} items · before shipping</span>
              <span className="text-lg font-semibold">${total.toFixed(2)}</span>
            </div>
            {href ? (
              <a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[44px] items-center rounded-xl bg-[#25D366] px-4 text-sm font-semibold text-[#062b14]">
                Send order on WhatsApp
              </a>
            ) : (
              <span className="text-xs" style={{ color: accent }}>
                Add your WhatsApp number in settings
              </span>
            )}
          </div>
          <span className="sr-only" style={{ color: accentText }} />
        </div>
      )}
    </Ctx.Provider>
  );
}

const LENGTH_ORDER = (p: Record<number, number>) =>
  Object.keys(p)
    .map(Number)
    .filter((l) => p[l] > 0)
    .sort((a, b) => a - b);

export function PriceList({ rows, dense }: { rows: PriceRow[]; dense: boolean }) {
  const { add } = useBasket();
  const [picked, setPicked] = useState<Record<string, number>>({});
  if (dense) {
    const lengths = Array.from(new Set(rows.flatMap((r) => LENGTH_ORDER(r.prices)))).sort((a, b) => a - b);
    return (
      <div className="overflow-x-auto rounded-[var(--radius)] border border-[var(--border)]">
        <table className="w-full min-w-[760px] text-sm">
          <thead>
            <tr className="border-b border-[var(--border)] bg-[var(--surface)] text-left text-xs text-[var(--muted)]">
              <th className="p-2">Product (100 g)</th>
              {lengths.map((l) => (
                <th key={l} className="p-2 text-right">{l}&quot;</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.code} className="border-b border-[var(--border)] last:border-0">
                <td className="p-2 font-medium">{r.label}</td>
                {lengths.map((l) => (
                  <td key={l} className="p-1 text-right">
                    {r.prices[l] ? (
                      <button type="button" onClick={() => add({ key: `${r.code}:${l}`, label: r.label, length: l, unit: r.prices[l] })} className="min-h-[36px] rounded-md px-2 tabular-nums hover:bg-[var(--surface)]" aria-label={`Add ${r.label} ${l} inch`}>
                        ${r.prices[l]}
                      </button>
                    ) : (
                      "–"
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <p className="p-2 text-xs text-[var(--muted)]">Tap a price to add it to your order.</p>
      </div>
    );
  }
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {rows.map((r) => {
        const lengths = LENGTH_ORDER(r.prices);
        const len = picked[r.code] ?? lengths[Math.floor(lengths.length / 2)];
        return (
          <div key={r.code} className="flex flex-col gap-3 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-4">
            <div className="flex items-center gap-3">
              {r.photo && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={r.photo} alt="" className="size-14 flex-none rounded-xl object-cover" loading="lazy" />
              )}
              <div className="flex flex-col">
                <span className="font-semibold">{r.label}</span>
                <span className="text-sm text-[var(--muted)]">
                  {len}&quot; · <span className="font-semibold text-[var(--text)]">${r.prices[len]}</span> per 100 g
                </span>
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label={`${r.label} length`}>
              {lengths.map((l) => (
                <button key={l} type="button" onClick={() => setPicked({ ...picked, [r.code]: l })} className={`min-h-[36px] min-w-[44px] rounded-full border px-2 text-xs ${l === len ? "border-[var(--text)] bg-[var(--text)] text-[var(--bg)]" : "border-[var(--border)]"}`}>
                  {l}&quot;
                </button>
              ))}
            </div>
            <button type="button" onClick={() => add({ key: `${r.code}:${len}`, label: r.label, length: len, unit: r.prices[len] })} className="min-h-[44px] rounded-xl text-sm font-semibold" style={{ background: "var(--accent)", color: "var(--accent-text)" }}>
              Add to order
            </button>
          </div>
        );
      })}
    </div>
  );
}

export function ProductGrid({ products }: { products: CatalogProduct[] }) {
  const { add } = useBasket();
  const [picked, setPicked] = useState<Record<string, string>>({});
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
      {products.map((p) => {
        const opt = p.options.find((o) => o.id === picked[p.id]) ?? p.options[0];
        const min = Math.min(...p.options.map((o) => o.price));
        return (
          <div key={p.id} className="flex flex-col overflow-hidden rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)]">
            {p.image ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={p.image} alt={p.name} className="aspect-square w-full object-cover" loading="lazy" />
            ) : (
              <div className="aspect-square w-full" style={{ background: "var(--gradient)" }} />
            )}
            <div className="flex flex-1 flex-col gap-2 p-3">
              <span className="text-sm font-semibold leading-snug">{p.name}</span>
              <span className="text-xs text-[var(--muted)]">from ${min}</span>
              {p.options.length > 1 && (
                <select aria-label={`${p.name} option`} value={opt.id} onChange={(e) => setPicked({ ...picked, [p.id]: e.target.value })} className="min-h-[40px] rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 text-xs text-[var(--text)]">
                  {p.options.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name} · ${o.price}
                    </option>
                  ))}
                </select>
              )}
              <button type="button" onClick={() => add({ key: `cat:${opt.id}`, label: `${p.name} (${opt.name})`, unit: opt.price })} className="mt-auto min-h-[44px] rounded-xl border text-sm font-semibold" style={{ borderColor: "var(--text)" }}>
                Add to order
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
