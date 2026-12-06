"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { fetchJson, inr, usd } from "@/components/mobile/fetch-json";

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

export default function MobileHome() {
  const [s, setS] = useState<Summary | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchJson<Summary>("/api/mobile/summary").then(setS, (e: Error) => setError(e.message));
  }, []);

  if (error) return <p className="text-sm text-destructive">{error}</p>;
  if (!s) return <Loader2 className="mx-auto mt-10 size-6 animate-spin text-muted-foreground" />;

  const kpis = [
    { label: "Open chats", value: String(s.open_chats) },
    { label: "Bot replies today", value: String(s.bot_replies_today), cls: "text-primary" },
    { label: `Paid this month (${s.paid_orders_month})`, value: usd(s.paid_usd_month), cls: "text-primary" },
    { label: "Profit this month", value: inr(s.profit_inr_month), cls: "text-primary" },
  ];
  const todo = [
    { label: "Tasks due today", count: s.tasks_due, href: "/app/tasks" },
    { label: "Hot leads to win", count: s.hot_leads, href: "/app/leads" },
    { label: "Chats handed to you", count: s.needs_you, href: "/app/chats?filter=needs" },
    { label: "Quotes waiting for payment", count: s.unpaid_quotes, href: "/app/orders" },
    { label: "Items low or out of stock", count: s.out_of_stock, href: "/app/stock" },
  ];
  const quick = [
    { label: "+ New quote", href: "/export" },
    { label: "Stock in / out", href: "/app/stock" },
    { label: "+ Lead", href: "/app/leads" },
    { label: "AI Agent", href: "/agents" },
  ];

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-2.5">
        {kpis.map((k) => (
          <div key={k.label} className="rounded-2xl border bg-card p-3.5">
            <div className="text-xs text-muted-foreground">{k.label}</div>
            <div className={`mt-1 text-xl font-bold ${k.cls ?? ""}`}>{k.value}</div>
          </div>
        ))}
      </div>
      <h2 className="mt-1 text-xs font-semibold tracking-wide text-muted-foreground">NEEDS YOU</h2>
      {todo.map((t) => (
        <Link key={t.label} href={t.href} className="flex min-h-12 items-center justify-between rounded-2xl border bg-card px-4 text-sm">
          <span>{t.label}</span>
          <span className={t.count > 0 ? "font-bold text-destructive" : "text-muted-foreground"}>{t.count}</span>
        </Link>
      ))}
      <h2 className="mt-1 text-xs font-semibold tracking-wide text-muted-foreground">QUICK ACTIONS</h2>
      <div className="grid grid-cols-2 gap-2.5">
        {quick.map((q) => (
          <Link key={q.label} href={q.href} className="flex h-12 items-center justify-center rounded-2xl border bg-card text-sm font-semibold text-primary">
            {q.label}
          </Link>
        ))}
      </div>
      <p className="text-center text-xs text-muted-foreground">Today&apos;s rate ₹{Number(s.fx.inr_per_usd).toFixed(2)} / $</p>
    </div>
  );
}
