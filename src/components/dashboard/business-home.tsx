"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  ArrowRight, Bell, Bot, Boxes, CircleDollarSign, ClipboardList, Flame, Loader2, MessageSquare, Package, Plus,
  Receipt, Target, TrendingUp, UserRound, type LucideIcon,
} from "lucide-react";
import { fetchJson, inr, usd } from "@/components/mobile/fetch-json";
import { cn } from "@/lib/utils";

interface Summary {
  open_chats: number;
  needs_you: number;
  bot_replies_today: number;
  unpaid_quotes: number;
  out_of_stock: number;
  tasks_due: number;
  hot_leads: number;
  paid_orders_month: number;
  paid_usd_month: number;
  profit_inr_month: number;
  fx: { inr_per_usd: number };
}

interface LeadLite {
  id: string;
  name: string | null;
  company: string | null;
  phone: string | null;
  email: string | null;
  country: string | null;
  score: "hot" | "warm" | "cold";
  status: string;
  ai_next_step: string | null;
  interest: string | null;
  next_followup_at: string | null;
}

/** Links differ between the computer and the phone app. */
const LINKS = {
  web: { tasks: "/tasks", leads: "/leads", lead: (id: string) => `/leads/${id}`, chats: "/inbox", needs: "/inbox", orders: "/export", stock: "/store/inventory", alerts: "/notifications" },
  app: { tasks: "/app/tasks", leads: "/app/leads", lead: (id: string) => `/app/leads/${id}`, chats: "/app/chats", needs: "/app/chats?filter=needs", orders: "/app/orders", stock: "/app/products", alerts: "/app/alerts" },
};

