"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Loader2 } from "lucide-react";
import { fetchJson, inr } from "@/components/mobile/fetch-json";
import { cn } from "@/lib/utils";

interface StockRow { product: string; length: number; qty: number; avg_cost_inr: number; label: string }
interface StockRes { stock: StockRow[]; products: { code: string; label: string }[]; lengths: number[] }
interface Lot { id: string; code: string; grade: string; weight_kg: number; used_kg: number; output_kg: number }

export default function MobileStock() {
  const [data, setData] = useState<StockRes | null>(null);
  const [lots, setLots] = useState<Lot[]>([]);
  const [product, setProduct] = useState("straight_1b");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchJson<StockRes>("/api/export/stock").then(setData, (e: Error) => setError(e.message));
    fetchJson<{ lots: Lot[] }>("/api/export/lots").then((r) => setLots(r.lots), () => {});
  }, []);

  const withStock = useMemo(
    () => (data ? data.products.filter((p) => data.stock.some((s) => s.product === p.code)) : []),
    [data],
  );
  const shown = withStock.length ? withStock : data?.products.slice(0, 3) ?? [];

  if (error) return <p className="text-sm text-destructive">{error}</p>;
  if (!data) return <Loader2 className="mx-auto mt-10 size-6 animate-spin text-muted-foreground" />;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex gap-2 overflow-x-auto pb-1">
        {shown.map((p) => (
          <button
            key={p.code}
            onClick={() => setProduct(p.code)}
            className={cn(
              "min-h-10 flex-none rounded-full px-3.5 text-xs font-semibold",
              product === p.code ? "bg-primary text-primary-foreground" : "bg-card text-muted-foreground",
            )}
          >
            {p.label.replace("Raw Indian ", "").replace(" bundle", "")}
          </button>
        ))}
      </div>
      <div className="rounded-2xl border bg-card px-3.5 py-1">
        {data.lengths.map((len) => {
          const s = data.stock.find((x) => x.product === product && x.length === len);
          const qty = s?.qty ?? 0;
          return (
            <div key={len} className="flex items-center justify-between border-b py-2.5 text-sm last:border-0">
              <span>{len}&quot;</span>
              <span className="text-xs text-muted-foreground">{s ? `avg ${inr(s.avg_cost_inr)}` : ""}</span>
              <span className={cn("font-bold", qty <= 0 ? "text-destructive" : qty < 5 ? "text-destructive" : "")}>{qty} pcs</span>
            </div>
          );
        })}
      </div>
      {lots.slice(0, 3).map((l) => {
        const used = Number(l.used_kg);
        const pct = Math.min(100, (used / Number(l.weight_kg)) * 100);
        const yieldPct = used > 0 ? (Number(l.output_kg) / used) * 100 : null;
        return (
          <div key={l.id} className="flex flex-col gap-1.5 rounded-2xl border bg-card p-3.5">
            <div className="text-[13px] font-semibold">Lot {l.code} · {l.grade}&quot;</div>
            <div className="text-xs text-muted-foreground">
              Used {used.toFixed(1)} of {Number(l.weight_kg)} kg
              {yieldPct != null && ` · yield ${yieldPct.toFixed(0)}% · wastage ${(used - Number(l.output_kg)).toFixed(1)} kg`}
            </div>
            <div className="h-2 rounded bg-muted"><div className="h-2 rounded bg-primary" style={{ width: `${pct}%` }} /></div>
          </div>
        );
      })}
      <Link href="/export" className="flex h-12 items-center justify-center rounded-2xl border border-primary text-[15px] font-semibold text-primary">
        Record production batch
      </Link>
    </div>
  );
}
