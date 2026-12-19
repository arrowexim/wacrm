"use client";

// Phone Home, Shopify-style: today's sales, a 7-day chart, what needs doing,
// and the latest orders.

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, ArrowUpRight, BarChart3, Boxes, Mail, Store, Users, ClipboardList, FileText, Flame, Inbox, MessageCircle, Package, ShieldCheck, Sparkles } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { unify, useStoreData } from "@/components/store/store-data";
import { Card, Pill, SectionTitle, TodoRow, ago, money, SOURCE_LABEL } from "./ui";

interface Summary { open_chats: number; needs_you: number; unpaid_quotes: number; out_of_stock: number; tasks_due: number; hot_leads: number; paid_usd_month: number; profit_inr_month: number }

// Last numbers, shown at once when you come back to Home.
let summaryCache: Summary | null = null;

const dayKey = (d: Date) => d.toISOString().slice(0, 10);

export function ShopHome() {
  const { profile } = useAuth();
  const { web, market, channels } = useStoreData({ orders: true });
  const [sum, setSum] = useState<Summary | null>(summaryCache);
  const [review, setReview] = useState(0);
  const [now] = useState(() => Date.now());
  useEffect(() => {
    fetch("/api/mobile/summary").then((r) => r.json()).then((d) => { summaryCache = d; setSum(d); }).catch(() => {});
    fetch("/api/mail/drafts?status=pending").then((r) => r.json()).then((d) => setReview(d.pending ?? 0)).catch(() => {});
  }, []);

  const orders = useMemo(() => (web && market ? unify(web, market, channels) : null), [web, market, channels]);
  const today = dayKey(new Date(now));
  const stats = useMemo(() => {
    const days: { key: string; label: string; total: number; count: number }[] = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now - i * 86400000);
      days.push({ key: dayKey(d), label: d.toLocaleDateString("en-IN", { weekday: "narrow" }), total: 0, count: 0 });
    }
    for (const o of orders ?? []) {
      if (!o.paid || !o.when || o.currency !== "USD") continue;
      const day = days.find((x) => x.key === o.when.slice(0, 10));
      if (day) { day.total += Number(o.total ?? 0); day.count++; }
    }
    const t = days[6];
    const week = days.reduce((s, d) => s + d.total, 0);
    const prev = days[5].total;
    return { days, today: t, week, change: prev > 0 ? Math.round(((t.total - prev) / prev) * 100) : null, max: Math.max(1, ...days.map((d) => d.total)) };
  }, [orders, now]);
  const open = (orders ?? []).filter((o) => o.open);
  // Stocked products that ran low (made-to-order options are not counted).
  const low = sum?.out_of_stock ?? 0;
  const hour = new Date(now).getHours();
  const hello = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const first = (profile?.full_name ?? "").split(" ")[0];

  return (
    <div className="flex flex-col gap-4 pb-2">
      <p className="-mt-1 px-1 text-sm text-muted-foreground">{hello}{first ? `, ${first}` : ""} · {new Date(now).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "short" })}</p>

      {/* Sales hero */}
      <div className="relative overflow-hidden rounded-[28px] bg-gradient-to-br from-[#2563eb] via-[#4f46e5] to-[#7c3aed] p-5 text-white shadow-[0_24px_50px_-26px_rgba(109,76,255,.8)]">
        <div className="pointer-events-none absolute -right-10 -top-16 size-48 rounded-full bg-white/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-20 left-0 size-44 rounded-full bg-[#ffb4ec]/30 blur-3xl" />
        <div className="relative flex items-start justify-between">
          <div>
            <p className="text-xs font-medium uppercase tracking-[0.16em] text-white/75">Sales today</p>
            <p className="mt-1 text-[34px] font-bold leading-none tracking-tight">{orders ? money(stats.today.total) : "…"}</p>
            <p className="mt-1.5 flex items-center gap-1.5 text-xs text-white/70">
              {stats.today.count} order{stats.today.count === 1 ? "" : "s"}
              {stats.change !== null && <span className={stats.change >= 0 ? "font-semibold text-[#d9ffe9]" : "font-semibold text-[#ffe0e0]"}>{stats.change >= 0 ? "▲" : "▼"} {Math.abs(stats.change)}% vs yesterday</span>}
            </p>
          </div>
          <Link href="/app/analytics" className="flex items-center gap-1 rounded-full bg-white/20 px-3 backdrop-blur py-1.5 text-xs font-semibold">Analytics <ArrowUpRight className="size-3.5" /></Link>
        </div>
        <div className="relative mt-5 flex h-20 items-end gap-2">
          {stats.days.map((d) => (
            <div key={d.key} className="flex flex-1 flex-col items-center gap-1.5">
              <div className={`w-full rounded-lg ${d.key === today ? "bg-white shadow-[0_6px_16px_-6px_rgba(0,0,0,.35)]" : "bg-white/25"}`} style={{ height: `${Math.max(6, (d.total / stats.max) * 64)}px` }} title={`${d.key}: ${money(d.total)}`} />
              <span className={`text-[10px] ${d.key === today ? "font-bold text-white" : "text-white/65"}`}>{d.label}</span>
            </div>
          ))}
        </div>
        <div className="relative mt-4 grid grid-cols-2 gap-2 text-xs">
          <div className="rounded-2xl bg-white/15 p-3"><p className="text-white/75">Last 7 days</p><p className="mt-0.5 text-base font-bold">{money(stats.week)}</p></div>
          <div className="rounded-2xl bg-white/15 p-3"><p className="text-white/75">Quotes paid this month</p><p className="mt-0.5 text-base font-bold">{sum ? money(sum.paid_usd_month) : "…"}</p></div>
        </div>
      </div>

      {/* Quick stats */}
      <div className="grid grid-cols-4 gap-2">
        {([
          ["To fulfil", open.length, "/app/orders?f=open", Package],
          ["Chats", sum?.open_chats ?? 0, "/app/chats", MessageCircle],
          ["Low stock", low, "/app/products?f=low", Boxes],
          ["Hot leads", sum?.hot_leads ?? 0, "/app/leads", Flame],
        ] as const).map(([l, n, href, Icon]) => (
          <Link key={l} href={href} className="flex flex-col items-center gap-1 rounded-3xl border border-border/70 bg-card px-1 py-3 active:scale-[.98]">
            <Icon className="size-[18px] text-primary" />
            <span className="text-lg font-bold leading-none">{n}</span>
            <span className="text-[10.5px] text-muted-foreground">{l}</span>
          </Link>
        ))}
      </div>

      {/* Shortcuts */}
      <div className="grid grid-cols-5 gap-1">
        {([["Store", "/app/store", Store], ["Customers", "/app/customers", Users], ["Analytics", "/app/analytics", BarChart3], ["Review", "/app/review", ShieldCheck], ["Mail", "/mail", Mail]] as const).map(([l, href, Icon]) => (
          <Link key={l} href={href} className="flex flex-col items-center gap-1.5 text-[11px] font-medium">
            <span className="grid size-12 place-items-center rounded-2xl bg-gradient-to-br from-primary/15 to-fuchsia-500/10 text-primary"><Icon className="size-5" /></span>
            {l}
          </Link>
        ))}
      </div>

      {/* To do */}
      {(open.length > 0 || (sum?.needs_you ?? 0) > 0 || review > 0 || low > 0 || (sum?.unpaid_quotes ?? 0) > 0 || (sum?.tasks_due ?? 0) > 0) && (
        <div>
          <SectionTitle title="Things to do" />
          <Card className="divide-y divide-border/60 overflow-hidden">
            {open.length > 0 && <TodoRow icon={Package} tone="amber" label={`${open.length} order${open.length === 1 ? "" : "s"} to fulfil`} sub="Paid and waiting to ship" href="/app/orders?f=open" />}
            {(sum?.needs_you ?? 0) > 0 && <TodoRow icon={Inbox} tone="red" label={`${sum!.needs_you} chat${sum!.needs_you === 1 ? "" : "s"} need you`} sub="The AI handed these to a person" href="/app/chats?filter=needs" />}
            {review > 0 && <TodoRow icon={ShieldCheck} tone="violet" label={`${review} email repl${review === 1 ? "y" : "ies"} to review`} sub="Written by your mail agents" href="/app/review" />}
            {low > 0 && <TodoRow icon={AlertTriangle} tone="amber" label={`${low} item${low === 1 ? "" : "s"} low or out of stock`} href="/app/products?f=low" />}
            {(sum?.unpaid_quotes ?? 0) > 0 && <TodoRow icon={FileText} tone="gray" label={`${sum!.unpaid_quotes} quote${sum!.unpaid_quotes === 1 ? "" : "s"} waiting for payment`} href="/app/orders?tab=quotes" />}
            {(sum?.tasks_due ?? 0) > 0 && <TodoRow icon={ClipboardList} tone="gray" label={`${sum!.tasks_due} task${sum!.tasks_due === 1 ? "" : "s"} due today`} href="/app/tasks" />}
          </Card>
        </div>
      )}

      {/* Recent orders */}
      <div>
        <SectionTitle title="Recent orders" href="/app/orders" />
        <Card className="divide-y divide-border/60 overflow-hidden">
          {!orders && <p className="p-4 text-sm text-muted-foreground">Loading…</p>}
          {orders?.length === 0 && <p className="p-4 text-sm text-muted-foreground">No orders yet. They show up here from your store and marketplaces.</p>}
          {orders?.slice(0, 5).map((o) => (
            <Link key={o.key} href={`/app/orders/${o.key}`} className="flex items-center gap-3 px-4 py-3 active:bg-muted/60">
              <div className="min-w-0 flex-1">
                <p className="truncate text-[14px] font-semibold">{o.number} · {o.buyer}</p>
                <p className="truncate text-xs text-muted-foreground">{SOURCE_LABEL[o.source] ?? o.source} · {ago(o.when)}</p>
              </div>
              <div className="text-right">
                <p className="text-[14px] font-bold">{money(o.total, o.currency)}</p>
                {o.open ? <Pill tone="amber">Unfulfilled</Pill> : o.paid ? <Pill tone="green">Paid</Pill> : <Pill tone="gray">{o.payment}</Pill>}
              </div>
            </Link>
          ))}
        </Card>
      </div>

      <Link href="/app/brief" className="flex items-center gap-3 rounded-3xl border border-primary/25 bg-gradient-to-r from-primary/10 to-fuchsia-500/10 p-4">
        <Sparkles className="size-5 text-primary" />
        <span className="flex-1 text-sm"><b>Today&apos;s brief</b><span className="block text-xs text-muted-foreground">What happened and what to do next, by AI</span></span>
        <ArrowUpRight className="size-4 text-primary" />
      </Link>
    </div>
  );
}
