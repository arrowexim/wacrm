"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

interface Row { key: string; leads: number; open: number; won: number; lost: number; wonValue: number; conversion: number }
interface Report { totals: Row; bySource: Row[]; byCountry: Row[] }

const RANGES = [
  { days: 30, label: "30 days" },
  { days: 90, label: "90 days" },
  { days: 365, label: "1 year" },
  { days: 0, label: "All time" },
];
const money = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;

/** Which sources and countries bring leads, wins and money. */
export function LeadReport() {
  const [days, setDays] = useState(90);
  const [r, setR] = useState<Report | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    fetch(`/api/leads/report?days=${days}`)
      .then(async (res) => {
        const j = await res.json();
        if (!res.ok) throw new Error(j.error ?? "Could not load the report");
        if (live) {
          setR(j);
          setError(null);
        }
      })
      .catch((e: Error) => live && setError(e.message));
    return () => {
      live = false;
    };
  }, [days]);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex gap-1.5">
        {RANGES.map((x) => (
          <button
            key={x.days}
            onClick={() => {
              setR(null);
              setDays(x.days);
            }}
            className={cn("h-8 rounded-full border px-3 text-xs font-semibold", days === x.days ? "border-primary bg-primary text-primary-foreground" : "bg-card")}
          >
            {x.label}
          </button>
        ))}
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
      {!r && !error && <Loader2 className="mx-auto mt-6 size-5 animate-spin text-muted-foreground" />}
      {r && (
        <>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {[
              { label: "Leads", value: r.totals.leads },
              { label: "Won", value: r.totals.won },
              { label: "Won value", value: money(r.totals.wonValue) },
              { label: "Win rate", value: `${r.totals.conversion}%` },
            ].map((k) => (
              <div key={k.label} className="rounded-2xl border bg-card p-3">
                <div className="text-xs text-muted-foreground">{k.label}</div>
                <div className="mt-1 text-xl font-bold">{k.value}</div>
              </div>
            ))}
          </div>
          <Table title="By source" rows={r.bySource} />
          <Table title="By country" rows={r.byCountry} />
          <p className="text-xs text-muted-foreground">Won value is the deal value on won leads. Set it on each lead, or it fills in when a quote is paid.</p>
        </>
      )}
    </div>
  );
}

function Table({ title, rows }: { title: string; rows: Row[] }) {
  const max = Math.max(1, ...rows.map((r) => r.leads));
  return (
    <section className="overflow-hidden rounded-2xl border bg-card">
      <div className="grid grid-cols-[minmax(0,1fr)_3rem_3rem_4.5rem_3.5rem] gap-2 border-b px-3 py-2 text-[11px] font-semibold text-muted-foreground">
        <span>{title}</span>
        <span className="text-right">Leads</span>
        <span className="text-right">Won</span>
        <span className="text-right">Value</span>
        <span className="text-right">Rate</span>
      </div>
      {rows.length === 0 && <p className="p-3 text-sm text-muted-foreground">No leads in this period.</p>}
      {rows.map((r) => (
        <div key={r.key} className="grid grid-cols-[minmax(0,1fr)_3rem_3rem_4.5rem_3.5rem] items-center gap-2 border-b px-3 py-2 text-sm last:border-0">
          <span className="min-w-0">
            <span className="block truncate font-medium">{r.key}</span>
            <span className="mt-1 block h-1.5 rounded-full bg-primary/70" style={{ width: `${Math.max(4, (r.leads / max) * 100)}%` }} />
          </span>
          <span className="text-right">{r.leads}</span>
          <span className="text-right">{r.won}</span>
          <span className="text-right">{r.wonValue ? money(r.wonValue) : "–"}</span>
          <span className="text-right">{r.conversion}%</span>
        </div>
      ))}
    </section>
  );
}
