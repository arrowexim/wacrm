"use client";

// Analytics for any business: sales by month with a forecast, countries,
// products, lead sources, bot performance, production yield and a stock
// plan (what to make or buy next).

import { useEffect, useState } from "react";
import { useMenuPrefs } from "@/hooks/use-menu-prefs";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

export type AnalyticsTab = "sales" | "countries" | "products" | "sources" | "bot" | "yield" | "plan";

interface Data {
  countries: { country: string; leads: number; orders: number; value_usd: number }[];
  products: { item: string; qty: number; value_usd: number }[];
  sources: { source: string; leads: number; won: number; lost: number; win_pct: number }[];
  months: { month: string; value_usd: number; orders: number }[];
  forecast: { value_usd: number; basis: string[] } | null;
  bot: { replies_30d: number; messages_30d: number; quotes_30d: number; paid_30d: number; paid_value_30d: number };
  yield: { grade: string; raw_kg: number; output_kg: number; wastage_kg: number; yield_pct: number }[];
  stock_plan: { variant_id: string; name: string; qty: number; sold_30d: number; days_left: number | null; suggest: number }[];
}

const chip = (on: boolean) =>
  cn("h-8 flex-none rounded-full px-3 text-xs font-semibold", on ? "bg-primary text-primary-foreground" : "bg-card text-muted-foreground border");
const usd = (n: number) => `$${Number(n).toLocaleString("en", { maximumFractionDigits: 0 })}`;

function Bars({ rows, label, value, fmt }: { rows: Record<string, unknown>[]; label: string; value: string; fmt: (n: number) => string }) {
  const max = Math.max(...rows.map((r) => Number(r[value]) || 0), 1);
  return (
    <div className="flex flex-col gap-1.5 rounded-2xl border bg-card p-3">
      {rows.map((r, i) => (
        <div key={i}>
          <div className="flex justify-between text-xs">
            <span className="truncate pr-2">{String(r[label])}</span>
            <span className="font-semibold">{fmt(Number(r[value]) || 0)}</span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-muted">
            <div className="h-full bg-primary" style={{ width: `${((Number(r[value]) || 0) / max) * 100}%` }} />
          </div>
        </div>
      ))}
    </div>
  );
}

const Empty = ({ text }: { text: string }) => <p className="rounded-2xl border bg-card p-4 text-sm text-muted-foreground">{text}</p>;

