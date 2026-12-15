"use client";

// A list row you can swipe left to reveal quick actions, like the Shopify app.

import { useRef, useState } from "react";
import { cn } from "@/lib/utils";

export interface SwipeAction { label: string; onClick: () => void; className?: string }

export function SwipeRow({ actions, children }: { actions: SwipeAction[]; children: React.ReactNode }) {
  const [x, setX] = useState(0);
  const start = useRef<{ x: number; y: number; base: number; locked: boolean | null } | null>(null);
  const width = actions.length * 88;
  if (!actions.length) return <>{children}</>;
  return (
    <div className="relative overflow-hidden">
      <div className="absolute inset-y-0 right-0 flex" style={{ width }} aria-hidden={x === 0}>
        {actions.map((a) => (
          <button key={a.label} type="button" tabIndex={x === 0 ? -1 : 0} onClick={() => { setX(0); a.onClick(); }} className={cn("flex w-[88px] items-center justify-center text-[12px] font-semibold text-white", a.className ?? "bg-primary")}>{a.label}</button>
        ))}
      </div>
      <div
        className="relative bg-card transition-transform duration-150"
        style={{ transform: `translateX(${x}px)` }}
        onTouchStart={(e) => { start.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, base: x, locked: null }; }}
        onTouchMove={(e) => {
          const s = start.current;
          if (!s) return;
          const dx = e.touches[0].clientX - s.x;
          const dy = e.touches[0].clientY - s.y;
          if (s.locked === null && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) s.locked = Math.abs(dx) > Math.abs(dy);
          if (s.locked) setX(Math.max(-width, Math.min(0, s.base + dx)));
        }}
        onTouchEnd={() => { setX((v) => (v < -width / 2 ? -width : 0)); start.current = null; }}
        onClickCapture={(e) => { if (x !== 0) { e.preventDefault(); e.stopPropagation(); setX(0); } }}
      >
        {children}
      </div>
    </div>
  );
}
