"use client";

// Stores → Customers: everyone who ordered, from the website and the
// marketplaces, with how often and how much.

import Link from "next/link";
import { useMemo, useState } from "react";
import { Search, Users } from "lucide-react";
import { StoreEmpty, StorePage, btn, card, td, th } from "./store-shell";
import { tableStyles } from "./store-products";
import { money, unify, useStoreData } from "./store-data";
import { sourceLabel } from "./store-home";

export function StoreCustomers() {
  const { web, market, channels } = useStoreData({ orders: true });
  const [q, setQ] = useState("");
  const people = useMemo(() => {
    if (!web || !market) return null;
    const map = new Map<string, { name: string; email: string | null; phone: string | null; country: string | null; orders: number; usd: number; last: string; sources: Set<string> }>();
    for (const o of unify(web, market, channels)) {
      const key = (o.email || o.phone || `${o.buyer}|${o.country}`).toLowerCase();
      const c = map.get(key) ?? { name: o.buyer, email: o.email, phone: o.phone, country: o.country, orders: 0, usd: 0, last: "", sources: new Set<string>() };
      c.orders++;
      if (o.paid && o.currency === "USD") c.usd += Number(o.total ?? 0);
      if (o.when > c.last) c.last = o.when;
      c.sources.add(o.source);
      map.set(key, c);
    }
    return [...map.values()].sort((a, b) => b.last.localeCompare(a.last));
  }, [web, market, channels]);
  const rows = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    return people?.filter((c) => words.every((w) => `${c.name} ${c.email ?? ""} ${c.phone ?? ""} ${c.country ?? ""}`.toLowerCase().includes(w))) ?? null;
  }, [people, q]);

  return (
    <StorePage title="Customers" sub="Everyone who ordered from your store and marketplaces." wide actions={<Link href="/contacts" className={btn}>All contacts</Link>}>
      <section className={card}>
        <div className="border-b border-black/5 p-2 dark:border-white/10">
          <label className="flex min-h-8 items-center gap-2 rounded-lg border border-black/10 bg-white px-2.5 text-[13px] dark:border-white/15 dark:bg-[#221a35]">
            <Search className="size-4 text-[#6b6280] dark:text-[#a59cb8]" aria-hidden="true" />
            <span className="sr-only">Search customers</span>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, email, phone or country" className="min-w-0 flex-1 bg-transparent outline-none" />
          </label>
        </div>
        {!rows ? (
          <p className="p-6 text-sm text-[#6b6280] dark:text-[#a59cb8]">Loading…</p>
        ) : rows.length === 0 ? (
          q ? (
            <div className="flex flex-col items-center gap-2 p-12 text-center"><Users className="size-8 text-[#6b6280] dark:text-[#a59cb8]" aria-hidden="true" /><p className="text-sm text-[#6b6280] dark:text-[#a59cb8]">No customers match.</p></div>
          ) : (
            <StoreEmpty
              icon={Users}
              title="No customers yet"
              text="Everyone who buys from your store or marketplaces appears here, with what they bought, how much they spent and where they are."
              action={{ label: "Share your store", href: "/store/catalogue" }}
            />
          )
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-sm">
              <thead className={tableStyles.thead}>
                <tr >
                  <th scope="col" className={th}>Customer</th>
                  <th scope="col" className={th}>Country</th>
                  <th scope="col" className={th}>Bought on</th>
                  <th scope="col" className={`${th} text-right`}>Orders</th>
                  <th scope="col" className={`${th} text-right`}>Spent (USD)</th>
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, 500).map((c, i) => (
                  <tr key={i} className={tableStyles.trow}>
                    <th scope="row" className="px-4 py-2.5 text-left font-normal">
                      <span className="flex items-center gap-3">
                        <span aria-hidden="true" className="flex size-9 flex-none items-center justify-center rounded-full bg-[#f4f0f9] dark:bg-[#221a35] text-xs font-semibold text-[#5b3df0] dark:text-[#7aa7ff]">{c.name.slice(0, 2).toUpperCase()}</span>
                        <span className="min-w-0"><span className="block truncate font-medium">{c.name}</span><span className="block truncate text-xs text-[#6b6280] dark:text-[#a59cb8]">{c.email || c.phone || ""}</span></span>
                      </span>
                    </th>
                    <td className="px-4 py-2.5 text-[#6b6280] dark:text-[#a59cb8]">{c.country || "—"}</td>
                    <td className="px-4 py-2.5 text-[#6b6280] dark:text-[#a59cb8]">{[...c.sources].map(sourceLabel).join(", ")}</td>
                    <td className={`${td} text-right tabular-nums`}>{c.orders}</td>
                    <td className={`${td} text-right tabular-nums`}>{c.usd ? money(c.usd) : "—"}</td>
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
