"use client";

// Stores → Discounts, Content, Analytics and Settings.

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { BookOpen, ChevronRight, CreditCard, FileText, Globe, Image as ImageIcon, Languages, ListTree, Percent, Plug, Receipt, Search, Settings2, Store, Truck, UserRound, Wallet, type LucideIcon } from "lucide-react";
import { StoreEmpty, StorePage, btn, btnPrimary, card, inputCls, muted, td, th } from "./store-shell";
import { money, unify, useStoreData } from "./store-data";
import { sourceLabel } from "./store-home";
import { Pill, Tabs, storeSend, tableStyles } from "./store-products";
import { cn } from "@/lib/utils";

// ─── Discounts ─────────────────────────────────────────────────────────

interface Discount {
  id: string;
  code: string;
  kind: "percent" | "amount";
  value: number;
  min_subtotal: number;
  usage_limit: number | null;
  used_count: number;
  starts_at: string | null;
  ends_at: string | null;
  active: boolean;
}

function state(d: Discount, now: number): { tone: "green" | "yellow" | "grey"; text: string } {
  if (!d.active) return { tone: "grey", text: "Off" };
  if (d.starts_at && Date.parse(d.starts_at) > now) return { tone: "yellow", text: "Scheduled" };
  if (d.ends_at && Date.parse(d.ends_at) < now) return { tone: "grey", text: "Expired" };
  if (d.usage_limit !== null && d.used_count >= d.usage_limit) return { tone: "grey", text: "Used up" };
  return { tone: "green", text: "Active" };
}

const EMPTY = { code: "", kind: "percent" as "percent" | "amount", value: "", min_subtotal: "", usage_limit: "", ends_at: "" };

