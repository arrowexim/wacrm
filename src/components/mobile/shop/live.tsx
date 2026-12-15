"use client";

// Phone app polish: pull down to refresh, and a chime + banner when a new
// order comes in while the app is open.

import { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

/** Wrap the scrolling area: pull down from the top to reload the screen. */
export function PullToRefresh({ children, className }: { children: React.ReactNode; className?: string }) {
  const ref = useRef<HTMLElement>(null);
  const start = useRef<number | null>(null);
  const [pull, setPull] = useState(0);
  const [busy, setBusy] = useState(false);
  return (
    <main
      ref={ref}
      className={className}
      onTouchStart={(e) => { start.current = (ref.current?.scrollTop ?? 1) <= 0 ? e.touches[0].clientY : null; }}
      onTouchMove={(e) => { if (start.current !== null) setPull(Math.max(0, Math.min(110, (e.touches[0].clientY - start.current) * 0.5))); }}
      onTouchEnd={() => {
        if (pull > 70 && !busy) { setBusy(true); window.location.reload(); }
        else setPull(0);
        start.current = null;
      }}
    >
      <div className="flex justify-center overflow-hidden transition-[height] duration-150" style={{ height: busy ? 44 : pull * 0.6 }} aria-hidden={!pull && !busy}>
        <span className={`mt-2 grid size-8 place-items-center rounded-full border bg-card shadow ${pull > 70 || busy ? "text-primary" : "text-muted-foreground"}`}>
          <Loader2 className={busy ? "size-4 animate-spin" : "size-4"} style={busy ? undefined : { transform: `rotate(${pull * 3}deg)` }} />
        </span>
      </div>
      {children}
    </main>
  );
}

function chime() {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    // Two soft notes, like a cash-register "ka-ching".
    ;[[988, 0], [1319, 0.12]].forEach(([f, t]) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = "sine";
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, ctx.currentTime + t);
      g.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + t + 0.45);
      o.connect(g).connect(ctx.destination);
      o.start(ctx.currentTime + t);
      o.stop(ctx.currentTime + t + 0.5);
    });
    setTimeout(() => void ctx.close(), 1200);
    navigator.vibrate?.([60, 40, 60]);
  } catch { /* no sound */ }
}

/** Checks for new paid orders every 90 seconds while the app is open. */
export function useNewOrderAlert() {
  useEffect(() => {
    let seen: Set<string> | null = null;
    let stop = false;
    const check = async () => {
      if (document.hidden) return;
      const [w, c] = await Promise.all([
        fetch("/api/site/orders?status=paid").then((r) => r.json()).catch(() => ({})),
        fetch("/api/channels").then((r) => r.json()).catch(() => ({})),
      ]);
      if (stop) return;
      type O = { id: string; number?: string | null; total?: number | null; buyer_name?: string | null };
      const all = [...((w.orders ?? []) as O[]), ...((c.orders ?? []) as O[])];
      const ids = new Set(all.map((o) => o.id));
      if (seen) {
        const fresh = all.filter((o) => !seen!.has(o.id));
        if (fresh.length) {
          chime();
          const o = fresh[0];
          toast.success(fresh.length > 1 ? `${fresh.length} new orders` : `New order ${o.number ?? ""}`, { description: [o.buyer_name, o.total != null ? `$${Number(o.total).toFixed(2)}` : null].filter(Boolean).join(" · ") });
        }
      }
      seen = ids;
    };
    void check();
    const t = setInterval(() => void check(), 90_000);
    return () => { stop = true; clearInterval(t); };
  }, []);
}
