"use client";

// Stores → Orders: every order from the website and the marketplaces in
// one table, with the website orders' packing and tracking a tab away.

import { useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Search, ShoppingBag } from "lucide-react";
import { StorePage, card } from "./store-shell";
import { money, unify, useStoreData } from "./store-data";
import { sourceLabel } from "./store-home";
import { StoreOrders } from "@/components/site/store-orders";
import { cn } from "@/lib/utils";

type View = "all" | "open" | "unpaid" | "website";

const pill = (on: boolean) => cn("min-h-9 rounded-lg px-3 text-sm", on ? "bg-foreground font-medium text-background" : "text-muted-foreground hover:bg-muted");
const when = (s: string) => (s ? new Date(s).toLocaleDateString(undefined, { day: "numeric", month: "short" }) : "");

function Badge({ tone, children }: { tone: "ok" | "warn" | "muted"; children: React.ReactNode }) {
  return <span className={cn("inline-flex rounded-full px-2 py-0.5 text-xs font-medium capitalize", tone === "ok" ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400" : tone === "warn" ? "bg-amber-500/15 text-amber-700 dark:text-amber-400" : "bg-muted text-muted-foreground")}>{children}</span>;
}

export function StoreOrdersHub() {
  const sp = useSearchParams();
  const router = useRouter();
  const view = (["all", "open", "unpaid", "website"].includes(sp.get("view") ?? "") ? sp.get("view") : "all") as View;
  const setView = (v: View) => router.replace(v === "all" ? "/store/orders" : `/store/orders?view=${v}`);
  const { web, market, channels } = useStoreData({ orders: true });
  const [q, setQ] = useState("");
  const [source, setSource] = useState("all");

  const all = useMemo(() => (web && market ? unify(web, market, channels) : null), [web, market, channels]);
  const sources = useMemo(() => Array.from(new Set((all ?? []).map((o) => o.source))), [all]);
  const rows = useMemo(() => {
    if (!all) return null;
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    return all
      .filter((o) => (view === "open" ? o.open : view === "unpaid" ? !o.paid : true))
      .filter((o) => source === "all" || o.source === source)
      .filter((o) => words.every((w) => `${o.number} ${o.buyer} ${o.email ?? ""} ${o.country ?? ""} ${o.items}`.toLowerCase().includes(w)));
  }, [all, view, source, q]);

  return (
    <StorePage title="Orders" sub="Every order from your website and marketplaces." wide>
      <div className="flex flex-wrap gap-1" role="tablist" aria-label="Order views">
        {([["all", "All"], ["open", "To fulfil"], ["unpaid", "Unpaid"], ["website", "Website: pack & ship"]] as const).map(([v, l]) => (
          <button key={v} type="button" role="tab" aria-selected={view === v} onClick={() => setView(v)} className={pill(view === v)}>{l}</button>
        ))}
      </div>

      {view === "website" ? (
        <StoreOrders />
      ) : (
        <section className={card}>
          <div className="flex flex-wrap items-center gap-2 border-b p-3">
            <label className="flex min-h-10 flex-1 items-center gap-2 rounded-lg border bg-background px-3 text-sm">
              <Search className="size-4 text-muted-foreground" aria-hidden="true" />
              <span className="sr-only">Search orders</span>
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by number, buyer, country or product" className="min-w-0 flex-1 bg-transparent outline-none" />
            </label>
            <label className="sr-only" htmlFor="order-source">Channel</label>
            <select id="order-source" value={source} onChange={(e) => setSource(e.target.value)} className="min-h-10 rounded-lg border bg-background px-2 text-sm">
              <option value="all">All channels</option>
              {sources.map((s) => (
                <option key={s} value={s}>{sourceLabel(s)}</option>
              ))}
            </select>
          </div>
          {!rows ? (
            <p className="p-6 text-sm text-muted-foreground">Loading…</p>
          ) : rows.length === 0 ? (
            <div className="flex flex-col items-center gap-2 p-12 text-center">
              <ShoppingBag className="size-8 text-muted-foreground" aria-hidden="true" />
              <p className="text-sm text-muted-foreground">No orders here.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-sm">
                <thead>
                  <tr className="border-b text-left text-xs text-muted-foreground">
                    <th scope="col" className="px-4 py-3 font-medium">Order</th>
                    <th scope="col" className="px-4 py-3 font-medium">Date</th>
                    <th scope="col" className="px-4 py-3 font-medium">Buyer</th>
                    <th scope="col" className="px-4 py-3 font-medium">Channel</th>
                    <th scope="col" className="px-4 py-3 font-medium">Payment</th>
                    <th scope="col" className="px-4 py-3 font-medium">Fulfilment</th>
                    <th scope="col" className="px-4 py-3 text-right font-medium">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.slice(0, 300).map((o) => (
                    <tr key={o.key} className="border-b last:border-0 hover:bg-muted/40">
                      <th scope="row" className="px-4 py-3 text-left font-medium">
                        {o.webId ? <button type="button" className="text-primary underline-offset-2 hover:underline" onClick={() => setView("website")}>{o.number}</button> : o.number}
                      </th>
                      <td className="px-4 py-3 text-muted-foreground">{when(o.when)}</td>
                      <td className="max-w-[16rem] px-4 py-3">
                        <div className="truncate">{o.buyer}</div>
                        <div className="truncate text-xs text-muted-foreground" title={o.items}>{o.items}</div>
                      </td>
                      <td className="px-4 py-3">{sourceLabel(o.source)}</td>
                      <td className="px-4 py-3"><Badge tone={o.paid ? "ok" : "warn"}>{o.paid ? "Paid" : o.payment.toLowerCase().replace(/_/g, " ")}</Badge></td>
                      <td className="px-4 py-3"><Badge tone={o.open ? "warn" : "muted"}>{o.fulfillment.toLowerCase().replace(/_/g, " ")}</Badge></td>
                      <td className="px-4 py-3 text-right font-medium tabular-nums">{money(o.total, o.currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </StorePage>
  );
}