export function StoreDiscounts() {
  const [list, setList] = useState<Discount[] | null>(null);
  const [missing, setMissing] = useState(false);
  const [f, setF] = useState(EMPTY);
  const [adding, setAdding] = useState(false);
  const [now, setNow] = useState(0);
  const load = useCallback(async () => {
    const d = await fetch("/api/site/discounts").then((r) => r.json()).catch(() => ({}));
    setMissing(!!d.missing);
    setList(d.discounts ?? []);
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load once and read the clock once
    setNow(Date.now());
    void load();
  }, [load]);

  async function create() {
    const d = await storeSend("/api/site/discounts", { code: f.code, kind: f.kind, value: f.value, min_subtotal: f.min_subtotal || 0, usage_limit: f.usage_limit || null, ends_at: f.ends_at || null }, "POST");
    if (d) {
      toast.success("Discount created");
      setF(EMPTY);
      setAdding(false);
      void load();
    }
  }
  async function toggle(x: Discount) {
    if (await storeSend("/api/site/discounts", { id: x.id, active: !x.active })) void load();
  }
  async function remove(x: Discount) {
    if (!confirm(`Delete the code ${x.code}?`)) return;
    await fetch(`/api/site/discounts?id=${x.id}`, { method: "DELETE" });
    void load();
  }

  return (
    <StorePage title="Discounts" sub="Codes buyers type at checkout on your website." wide actions={<button type="button" className={btnPrimary} onClick={() => setAdding((a) => !a)}><Percent className="size-4" aria-hidden="true" /> Create discount</button>}>
      {missing && <p className="rounded-lg bg-[#ffeb78] p-3 text-[13px] text-[#4f4700]">Discounts need migration 108. Run it in Supabase, then come back.</p>}
      {adding && (
        <section className={cn(card, "flex flex-col gap-3 p-4")}>
          <h2 className="text-[13px] font-semibold">New discount code</h2>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="flex flex-col gap-1 text-[13px] font-medium">Code<input value={f.code} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase() })} placeholder="WELCOME10" className={cn(inputCls, "uppercase")} /></label>
            <label className="flex flex-col gap-1 text-[13px] font-medium">Type<select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as "percent" | "amount" })} className={inputCls}><option value="percent">Percentage</option><option value="amount">Fixed amount (USD)</option></select></label>
            <label className="flex flex-col gap-1 text-[13px] font-medium">{f.kind === "percent" ? "Percent off" : "Amount off (USD)"}<input inputMode="decimal" value={f.value} onChange={(e) => setF({ ...f, value: e.target.value })} className={inputCls} /></label>
            <label className="flex flex-col gap-1 text-[13px] font-medium">Minimum order (USD)<input inputMode="decimal" value={f.min_subtotal} onChange={(e) => setF({ ...f, min_subtotal: e.target.value })} placeholder="None" className={inputCls} /></label>
            <label className="flex flex-col gap-1 text-[13px] font-medium">Total uses<input inputMode="numeric" value={f.usage_limit} onChange={(e) => setF({ ...f, usage_limit: e.target.value })} placeholder="No limit" className={inputCls} /></label>
            <label className="flex flex-col gap-1 text-[13px] font-medium">Ends on<input type="date" value={f.ends_at} onChange={(e) => setF({ ...f, ends_at: e.target.value })} className={inputCls} /></label>
          </div>
          <p className={cn("text-[12px]", muted)}>The code comes off the goods (after any bulk discount). Shipping isn&apos;t discounted.</p>
          <div className="flex gap-2">
            <button type="button" className={btnPrimary} disabled={!f.code.trim() || !f.value} onClick={create}>Save discount</button>
            <button type="button" className={btn} onClick={() => setAdding(false)}>Cancel</button>
          </div>
        </section>
      )}
      <section className={card}>
        {!list ? (
          <p className={cn("p-6 text-[13px]", muted)}>Loading…</p>
        ) : list.length === 0 ? (
          <StoreEmpty
            icon={Percent}
            title="Make your first discount code"
            text="Create a code like WELCOME10 for a percent or amount off. Set a minimum order, an end date or a use limit, then share it with buyers."
            action={adding ? undefined : { label: "Create discount", onClick: () => setAdding(true) }}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px]">
              <thead className={tableStyles.thead}>
                <tr>
                  <th scope="col" className={th}>Code</th>
                  <th scope="col" className={th}>Status</th>
                  <th scope="col" className={th}>Discount</th>
                  <th scope="col" className={th}>Minimum</th>
                  <th scope="col" className={th}>Ends</th>
                  <th scope="col" className={cn(th, "text-right")}>Used</th>
                  <th scope="col" className={th}><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {list.map((x) => {
                  const s = state(x, now);
                  return (
                    <tr key={x.id} className={tableStyles.trow}>
                      <th scope="row" className={cn(td, "text-left font-semibold")}>{x.code}</th>
                      <td className={td}><Pill tone={s.tone}>{s.text}</Pill></td>
                      <td className={td}>{x.kind === "percent" ? `${Number(x.value)}% off` : `${money(Number(x.value))} off`}</td>
                      <td className={cn(td, muted)}>{Number(x.min_subtotal) > 0 ? money(Number(x.min_subtotal)) : "None"}</td>
                      <td className={cn(td, muted)}>{x.ends_at ? new Date(x.ends_at).toLocaleDateString() : "Never"}</td>
                      <td className={cn(td, "text-right tabular-nums")}>{x.used_count}{x.usage_limit ? ` / ${x.usage_limit}` : ""}</td>
                      <td className={cn(td, "text-right")}>
                        <span className="flex justify-end gap-2">
                          <button type="button" className={btn} onClick={() => toggle(x)}>{x.active ? "Turn off" : "Turn on"}</button>
                          <button type="button" className={btn} onClick={() => remove(x)}>Delete</button>
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </StorePage>
  );
}

// ─── Lists of links (Content, Settings) ─────────────────────────────────

function LinkList({ items }: { items: { href: string; title: string; text: string; icon: LucideIcon }[] }) {
  return (
    <ul className={cn(card, "divide-y divide-black/5 dark:divide-white/10")}>
      {items.map((it) => (
        <li key={it.href}>
          <Link href={it.href} className="flex items-center gap-3 px-4 py-3 hover:bg-[#f8f6fb] dark:hover:bg-[#1d1530]">
            <span className="flex size-9 flex-none items-center justify-center rounded-lg bg-[#f4f0f9] dark:bg-[#221a35]"><it.icon className="size-4" aria-hidden="true" /></span>
            <span className="min-w-0 flex-1">
              <span className="block text-[13px] font-semibold">{it.title}</span>
              <span className={cn("block text-[12px]", muted)}>{it.text}</span>
            </span>
            <ChevronRight className="size-4 text-[#8a80a0]" aria-hidden="true" />
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function StoreContentHub() {
  return (
    <StorePage title="Content" narrow>
      <LinkList
        items={[
          { href: "/store/pages", title: "Pages", text: "About, contact, policies and other pages", icon: FileText },
          { href: "/store/blog", title: "Blog posts", text: "Articles that bring buyers in from search", icon: BookOpen },
          { href: "/store/navigation", title: "Menus", text: "Your store's header and footer menus", icon: ListTree },
          { href: "/store/photos", title: "Files", text: "Photos the WhatsApp bot sends buyers", icon: ImageIcon },
        ]}
      />
    </StorePage>
  );
}

export function StoreSettings() {
  return (
    <StorePage title="Settings" narrow>
      <h2 className={cn("text-[13px] font-semibold", muted)}>Store</h2>
      <LinkList
        items={[
          { href: "/store/preferences", title: "General", text: "Store name, search listing, password, tracking", icon: Settings2 },
          { href: "/store/payments", title: "Payments", text: "PayPal checkout on your store", icon: Wallet },
          { href: "/store/shipping", title: "Shipping and delivery", text: "Zones, rates, free shipping, local pickup", icon: Truck },
          { href: "/store/taxes", title: "Taxes and duties", text: "VAT / GST / sales tax and import duties", icon: Receipt },
          { href: "/store/customer-accounts", title: "Customer accounts", text: "Buyers sign in to see orders and check out faster", icon: UserRound },
          { href: "/store/discounts", title: "Discounts", text: "Codes buyers use at checkout", icon: Percent },
          { href: "/store/domains", title: "Domains", text: "Your store on your own address", icon: Globe },
          { href: "/store/seo", title: "SEO & GEO", text: "Google, Bing and AI search: sitemap, schema, llms.txt, location", icon: Search },
          { href: "/store/markets", title: "Languages & currencies", text: "Translate the store and show buyers' currency", icon: Languages },
          { href: "/store/embeds", title: "App embeds", text: "WhatsApp chat button and other add-ons", icon: Plug },
          { href: "/store/marketplaces", title: "Sales channels", text: "Wix, Shopify, Etsy, eBay, Amazon, Walmart", icon: Store },
        ]}
      />
      <h2 className={cn("mt-2 text-[13px] font-semibold", muted)}>OrchidBird</h2>
      <LinkList
        items={[
          { href: "/settings?tab=billing", title: "Plan & billing", text: "Your OrchidBird plan", icon: CreditCard },
          { href: "/settings", title: "All settings", text: "WhatsApp, AI agents, team, email and more", icon: Settings2 },
        ]}
      />
    </StorePage>
  );
}

// ─── Analytics ─────────────────────────────────────────────────────────

const RANGES: [string, string][] = [["7", "7 days"], ["30", "30 days"], ["90", "90 days"], ["365", "12 months"]];

export function StoreAnalytics() {
  const { web, market, channels } = useStoreData({ orders: true });
  const [range, setRange] = useState("30");
  const [now, setNow] = useState(0);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read the clock once
    setNow(Date.now());
  }, []);
  const data = useMemo(() => {
    if (!web || !market || !now) return null;
    const days = Number(range);
    const from = now - days * 86_400_000;
    const prevFrom = from - days * 86_400_000;
    const all = unify(web, market, channels).filter((o) => o.when);
    const cur = all.filter((o) => Date.parse(o.when) >= from);
    const prev = all.filter((o) => Date.parse(o.when) >= prevFrom && Date.parse(o.when) < from);
    const usd = (l: typeof all) => l.filter((o) => o.paid && o.currency === "USD").reduce((s, o) => s + Number(o.total ?? 0), 0);
    const sales = usd(cur);
    const paid = cur.filter((o) => o.paid && o.currency === "USD");
    const buyers = new Map<string, number>();
    for (const o of all) {
      const k = (o.email || o.phone || o.buyer).toLowerCase();
      buyers.set(k, (buyers.get(k) ?? 0) + 1);
    }
    const curBuyers = new Set(cur.map((o) => (o.email || o.phone || o.buyer).toLowerCase()));
    const returning = [...curBuyers].filter((k) => (buyers.get(k) ?? 0) > 1).length;
    // Sales by day (or by month for a year)
    const byMonth = days > 120;
    const buckets = new Map<string, number>();
    const keyOf = (t: number) => {
      const d = new Date(t);
      return byMonth ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}` : d.toISOString().slice(0, 10);
    };
    const steps = byMonth ? 12 : days;
    const keys: string[] = [];
    for (let i = steps - 1; i >= 0; i--) {
      const t = byMonth ? new Date(new Date(now).getFullYear(), new Date(now).getMonth() - i, 15).getTime() : now - i * 86_400_000;
      const k = keyOf(t);
      keys.push(k);
      buckets.set(k, 0);
    }
    for (const o of paid) {
      const k = keyOf(Date.parse(o.when));
      if (buckets.has(k)) buckets.set(k, (buckets.get(k) ?? 0) + Number(o.total ?? 0));
    }
    const series = keys.map((k) => ({ k, v: buckets.get(k) ?? 0 }));
    const byChannel = new Map<string, { n: number; usd: number }>();
    for (const o of cur) {
      const c = byChannel.get(o.source) ?? { n: 0, usd: 0 };
      c.n++;
      if (o.paid && o.currency === "USD") c.usd += Number(o.total ?? 0);
      byChannel.set(o.source, c);
    }
    const byItem = new Map<string, number>();
    for (const o of cur) {
      for (const part of o.items.split(", ")) {
        const m = part.match(/^(\d+) × (.+)$/);
        if (m) byItem.set(m[2], (byItem.get(m[2]) ?? 0) + Number(m[1]));
      }
    }
    const byCountry = new Map<string, number>();
    for (const o of cur) if (o.country) byCountry.set(o.country, (byCountry.get(o.country) ?? 0) + 1);
    return {
      sales,
      prevSales: usd(prev),
      orders: cur.length,
      prevOrders: prev.length,
      aov: paid.length ? sales / paid.length : 0,
      returningRate: curBuyers.size ? Math.round((returning / curBuyers.size) * 100) : 0,
      series,
      byMonth,
      channels: [...byChannel.entries()].sort((a, b) => b[1].n - a[1].n),
      items: [...byItem.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8),
      countries: [...byCountry.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8),
    };
  }, [web, market, channels, range, now]);

  const change = (a: number, b: number) => (b ? Math.round(((a - b) / b) * 100) : null);
  const max = data ? Math.max(1, ...data.series.map((s) => s.v)) : 1;

  return (
    <StorePage title="Analytics" sub="Website and marketplace orders. Sales count paid orders in US dollars." wide actions={<Tabs value={range} onChange={setRange} items={RANGES} />}>
      <section className={cn(card, "grid grid-cols-2 lg:grid-cols-4")} aria-label="Key numbers">
        {(
          [
            ["Gross sales", data ? money(data.sales) : "…", data ? change(data.sales, data.prevSales) : null],
            ["Orders", data ? String(data.orders) : "…", data ? change(data.orders, data.prevOrders) : null],
            ["Average order value", data ? money(data.aov) : "…", null],
            ["Returning customer rate", data ? `${data.returningRate}%` : "…", null],
          ] as const
        ).map(([l, v, c], i) => (
          <div key={l} className={cn("px-4 py-3", i > 0 && "lg:border-l lg:border-black/5 lg:dark:border-white/10")}>
            <div className={cn("text-[12px]", muted)}>{l}</div>
            <div className="mt-0.5 flex items-baseline gap-2">
              <span className="text-xl font-semibold tabular-nums">{v}</span>
              {c !== null && <span className={cn("text-[12px] font-medium", c >= 0 ? "text-[#047b5d]" : "text-[#8e1f0b]")}>{c >= 0 ? "↑" : "↓"} {Math.abs(c)}%</span>}
            </div>
          </div>
        ))}
      </section>

      <section className={cn(card, "p-4")} aria-labelledby="sales-time">
        <h2 id="sales-time" className="text-[13px] font-semibold">Sales over time</h2>
        {!data ? (
          <p className={cn("mt-3 text-[13px]", muted)}>Loading…</p>
        ) : (
          <div className="mt-3">
            <div className="flex h-48 items-end gap-[2px]" role="img" aria-label={`Sales over the last ${RANGES.find((r) => r[0] === range)?.[1]}, highest ${money(max)}`}>
              {data.series.map((s) => (
                <div key={s.k} className="group relative flex-1">
                  <div className="w-full rounded-t-[3px] bg-[#5b3df0]/80 transition-colors group-hover:bg-[#5b3df0]" style={{ height: `${Math.max(2, (s.v / max) * 184)}px` }} />
                  <span className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden -translate-x-1/2 whitespace-nowrap rounded bg-[#2a2238] px-2 py-1 text-[11px] text-white group-hover:block">
                    {s.k}: {money(s.v)}
                  </span>
                </div>
              ))}
            </div>
            <div className={cn("mt-1 flex justify-between text-[11px]", muted)}>
              <span>{data.series[0]?.k}</span>
              <span>{data.series[data.series.length - 1]?.k}</span>
            </div>
          </div>
        )}
      </section>

      <div className="grid gap-4 lg:grid-cols-3">
        {(
          [
            ["Orders by channel", data?.channels.map(([k, v]) => [sourceLabel(k), `${v.n} · ${money(v.usd)}`, v.n] as const)],
            ["Top products (units)", data?.items.map(([k, v]) => [k, String(v), v] as const)],
            ["Orders by country", data?.countries.map(([k, v]) => [k, String(v), v] as const)],
          ] as const
        ).map(([title, rows]) => {
          const top = rows?.length ? Math.max(...rows.map((r) => Number(r[2]))) : 1;
          return (
            <section key={title} className={cn(card, "p-4")}>
              <h2 className="text-[13px] font-semibold">{title}</h2>
              {!rows ? (
                <p className={cn("mt-3 text-[13px]", muted)}>Loading…</p>
              ) : rows.length === 0 ? (
                <p className={cn("mt-3 text-[13px]", muted)}>No data for this range.</p>
              ) : (
                <ul className="mt-3 flex flex-col gap-2.5">
                  {rows.map(([k, v, n]) => (
                    <li key={k} className="text-[13px]">
                      <div className="flex justify-between gap-3"><span className="truncate">{k}</span><span className="tabular-nums">{v}</span></div>
                      <div className="mt-1 h-1.5 rounded-full bg-[#f4f0f9] dark:bg-[#221a35]" aria-hidden="true"><div className="h-full rounded-full bg-[#5b3df0]/70" style={{ width: `${(Number(n) / top) * 100}%` }} /></div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          );
        })}
      </div>
    </StorePage>
  );
}