function greeting(d: Date) {
  const h = d.getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

export function BusinessHome({ surface, name, greet = false }: { surface: "web" | "app"; name?: string | null; greet?: boolean }) {
  const L = LINKS[surface];
  const [s, setS] = useState<Summary | null>(null);
  const [leads, setLeads] = useState<LeadLite[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [now] = useState(() => Date.now());

  useEffect(() => {
    fetchJson<Summary>("/api/mobile/summary").then(setS, (e: Error) => setError(e.message));
    fetchJson<{ leads: LeadLite[] }>("/api/leads").then((j) => setLeads(j.leads), () => setLeads([]));
  }, []);

  if (error) return <p className="text-sm text-destructive">{error}</p>;
  if (!s) return <Loader2 className="mx-auto mt-10 size-6 animate-spin text-muted-foreground" />;

  const open = (leads ?? []).filter((l) => !["won", "lost"].includes(l.status));
  const due = open.filter((l) => l.next_followup_at && new Date(l.next_followup_at).getTime() <= now);
  const focus = [...open]
    .sort((a, b) => rank(b, now) - rank(a, now))
    .slice(0, surface === "web" ? 6 : 4);

  const money: { label: string; value: string; sub?: string; icon: LucideIcon; tone: string }[] = [
    { label: "Paid this month", value: usd(s.paid_usd_month), sub: `${s.paid_orders_month} order${s.paid_orders_month === 1 ? "" : "s"}`, icon: CircleDollarSign, tone: "text-emerald-500 bg-emerald-500/10" },
    { label: "Profit this month", value: inr(s.profit_inr_month), sub: `₹${Number(s.fx.inr_per_usd).toFixed(2)} / $ today`, icon: TrendingUp, tone: "text-primary bg-primary/10" },
    { label: "Open chats", value: String(s.open_chats), sub: `${s.bot_replies_today} AI replies today`, icon: MessageSquare, tone: "text-sky-500 bg-sky-500/10" },
    { label: "Open leads", value: String(open.length), sub: `${s.hot_leads} hot`, icon: Target, tone: "text-orange-500 bg-orange-500/10" },
  ];

  const needs: { label: string; count: number; href: string; icon: LucideIcon }[] = [
    { label: "Chats handed to you", count: s.needs_you, href: L.needs, icon: UserRound },
    { label: "Leads to follow up today", count: due.length, href: L.leads, icon: Bell },
    { label: "Tasks due today", count: s.tasks_due, href: L.tasks, icon: ClipboardList },
    { label: "Quotes waiting for payment", count: s.unpaid_quotes, href: L.orders, icon: Receipt },
    { label: "Items low or out of stock", count: s.out_of_stock, href: L.stock, icon: Boxes },
  ];
  const needsCount = needs.reduce((a, n) => a + (n.count > 0 ? 1 : 0), 0);

  const quick: { label: string; href: string; icon: LucideIcon }[] = [
    { label: "New quote", href: "/export", icon: Plus },
    { label: "Add lead", href: L.leads, icon: Target },
    { label: "Stock in / out", href: L.stock, icon: Package },
    { label: "AI agent", href: "/agents", icon: Bot },
  ];

  return (
    <div className="flex flex-col gap-4">
      {greet && (
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            {greeting(new Date(now))}
            {name ? `, ${name.split(" ")[0]}` : ""}
          </h1>
          <p className="text-sm text-muted-foreground">
            {needsCount ? `${needsCount} thing${needsCount === 1 ? "" : "s"} need${needsCount === 1 ? "s" : ""} you today.` : "All clear. Nothing is waiting for you."}
          </p>
        </div>
      )}

      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4 lg:gap-3">
        {money.map((k) => (
          <div key={k.label} className="rounded-2xl border bg-card p-3.5 lg:p-4">
            <div className="flex items-center gap-2">
              <span className={cn("flex size-7 items-center justify-center rounded-lg", k.tone)}>
                <k.icon className="size-4" aria-hidden="true" />
              </span>
              <span className="text-xs text-muted-foreground">{k.label}</span>
            </div>
            <div className="mt-2 text-xl font-bold tracking-tight lg:text-2xl">{k.value}</div>
            {k.sub && <div className="text-[11.5px] text-muted-foreground">{k.sub}</div>}
          </div>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
        <section className="flex flex-col gap-2">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Needs you</h2>
          <div className="overflow-hidden rounded-2xl border bg-card">
            {needs.map((n, i) => (
              <Link
                key={n.label}
                href={n.href}
                className={cn("flex min-h-12 items-center gap-3 px-4 py-2.5 text-sm hover:bg-muted/50", i > 0 && "border-t")}
              >
                <n.icon className={cn("size-4", n.count > 0 ? "text-destructive" : "text-muted-foreground")} aria-hidden="true" />
                <span className="flex-1">{n.label}</span>
                <span
                  className={cn(
                    "min-w-7 rounded-full px-2 py-0.5 text-center text-xs font-bold",
                    n.count > 0 ? "bg-destructive/15 text-destructive" : "text-muted-foreground",
                  )}
                >
                  {n.count}
                </span>
              </Link>
            ))}
          </div>

          <h2 className="mt-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Quick actions</h2>
          <div className="grid grid-cols-2 gap-2">
            {quick.map((q) => (
              <Link key={q.label} href={q.href} className="flex h-12 items-center justify-center gap-2 rounded-2xl border bg-card text-sm font-semibold text-primary hover:bg-primary/5">
                <q.icon className="size-4" aria-hidden="true" /> {q.label}
              </Link>
            ))}
          </div>
        </section>

        <section className="flex flex-col gap-2">
          <div className="flex items-baseline justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Leads to work on</h2>
            <Link href={L.leads} className="flex items-center gap-1 text-xs font-semibold text-primary">
              All leads <ArrowRight className="size-3" />
            </Link>
          </div>
          {!leads && <Loader2 className="mx-auto my-6 size-5 animate-spin text-muted-foreground" />}
          {leads && focus.length === 0 && (
            <p className="rounded-2xl border bg-card p-4 text-sm text-muted-foreground">No open leads. New WhatsApp buyers and enquiries land here.</p>
          )}
          {focus.map((l) => {
            const isDue = !!l.next_followup_at && new Date(l.next_followup_at).getTime() <= now;
            return (
              <Link key={l.id} href={L.lead(l.id)} className="flex items-center gap-3 rounded-2xl border bg-card px-4 py-3 hover:bg-muted/50">
                <span
                  className={cn(
                    "flex size-9 flex-none items-center justify-center rounded-full text-sm font-bold uppercase",
                    l.score === "hot" ? "bg-destructive/15 text-destructive" : l.score === "warm" ? "bg-amber-500/15 text-amber-600" : "bg-muted text-muted-foreground",
                  )}
                >
                  {l.score === "hot" ? <Flame className="size-4" /> : (l.name || l.company || "?").slice(0, 1)}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className="truncate text-sm font-semibold">{l.name || l.company || l.phone || l.email}</span>
                    {isDue && <span className="rounded-full bg-destructive/15 px-1.5 py-0.5 text-[10px] font-bold text-destructive">Follow up</span>}
                  </span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {l.ai_next_step ? `→ ${l.ai_next_step}` : [l.country, l.interest].filter(Boolean).join(" · ") || l.status}
                  </span>
                </span>
                <ArrowRight className="size-4 flex-none text-muted-foreground" />
              </Link>
            );
          })}
        </section>
      </div>
    </div>
  );
}

/** Due follow-ups first, then hot, then warm. */
function rank(l: LeadLite, now: number): number {
  const due = l.next_followup_at && new Date(l.next_followup_at).getTime() <= now ? 100 : 0;
  return due + (l.score === "hot" ? 20 : l.score === "warm" ? 10 : 0);
}
