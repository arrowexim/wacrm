"use client";

// One screen with what happened since yesterday and what needs you today.

import Link from "next/link";
import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

interface Brief {
  new_leads_24h: number;
  hot_leads_open: number;
  tasks_due: number;
  unpaid_quotes: { count: number; usd: number };
  paid_24h: { count: number; usd: number };
  unpaid_invoices: number;
  open_complaints: number;
  late_production: number;
  received_24h_inr: number;
  low_stock: number;
  inr_per_usd: number | null;
}

const usd = (n: number) => `$${Number(n).toLocaleString("en", { maximumFractionDigits: 0 })}`;
const inr = (n: number) => `₹${Number(n).toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;

export function DailyBrief({ base = "" }: { base?: string }) {
  const [b, setB] = useState<Brief | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    (async () => {
      const res = await fetch("/api/brief");
      const body = await res.json().catch(() => ({}));
      if (!res.ok) setError(body?.error ?? "Could not load the brief.");
      else setB(body);
    })();
  }, []);
  if (error) return <p className="text-sm text-destructive">{error}</p>;
  if (!b) return <Loader2 className="mx-auto size-5 animate-spin text-muted-foreground" />;

  const needs = [
    { n: b.tasks_due, label: "tasks due today or overdue", href: `${base}/tasks` },
    { n: b.hot_leads_open, label: "hot leads not yet quoted", href: `${base}/leads` },
    { n: b.open_complaints, label: "open complaints", href: `${base}/complaints` },
    { n: b.late_production, label: "production orders past their due date", href: `${base}/production` },
    { n: b.low_stock, label: "products at or below their low-stock level", href: base ? `${base}/stock` : "/products" },
    { n: b.unpaid_invoices, label: "commercial invoices not marked paid", href: `${base}/invoices` },
  ].filter((x) => x.n > 0);

  const tiles = [
    { k: "New leads (24h)", v: String(b.new_leads_24h) },
    { k: "Paid (24h)", v: b.paid_24h.count ? `${usd(b.paid_24h.usd)} · ${b.paid_24h.count}` : "0" },
    { k: "Received (24h)", v: inr(b.received_24h_inr) },
    { k: "Quotes awaiting payment", v: b.unpaid_quotes.count ? `${usd(b.unpaid_quotes.usd)} · ${b.unpaid_quotes.count}` : "0" },
  ];

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-2">
        {tiles.map((t) => (
          <div key={t.k} className="rounded-2xl border bg-card p-3">
            <div className="text-[11px] text-muted-foreground">{t.k}</div>
            <div className="text-lg font-bold">{t.v}</div>
          </div>
        ))}
      </div>
      <div className="rounded-2xl border bg-card p-3">
        <div className="mb-1 text-sm font-semibold">{needs.length ? "Needs you today" : "Nothing needs you right now"}</div>
        <ul className="flex flex-col">
          {needs.map((x) => (
            <li key={x.label}>
              <Link href={x.href} className={cn("flex items-center gap-2 border-t py-2 text-sm")}>
                <span className="flex size-7 flex-none items-center justify-center rounded-full bg-primary/15 text-xs font-bold text-primary">{x.n}</span>
                <span>{x.label}</span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
      {b.inr_per_usd && <p className="text-xs text-muted-foreground">Today&apos;s rate: ₹{b.inr_per_usd.toFixed(2)} per US dollar. Quotes awaiting payment counts the last 14 days.</p>}
    </div>
  );
}
