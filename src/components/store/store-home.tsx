"use client";

// Stores → Home: today's store at a glance, what to do next, and set-up.

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { ChevronDown, Sparkles } from "lucide-react";
import { Boxes, Check, Circle, Globe, LayoutTemplate, ShoppingBag, Store, Tag, Wallet } from "lucide-react";
import { StorePage, btnPrimary, card } from "./store-shell";
import { isLow, money, unify, useStoreData } from "./store-data";
import { cn } from "@/lib/utils";

interface Setup {
  live: boolean;
  theme: boolean;
  payments: boolean;
  domain: boolean;
}

const SOURCE: Record<string, string> = { website: "Website", wix: "Wix", shopify: "Shopify", woocommerce: "WooCommerce", etsy: "Etsy", ebay: "eBay", amazon: "Amazon", walmart: "Walmart" };
export const sourceLabel = (s: string) => SOURCE[s] ?? s;

export function StoreHome() {
  const { web, market, channels, products } = useStoreData({ orders: true, products: true });
  const [setup, setSetup] = useState<Setup | null>(null);
  const [cutoff, setCutoff] = useState(0);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read the clock once for the 30-day window
    setCutoff(Date.now() - 30 * 86_400_000);
    Promise.all([
      fetch("/api/catalogue").then((r) => r.json()).catch(() => ({})),
      fetch("/api/site/payments").then((r) => r.json()).catch(() => ({})),
      fetch("/api/site/domains").then((r) => r.json()).catch(() => ({})),
    ]).then(([c, p, d]) =>
      setSetup({
        live: !!c?.link?.enabled,
        theme: !!c?.siteReady || !!c?.link?.site,
        payments: !!p?.enabled,
        domain: (d?.domains ?? []).some((x: { verified_at: string | null }) => x.verified_at),
      }),
    );
  }, []);

  const orders = useMemo(() => (web && market ? unify(web, market, channels) : null), [web, market, channels]);
  const stats = useMemo(() => {
    if (!orders || !cutoff) return null;
    const recent = orders.filter((o) => o.when && Date.parse(o.when) >= cutoff);
    const usd = recent.filter((o) => o.paid && o.currency === "USD").reduce((s, o) => s + Number(o.total ?? 0), 0);
    return { recent: recent.length, usd, open: orders.filter((o) => o.open).length };
  }, [orders, cutoff]);
  const low = useMemo(() => (products ? products.flatMap((p) => p.variants.filter((v) => isLow(v) && Number(v.low_stock_at) > 0).map((v) => ({ p, v }))) : null), [products]);

  const steps = setup
    ? [
        { done: (products?.length ?? 0) > 0, label: "Add your products", text: "Add photos, a price and options like size or colour. Products show on your store, catalogue link and in WhatsApp replies.", cta: "Add product", href: "/store/products/new", icon: Tag },
        { done: setup.theme, label: "Choose and edit a theme", text: "Pick a look from the theme library, then change the colours, logo and photos in the editor. No code needed.", cta: "Choose a theme", href: "/store/themes", icon: LayoutTemplate },
        { done: setup.payments, label: "Set up payments", text: "Take payment by card (Stripe), Razorpay, PayPal, bank or UPI transfer, or cash on delivery. Turn on the ones you want.", cta: "Set up payments", href: "/store/payments", icon: Wallet },
        { done: setup.domain, label: "Connect your own domain", text: "Use your own web address, like yourshop.com, so buyers trust and remember your store.", cta: "Connect domain", href: "/store/domains", icon: Globe },
        { done: channels.length > 0, label: "Connect a marketplace", text: "Bring orders from Etsy, eBay, Amazon, Walmart, Shopify or WooCommerce into one list.", cta: "Connect", href: "/store/marketplaces", icon: Store },
      ]
    : [];
  const left = steps.filter((s) => !s.done).length;
  const [open, setOpen] = useState<string | null>(null);
  const active = open ?? steps.find((x) => !x.done)?.label ?? null;

  return (
    <StorePage
      title="Home"
      sub="How your store is doing, and what needs you."
      actions={
        <Link href="/store/themes" className={btnPrimary}>
          <LayoutTemplate className="size-4" aria-hidden="true" /> Edit theme
        </Link>
      }
    >
      {setup && left > 0 && (
        <section aria-labelledby="setup" className={cn(card, "overflow-hidden")}>
          <div className="flex flex-wrap items-center gap-4 border-b border-black/5 bg-gradient-to-r from-[#4f46e5]/[0.06] via-[#a855f7]/[0.06] to-[#ec4899]/[0.06] px-5 py-4 dark:border-white/10">
            <span className="grid size-10 place-items-center rounded-xl bg-gradient-to-br from-[#4f46e5] via-[#a855f7] to-[#ec4899] text-white shadow-sm" aria-hidden="true"><Sparkles className="size-5" /></span>
            <div className="min-w-0 flex-1">
              <h2 id="setup" className="text-base font-bold tracking-tight">Setup guide</h2>
              <p className="text-[13px] text-[#6b6280] dark:text-[#a59cb8]">A few steps and your store is ready to sell. {steps.length - left} of {steps.length} done.</p>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full sm:w-40 bg-black/[0.06] dark:bg-white/10" aria-hidden="true">
              <div className="h-full rounded-full bg-gradient-to-r from-[#4f46e5] to-[#ec4899]" style={{ width: `${((steps.length - left) / steps.length) * 100}%` }} />
            </div>
          </div>
          <ul className="divide-y divide-black/5 dark:divide-white/10">
            {steps.map((s) => {
              const isOpen = active === s.label;
              return (
                <li key={s.label}>
                  <button type="button" onClick={() => setOpen(isOpen ? "" : s.label)} aria-expanded={isOpen} className="flex min-h-12 w-full items-center gap-3 px-5 text-left text-sm hover:bg-[#f8f6fb] dark:hover:bg-[#1d1530]">
                    {s.done ? (
                      <span className="grid size-5 place-items-center rounded-full bg-emerald-600 text-white"><Check className="size-3" aria-label="Done" /></span>
                    ) : (
                      <Circle className="size-5 text-[#b4abc6] dark:text-[#6b6280]" aria-label="To do" />
                    )}
                    <span className={cn("flex-1 font-medium", s.done && "text-[#6b6280] line-through dark:text-[#a59cb8]")}>{s.label}</span>
                    <ChevronDown className={cn("size-4 text-[#6b6280] transition-transform", isOpen && "rotate-180")} aria-hidden="true" />
                  </button>
                  {isOpen && (
                    <div className="flex flex-wrap items-center gap-4 px-5 pb-4 pl-[52px]">
                      <p className="min-w-0 basis-full text-[13px] leading-relaxed sm:flex-1 sm:basis-0 text-[#6b6280] dark:text-[#a59cb8]">{s.text}</p>
                      <Link href={s.href} className={btnPrimary}><s.icon className="size-4" aria-hidden="true" />{s.done ? "Open" : s.cta}</Link>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section aria-label="Key numbers" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: "Sales, 30 days", value: stats ? money(stats.usd) : "…", note: "Paid orders in USD" },
          { label: "Orders, 30 days", value: stats ? String(stats.recent) : "…", note: "Website and marketplaces" },
          { label: "To fulfil", value: stats ? String(stats.open) : "…", note: "Paid, not shipped yet", href: "/store/orders?view=unfulfilled" },
          { label: "Low stock", value: low ? String(low.length) : "…", note: "Options at or under their alert", href: "/store/inventory?view=low" },
        ].map((k) => {
          const body = (
            <>
              <div className="text-xs font-medium text-[#6b6280] dark:text-[#a59cb8]">{k.label}</div>
              <div className="mt-1 text-2xl font-semibold tracking-tight tabular-nums">{k.value}</div>
              <div className="mt-1 text-xs text-[#6b6280] dark:text-[#a59cb8]">{k.note}</div>
            </>
          );
          return k.href ? (
            <Link key={k.label} href={k.href} className={cn(card, "p-4 transition-colors hover:bg-[#f8f6fb] dark:hover:bg-[#1d1530]")}>{body}</Link>
          ) : (
            <div key={k.label} className={cn(card, "p-4")}>{body}</div>
          );
        })}
      </section>

      <div className="grid gap-4 lg:grid-cols-3">
        <section aria-labelledby="recent-orders" className={cn(card, "lg:col-span-2")}>
          <div className="flex items-center justify-between border-b border-black/5 px-4 py-3 dark:border-white/10">
            <h2 id="recent-orders" className="text-sm font-semibold">Latest orders</h2>
            <Link href="/store/orders" className="text-sm text-[#5b3df0] dark:text-[#7aa7ff]">All orders</Link>
          </div>
          {!orders ? (
            <p className="p-5 text-sm text-[#6b6280] dark:text-[#a59cb8]">Loading…</p>
          ) : orders.length === 0 ? (
            <div className="flex flex-col items-center gap-2 p-10 text-center">
              <ShoppingBag className="size-8 text-[#6b6280] dark:text-[#a59cb8]" aria-hidden="true" />
              <p className="text-sm text-[#6b6280] dark:text-[#a59cb8]">No orders yet. They show here from your website and marketplaces.</p>
            </div>
          ) : (
            <ul className="divide-y divide-black/5 dark:divide-white/10">
              {orders.slice(0, 6).map((o) => (
                <li key={o.key} className="flex items-center gap-3 px-5 py-3 text-sm">
                  <span className="w-20 flex-none font-medium">{o.number}</span>
                  <span className="min-w-0 flex-1 truncate">{o.buyer}<span className="text-[#6b6280] dark:text-[#a59cb8]">{o.country ? ` · ${o.country}` : ""}</span></span>
                  <span className="hidden rounded-full bg-[#f4f0f9] px-2 dark:bg-[#221a35] py-0.5 text-xs sm:inline">{sourceLabel(o.source)}</span>
                  <span className="w-24 flex-none text-right font-medium tabular-nums">{money(o.total, o.currency)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <div className="flex flex-col gap-4">
          <section aria-labelledby="stock" className={cn(card, "p-5")}>
            <div className="flex items-center justify-between">
              <h2 id="stock" className="text-sm font-semibold">Running low</h2>
              <Link href="/store/inventory" className="text-sm text-[#5b3df0] dark:text-[#7aa7ff]">Inventory</Link>
            </div>
            {!low ? (
              <p className="mt-3 text-sm text-[#6b6280] dark:text-[#a59cb8]">Loading…</p>
            ) : low.length === 0 ? (
              <p className="mt-3 flex items-center gap-2 text-sm text-[#6b6280] dark:text-[#a59cb8]"><Boxes className="size-4" aria-hidden="true" />Nothing is under its alert level.</p>
            ) : (
              <ul className="mt-3 flex flex-col gap-2 text-sm">
                {low.slice(0, 6).map(({ p, v }) => (
                  <li key={v.id} className="flex justify-between gap-3">
                    <span className="truncate">{p.name}{v.name !== "Default" ? ` · ${v.name}` : ""}</span>
                    <span className="font-semibold tabular-nums text-destructive">{Number(v.qty)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </StorePage>
  );
}
