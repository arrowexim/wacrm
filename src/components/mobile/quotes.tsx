"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { fetchJson, inr, usd } from "@/components/mobile/fetch-json";
import { ShipBox } from "@/components/mobile/ship-form";
import { cn } from "@/lib/utils";

interface Q {
  id: string;
  status: "draft" | "sent" | "paid" | "cancelled";
  total_usd: number;
  profit_inr: number | null;
  payment_url: string | null;
  carrier: string | null;
  tracking_number: string | null;
  created_at: string;
  items: { product: string; length?: number; qty: number }[];
  contact: { name: string | null; phone: string } | null;
}

const BADGE: Record<Q["status"], string> = {
  draft: "bg-muted text-muted-foreground",
  sent: "bg-primary/15 text-primary",
  paid: "bg-primary/15 text-primary",
  cancelled: "bg-muted text-muted-foreground",
};
const LABEL: Record<Q["status"], string> = { draft: "Draft", sent: "Link sent", paid: "Paid", cancelled: "Cancelled" };

/** Export quotations (the WhatsApp sales flow), shown under Orders → Quotes. */
export function MobileQuotes() {
  const [rows, setRows] = useState<Q[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = () =>
    fetchJson<{ quotations: Q[] }>("/api/export/quotations").then((r) => setRows(r.quotations), (e: Error) => setError(e.message));
  useEffect(() => {
    void load();
  }, []);

  const month = new Date().toISOString().slice(0, 7);
  const profit = (rows ?? []).filter((q) => q.status === "paid" && q.created_at.startsWith(month)).reduce((s, q) => s + Number(q.profit_inr ?? 0), 0);

  return (
    <div className="flex flex-col gap-3">
      <div className="rounded-2xl border bg-card p-3.5">
        <div className="text-xs text-muted-foreground">Profit, orders quoted this month</div>
        <div className="mt-1 text-xl font-bold text-primary">{inr(profit)}</div>
      </div>
      <Link href="/app/stores" className="flex items-center justify-between rounded-2xl border bg-card p-3.5 text-sm">
        <span>
          <b>Website store orders</b>
          <span className="block text-xs text-muted-foreground">Wix orders, buyers and stock</span>
        </span>
        <span className="text-primary">Open →</span>
      </Link>
      {error && <p className="text-sm text-destructive">{error}</p>}
      {!rows && !error && <Loader2 className="mx-auto mt-8 size-6 animate-spin text-muted-foreground" />}
      {rows?.length === 0 && <p className="text-center text-sm text-muted-foreground">No quotes yet.</p>}
      {rows?.map((q) => {
        const pieces = q.items.reduce((s, i) => s + Number(i.qty) * (i.product === "sample_kit" ? 3 : 1), 0);
        return (
          <div key={q.id} className="flex flex-col gap-1.5 rounded-2xl border bg-card p-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="truncate text-sm font-semibold">{q.contact ? q.contact.name || `+${q.contact.phone}` : "Buyer"}</span>
              <span className={cn("rounded-full px-2.5 py-1 text-[11px] font-semibold", BADGE[q.status])}>{LABEL[q.status]}</span>
            </div>
            <div className="text-[13px] text-muted-foreground">
              {pieces} pcs · {new Date(q.created_at).toLocaleDateString("en-IN")}
            </div>
            <div className="flex justify-between text-sm">
              <span className="font-bold">{usd(q.total_usd)}</span>
              {q.status === "paid" ? (
                <span className="text-primary">+{inr(q.profit_inr)}</span>
              ) : q.payment_url ? (
                <a href={q.payment_url} target="_blank" rel="noreferrer" className="text-primary">Payment link</a>
              ) : null}
            </div>
            {q.status === "paid" && (
              <ShipBox id={q.id} carrier={q.carrier} trackingNumber={q.tracking_number} onDone={() => void load()} />
            )}
          </div>
        );
      })}
      <Link href="/export" className="flex h-12 items-center justify-center rounded-2xl bg-primary text-[15px] font-semibold text-primary-foreground">
        + New quotation
      </Link>
    </div>
  );
}
