"use client";
import { PageHeroShell } from "@/components/layout/page-hero";

// App store: every connection and add-on, with what is set up.
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { APPS, APP_CATEGORIES, type AppCategory } from "@/lib/apps/catalog";

export default function AppsPage() {
  const [connected, setConnected] = useState<Record<string, boolean> | null>(null);
  const [cat, setCat] = useState<AppCategory | "All" | "Connected">("All");
  const [q, setQ] = useState("");
  useEffect(() => {
    fetch("/api/apps")
      .then((r) => (r.ok ? r.json() : { connected: {} }))
      .then((d) => setConnected(d.connected ?? {}))
      .catch(() => setConnected({}));
  }, []);
  const list = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    return APPS.filter((a) => (cat === "All" ? true : cat === "Connected" ? connected?.[a.id] : a.category === cat)).filter((a) => words.every((w) => `${a.name} ${a.description} ${a.category}`.toLowerCase().includes(w)));
  }, [cat, q, connected]);
  const count = connected ? APPS.filter((a) => connected[a.id]).length : 0;

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-5">
      <PageHeroShell className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Apps</h1>
          <p className="mt-1 text-sm text-muted-foreground">Connect OrchidBird to your channels, payments and tools. {connected ? `${count} of ${APPS.length} set up.` : ""}</p>
        </div>
        <label className="w-full max-w-xs">
          <span className="sr-only">Search apps</span>
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search apps" className="min-h-10 w-full rounded-lg border bg-background px-3 text-sm" />
        </label>
      </PageHeroShell>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Category">
        {(["All", "Connected", ...APP_CATEGORIES] as const).map((c) => (
          <button key={c} type="button" aria-pressed={cat === c} onClick={() => setCat(c)} className={`min-h-9 rounded-full border px-3 text-sm ${cat === c ? "border-foreground bg-foreground text-background" : ""}`}>
            {c}
          </button>
        ))}
      </div>
      {list.length === 0 ? (
        <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">No apps match.</p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {list.map((a) => {
            const on = connected?.[a.id];
            return (
              <li key={a.id} className="flex flex-col gap-3 rounded-2xl border bg-card p-4">
                <div className="flex items-center gap-3">
                  <span aria-hidden="true" className="inline-flex size-11 flex-none items-center justify-center rounded-xl text-xs font-bold text-white" style={{ background: a.color }}>{a.mark}</span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-semibold">{a.name}</div>
                    <div className="text-xs text-muted-foreground">{a.category}</div>
                  </div>
                  {connected && <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${on ? "bg-emerald-100 text-emerald-800" : "bg-muted text-muted-foreground"}`}>{on ? "Set up" : "Not set up"}</span>}
                </div>
                <p className="flex-1 text-sm text-muted-foreground">{a.description}</p>
                <Link href={a.href} className={`inline-flex min-h-10 items-center justify-center rounded-lg px-3 text-sm font-medium ${on ? "border" : "bg-foreground text-background"}`}>
                  {on ? "Manage" : "Set up"}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