export function AnalyticsManager({ initialTab = "sales" }: { initialTab?: AnalyticsTab }) {
  const [d, setD] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<AnalyticsTab>(initialTab);
  // Production yield comes from ARROW EXIM's export desk.
  const { prefs } = useMenuPrefs();
  useEffect(() => {
    fetch("/api/insights")
      .then(async (r) => {
        const b = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(b?.error ?? "Could not load analytics.");
        setD(b);
      })
      .catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, []);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {([
          ["sales", "Sales & forecast"],
          ["countries", "Countries"],
          ["products", "Products"],
          ["sources", "Lead sources"],
          ["bot", "Bot"],
          ["yield", "Yield & wastage"],
          ["plan", "Stock plan"],
        ] as const).filter(([k]) => k !== "yield" || prefs.hair).map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)} className={chip(tab === k)}>
            {l}
          </button>
        ))}
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
      {!d ? (
        <Loader2 className="mx-auto size-5 animate-spin text-muted-foreground" />
      ) : tab === "sales" ? (
        <>
          <div className="rounded-2xl border bg-card p-3">
            <div className="text-xs text-muted-foreground">Next month (estimate)</div>
            <div className="text-2xl font-bold">{d.forecast ? usd(d.forecast.value_usd) : "–"}</div>
            <div className="text-[11px] text-muted-foreground">
              {d.forecast ? `From paid sales in ${d.forecast.basis.join(", ")}, weighted toward the latest month. A guide, not a promise.` : "Needs at least two full months of paid sales."}
            </div>
          </div>
          {d.months.length ? <Bars rows={[...d.months].reverse()} label="month" value="value_usd" fmt={usd} /> : <Empty text="No paid sales yet." />}
        </>
      ) : tab === "countries" ? (
        d.countries.length ? (
          <div className="overflow-x-auto rounded-2xl border bg-card">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-muted-foreground">
                  <th className="p-2">Country</th>
                  <th className="p-2 text-right">Leads</th>
                  <th className="p-2 text-right">Orders</th>
                  <th className="p-2 text-right">Sales (USD)</th>
                </tr>
              </thead>
              <tbody>
                {d.countries.map((c) => (
                  <tr key={c.country} className="border-t">
                    <td className="p-2">{c.country}</td>
                    <td className="p-2 text-right">{c.leads}</td>
                    <td className="p-2 text-right">{c.orders}</td>
                    <td className="p-2 text-right font-semibold">{usd(c.value_usd)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty text="No leads or sales yet." />
        )
      ) : tab === "products" ? (
        d.products.length ? <Bars rows={d.products.slice(0, 30)} label="item" value="value_usd" fmt={usd} /> : <Empty text="No paid sales yet." />
      ) : tab === "sources" ? (
        d.sources.length ? (
          <div className="overflow-x-auto rounded-2xl border bg-card">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-muted-foreground">
                  <th className="p-2">Source</th>
                  <th className="p-2 text-right">Leads</th>
                  <th className="p-2 text-right">Won</th>
                  <th className="p-2 text-right">Win %</th>
                </tr>
              </thead>
              <tbody>
                {d.sources.map((s) => (
                  <tr key={s.source} className="border-t">
                    <td className="p-2 capitalize">{s.source}</td>
                    <td className="p-2 text-right">{s.leads}</td>
                    <td className="p-2 text-right">{s.won}</td>
                    <td className="p-2 text-right">{s.win_pct}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty text="No leads yet." />
        )
      ) : tab === "bot" ? (
        <div className="grid grid-cols-2 gap-2.5">
          {[
            ["AI replies (30 days)", d.bot.replies_30d],
            ["Bot messages (30 days)", d.bot.messages_30d],
            ["Quotes sent by bot", d.bot.quotes_30d],
            ["Paid from bot quotes", `${d.bot.paid_30d} · ${usd(d.bot.paid_value_30d)}`],
          ].map(([l, v]) => (
            <div key={String(l)} className="rounded-2xl border bg-card p-3">
              <div className="text-xs text-muted-foreground">{l}</div>
              <div className="mt-1 text-xl font-bold">{v}</div>
            </div>
          ))}
        </div>
      ) : tab === "yield" ? (
        d.yield.length ? (
          <div className="overflow-x-auto rounded-2xl border bg-card">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-muted-foreground">
                  <th className="p-2">Grade</th>
                  <th className="p-2 text-right">Raw kg</th>
                  <th className="p-2 text-right">Output kg</th>
                  <th className="p-2 text-right">Wastage kg</th>
                  <th className="p-2 text-right">Yield</th>
                </tr>
              </thead>
              <tbody>
                {d.yield.map((y) => (
                  <tr key={y.grade} className="border-t">
                    <td className="p-2">{y.grade}</td>
                    <td className="p-2 text-right">{y.raw_kg}</td>
                    <td className="p-2 text-right">{y.output_kg}</td>
                    <td className="p-2 text-right">{y.wastage_kg}</td>
                    <td className="p-2 text-right font-semibold">{y.yield_pct}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty text="Record production batches on the Export desk to see yield by grade." />
        )
      ) : d.stock_plan.length ? (
        <div className="flex flex-col gap-2">
          <p className="text-xs text-muted-foreground">At the last 30 days’ sales pace: days of stock left, and how many to make or buy for about 60 days.</p>
          <div className="overflow-x-auto rounded-2xl border bg-card">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-muted-foreground">
                  <th className="p-2">Item</th>
                  <th className="p-2 text-right">In stock</th>
                  <th className="p-2 text-right">Sold 30d</th>
                  <th className="p-2 text-right">Days left</th>
                  <th className="p-2 text-right">Make / buy</th>
                </tr>
              </thead>
              <tbody>
                {d.stock_plan.map((r) => (
                  <tr key={r.variant_id} className="border-t">
                    <td className="p-2">{r.name}</td>
                    <td className="p-2 text-right">{r.qty}</td>
                    <td className="p-2 text-right">{r.sold_30d}</td>
                    <td className={cn("p-2 text-right", (r.days_left ?? 99) < 15 && "font-semibold text-destructive")}>{r.days_left ?? "–"}</td>
                    <td className="p-2 text-right font-semibold">{r.suggest || "–"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <Empty text="No sales from stock in the last 30 days yet." />
      )}
    </div>
  );
}
