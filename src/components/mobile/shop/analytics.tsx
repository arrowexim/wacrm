"use client";

// Phone Analytics for sales: total, orders, average order, a daily chart,
// sales by channel and best-selling products, for 7 / 30 / 90 days.

import Link from "next/link";
import { useMemo, useState } from "react";
import { Loader2 } from "lucide-react";
import { unify, useStoreData } from "@/components/store/store-data";
import { Card, Chips, money, SOURCE_LABEL } from "./ui";
import { groupCustomers } from "./customers";

type P = "7" | "30" | "90";

export function ShopAnalytics() {
  const [p, setP] = useState<P>("30");
  const [now] = useState(() => Date.now());
  const { web, market, channels } = useStoreData({ orders: true });
  const all = useMemo(() => (web && market ? unify(web, market, channels) : null), [web, market, channels]);
  const r = useMemo(() => {
    if (!all) return null;
    const days = Number(p);
    const from = now - days * 86400000;
    const prevFrom = from - days * 86400000;
    const paid = all.filter((o) => o.paid && o.currency === "USD" && o.when);
    const inP = paid.filter((o) => Date.parse(o.when) >= from);
    const prev = paid.filter((o) => Date.parse(o.when) >= prevFrom && Date.parse(o.when) < from);
    const total = inP.reduce((s, o) => s + Number(o.total ?? 0), 0);
    const prevTotal = prev.reduce((s, o) => s + Number(o.total ?? 0), 0);
    const buckets = days <= 30 ? days : Math.ceil(days / 7);
    const size = days <= 30 ? 1 : 7;
    const bars = Array.from({ length: buckets }, (_, i) => ({ i, total: 0 }));
    for (const o of inP) {
      const idx = Math.min(buckets - 1, Math.floor((Date.parse(o.when) - from) / (size * 86400000)));
      if (idx >= 0) bars[idx].total += Number(o.total ?? 0);
    }
    const bySource = new Map<string, number>();
    for (const o of inP) bySource.set(o.source, (bySource.get(o.source) ?? 0) + Number(o.total ?? 0));
    const products = new Map<string, number>();
    for (const o of inP) for (const part of o.items.split(", ")) {
      const m = part.match(/^(\d+) × (.+)$/);
      if (m) products.set(m[2].replace(/\s*\(.*\)$/, "").slice(0, 80), (products.get(m[2].replace(/\s*\(.*\)$/, "").slice(0, 80)) ?? 0) + Number(m[1]));
    }
    const cust = groupCustomers(inP);
    return {
      total, orders: inP.length, aov: inP.length ? total / inP.length : 0,
      change: prevTotal > 0 ? Math.round(((total - prevTotal) / prevTotal) * 100) : null,
      bars, max: Math.max(1, ...bars.map((b) => b.total)),
      sources: [...bySource.entries()].sort((a, b) => b[1] - a[1]),
      top: [...products.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8),
      buyers: cust.length,
    };
  }, [all, p, now]);

  return (
    <div className="flex flex-col gap-3 pb-4">
      <Chips value={p} onChange={setP} options={[["7", "7 days"], ["30", "30 days"], ["90", "90 days"]] as const} />
      {!r ? <Loader2 className="mx-auto mt-10 size-6 animate-spin text-muted-foreground" /> : (
        <>
          <Card className="p-5">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Total sales</p>
            <p className="mt-1 text-[32px] font-bold leading-none tracking-tight">{money(r.total)}</p>
            {r.change !== null && <p className={`mt-1 text-xs font-semibold ${r.change >= 0 ? "text-emerald-600" : "text-red-500"}`}>{r.change >= 0 ? "▲" : "▼"} {Math.abs(r.change)}% vs previous {p} days</p>}
            <div className="mt-4 flex h-28 items-end gap-[3px]">
              {r.bars.map((b) => <div key={b.i} className="flex-1 rounded-t-md bg-gradient-to-t from-primary/70 to-primary" style={{ height: `${Math.max(3, (b.total / r.max) * 100)}%`, opacity: b.total ? 1 : 0.25 }} />)}
            </div>
          </Card>
          <div className="grid grid-cols-3 gap-2 text-center">
            <Card className="px-2 py-3"><p className="text-lg font-bold">{r.orders}</p><p className="text-[11px] text-muted-foreground">Paid orders</p></Card>
            <Card className="px-2 py-3"><p className="text-lg font-bold">{money(r.aov)}</p><p className="text-[11px] text-muted-foreground">Avg order</p></Card>
            <Card className="px-2 py-3"><p className="text-lg font-bold">{r.buyers}</p><p className="text-[11px] text-muted-foreground">Buyers</p></Card>
          </div>
          <Card className="p-4">
            <p className="mb-3 text-sm font-bold">Sales by channel</p>
            {r.sources.length === 0 && <p className="text-sm text-muted-foreground">No paid orders in this period.</p>}
            {r.sources.map(([s, v]) => (
              <div key={s} className="mb-2.5">
                <div className="flex justify-between text-[13px]"><span>{SOURCE_LABEL[s] ?? s}</span><span className="font-semibold">{money(v)}</span></div>
                <div className="mt-1 h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary" style={{ width: `${(v / Math.max(1, r.total)) * 100}%` }} /></div>
              </div>
            ))}
          </Card>
          <Card className="p-4">
            <p className="mb-2 text-sm font-bold">Best sellers</p>
            {r.top.length === 0 && <p className="text-sm text-muted-foreground">No items sold in this period.</p>}
            <div className="divide-y divide-border/60">
              {r.top.map(([name, qty], i) => (
                <div key={name} className="flex items-center gap-3 py-2.5 text-[13px]"><span className="w-5 text-muted-foreground">{i + 1}</span><span className="min-w-0 flex-1 truncate">{name}</span><span className="font-semibold">{qty} sold</span></div>
              ))}
            </div>
          </Card>
          <Link href="/app/analytics?full=1" className="text-center text-sm font-semibold text-primary">More reports: countries, sources, AI bot, yield →</Link>
        </>
      )}
    </div>
  );
}
