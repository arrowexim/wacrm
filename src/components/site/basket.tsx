"use client";

// Basket for the public storefront. Buyers pick bundles (by length) and
// catalog items, then either pay on the store with PayPal (when the
// business turned checkout on) or send the list on WhatsApp, where the
// sales bot prices it and sends an invoice.

import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { CheckoutPanel } from "./checkout";
import { basketMessage } from "@/lib/site/config";
import type { PriceRow } from "@/lib/site/data";
import { useStoreI18n } from "./i18n";

export type { PriceRow }
interface Line {
  key: string;
  label: string;
  length?: number;
  qty: number;
  unit: number;
  /** Most that can be ordered (counted stock). */
  max?: number;
}
interface Basket {
  lines: Line[];
  add: (l: Omit<Line, "qty">, qty?: number) => void;
  remove: (key: string) => void;
}

const Ctx = createContext<Basket | null>(null);
export const useBasket = () => {
  const b = useContext(Ctx);
  if (!b) throw new Error("Basket missing");
  return b;
};

export function BasketProvider({ children, whatsapp, accent, accentText, contained = false, enabled = true, checkoutToken = null }: { children: ReactNode; whatsapp: string | null; accent: string; accentText: string; contained?: boolean; enabled?: boolean; checkoutToken?: string | null }) {
  const [lines, setLines] = useState<Line[]>([]);
  const [paying, setPaying] = useState(false);
  const { t, money, currency } = useStoreI18n();
  const value = useMemo<Basket>(
    () => ({
      lines,
      add: (l, qty = 1) =>
        setLines((cur) => {
          const i = cur.findIndex((x) => x.key === l.key);
          if (i === -1) return [...cur, { ...l, qty: Math.min(l.max ?? 999, qty) }];
          const next = [...cur];
          next[i] = { ...next[i], qty: Math.min(l.max ?? 999, 999, next[i].qty + qty) };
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
      {enabled && count > 0 && (
        <div className={`${contained ? "sticky" : "fixed"} inset-x-3 bottom-3 z-50 mx-auto flex max-w-xl flex-col gap-2 rounded-2xl bg-white p-3 text-[#1b1722] shadow-2xl ring-1 ring-black/10`}>
          <ul className="max-h-40 space-y-1 overflow-y-auto text-sm">
            {lines.map((l) => (
              <li key={l.key} className="flex items-center justify-between gap-2">
                <span>
                  {l.qty} × {l.label}
                  {l.length ? ` ${l.length}"` : ""}
                </span>
                <button type="button" onClick={() => value.remove(l.key)} className="min-h-[32px] rounded-lg px-2 text-xs text-[#6b6474] underline">
                  {t("Remove")}
                </button>
              </li>
            ))}
          </ul>
          <div className="flex items-center justify-between gap-3">
            <div className="flex flex-col">
              <span className="text-xs text-[#6b6474]">{count} {t(count === 1 ? "item · before shipping" : "items · before shipping")}</span>
              <span className="text-lg font-semibold">{money(total)}</span>
              {currency !== "USD" && <span className="text-[11px] text-[#6b6474]">${total.toFixed(2)} USD</span>}
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2">
              {checkoutToken && (
                <button type="button" onClick={() => setPaying(true)} className="inline-flex min-h-[44px] items-center rounded-xl bg-[#1b1722] px-4 text-sm font-semibold text-white">
                  {t("Checkout")}
                </button>
              )}
              {href ? (
                <a href={href} target="_blank" rel="noopener noreferrer" className={`inline-flex min-h-[44px] items-center rounded-xl px-4 text-sm font-semibold ${checkoutToken ? "border border-[#25D366] text-[#0b5d2a]" : "bg-[#25D366] text-[#062b14]"}`}>
                  {t(checkoutToken ? "Order on WhatsApp" : "Send order on WhatsApp")}
                </a>
              ) : !checkoutToken ? (
                <span className="text-xs" style={{ color: accent }}>
                  {contained ? "Add your WhatsApp number in settings" : t("Online ordering is not open yet. Please contact the store.")}
                </span>
              ) : null}
            </div>
          </div>
          <span className="sr-only" style={{ color: accentText }} />
        </div>
      )}
      {checkoutToken && paying && count > 0 && <CheckoutPanel token={checkoutToken} lines={lines.map((l) => ({ key: l.key, qty: l.qty, label: `${l.label}${l.length ? ` ${l.length}"` : ""}` }))} onClose={() => setPaying(false)} />}
    </Ctx.Provider>
  );
}

const LENGTH_ORDER = (p: Record<number, number>) =>
  Object.keys(p)
    .map(Number)
    .filter((l) => p[l] > 0)
    .sort((a, b) => a - b);

export function PriceList({ rows, dense, canOrder = true }: { rows: PriceRow[]; dense: boolean; canOrder?: boolean }) {
  const { add } = useBasket();
  const { t, money } = useStoreI18n();
  const [picked, setPicked] = useState<Record<string, number>>({});
  if (dense) {
    const lengths = Array.from(new Set(rows.flatMap((r) => LENGTH_ORDER(r.prices)))).sort((a, b) => a - b);
    return (
      <div className="overflow-x-auto rounded-[var(--radius)] border border-[var(--border)]">
        <table className="w-full min-w-[760px] text-sm">
          <thead>
            <tr className="border-b border-[var(--border)] bg-[var(--surface)] text-left text-xs text-[var(--muted)]">
              <th className="p-2">{t("Product (100 g)")}</th>
              {lengths.map((l) => (
                <th key={l} className="p-2 text-right">{l}&quot;</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.code} className="border-b border-[var(--border)] last:border-0">
                <td className="p-2 font-medium">{t(r.label)}</td>
                {lengths.map((l) => (
                  <td key={l} className="p-1 text-right">
                    {r.prices[l] && !canOrder ? (
                      <span className="px-2 tabular-nums">{money(r.prices[l])}</span>
                    ) : r.prices[l] ? (
                      <button type="button" onClick={() => add({ key: `${r.code}:${l}`, label: r.label, length: l, unit: r.prices[l] })} className="min-h-[36px] rounded-md px-2 tabular-nums hover:bg-[var(--surface)]" aria-label={`Add ${r.label} ${l} inch`}>
                        {money(r.prices[l])}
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
        {canOrder && <p className="p-2 text-xs text-[var(--muted)]">{t("Tap a price to add it to your order.")}</p>}
      </div>
    );
  }
  return (
    <div className="grid gap-3 @2xl:grid-cols-2">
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
                <span className="font-semibold">{t(r.label)}</span>
                <span className="text-sm text-[var(--muted)]">
                  {len}&quot; · <span className="font-semibold text-[var(--text)]">{money(r.prices[len])}</span> {t("per 100 g")}
                </span>
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label={`${t(r.label)} length`}>
              {lengths.map((l) => (
                <button key={l} type="button" onClick={() => setPicked({ ...picked, [r.code]: l })} className={`min-h-[36px] min-w-[44px] rounded-full border px-2 text-xs ${l === len ? "border-[var(--text)] bg-[var(--text)] text-[var(--bg)]" : "border-[var(--border)]"}`}>
                  {l}&quot;
                </button>
              ))}
            </div>
            {canOrder && <button type="button" onClick={() => add({ key: `${r.code}:${len}`, label: r.label, length: len, unit: r.prices[len] })} className="min-h-[44px] rounded-xl text-sm font-semibold" style={{ background: "var(--accent)", color: "var(--accent-text)" }}>
              {t("Add to order")}
            </button>}
          </div>
        );
      })}
    </div>
  );
}
