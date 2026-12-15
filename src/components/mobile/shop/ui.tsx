"use client";

// Building blocks for the Shopify-style phone app.

import Link from "next/link";
import { ChevronRight, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export function Card({ className, children }: { className?: string; children: React.ReactNode }) {
  return <div className={cn("rounded-3xl border border-border/60 bg-card shadow-[var(--shadow-card)]", className)}>{children}</div>;
}

export function SectionTitle({ title, href, cta = "See all" }: { title: string; href?: string; cta?: string }) {
  return (
    <div className="flex items-end justify-between px-1 pb-2 pt-1">
      <h2 className="text-[15px] font-bold">{title}</h2>
      {href && <Link href={href} className="text-[13px] font-semibold text-primary">{cta}</Link>}
    </div>
  );
}

export function Chips<T extends string>({ value, options, onChange }: { value: T; options: readonly (readonly [T, string, number?])[]; onChange: (v: T) => void }) {
  return (
    <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
      {options.map(([k, l, n]) => (
        <button
          key={k}
          type="button"
          aria-pressed={value === k}
          onClick={() => onChange(k)}
          className={cn(
            "flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-medium transition",
            value === k ? "border-primary bg-primary text-primary-foreground shadow-[0_6px_16px_-8px_var(--primary)]" : "border-border/70 bg-card text-foreground",
          )}
        >
          {l}
          {n ? <span className={cn("rounded-full px-1.5 text-[11px]", value === k ? "bg-background/20" : "bg-muted")}>{n}</span> : null}
        </button>
      ))}
    </div>
  );
}

const TONES = {
  green: "bg-emerald-500/12 text-emerald-600 dark:text-emerald-400",
  amber: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
  red: "bg-red-500/12 text-red-600 dark:text-red-400",
  gray: "bg-muted text-muted-foreground",
  violet: "bg-primary/12 text-primary",
} as const;
export type Tone = keyof typeof TONES;
export function Pill({ tone, children }: { tone: Tone; children: React.ReactNode }) {
  return <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold", TONES[tone])}>{children}</span>;
}

export function TodoRow({ icon: Icon, label, sub, href, tone = "violet" }: { icon: LucideIcon; label: string; sub?: string; href: string; tone?: Tone }) {
  return (
    <Link href={href} className="flex items-center gap-3 px-4 py-3.5 active:bg-muted/60">
      <span className={cn("grid size-9 shrink-0 place-items-center rounded-2xl", TONES[tone])}><Icon className="size-[18px]" /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-[14px] font-semibold">{label}</span>
        {sub && <span className="block truncate text-xs text-muted-foreground">{sub}</span>}
      </span>
      <ChevronRight className="size-4 text-muted-foreground" />
    </Link>
  );
}

export function Empty({ icon: Icon, title, sub }: { icon: LucideIcon; title: string; sub?: string }) {
  return (
    <div className="flex flex-col items-center px-6 py-14 text-center">
      <span className="grid size-14 place-items-center rounded-3xl bg-muted"><Icon className="size-6 text-muted-foreground" /></span>
      <p className="mt-3 font-semibold">{title}</p>
      {sub && <p className="mt-1 text-sm text-muted-foreground">{sub}</p>}
    </div>
  );
}

export function money(n: number | null | undefined, currency = "USD") {
  if (n == null || !Number.isFinite(Number(n))) return "—";
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency, maximumFractionDigits: Number(n) >= 1000 ? 0 : 2 }).format(Number(n));
  } catch {
    return `${currency} ${Number(n).toFixed(2)}`;
  }
}

export function ago(iso: string) {
  if (!iso) return "";
  const s = (Date.now() - Date.parse(iso)) / 1000;
  if (s < 60) return "now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 7 * 86400) return `${Math.floor(s / 86400)}d ago`;
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

export const SOURCE_LABEL: Record<string, string> = {
  website: "Online store", wix: "Wix", shopify: "Shopify", etsy: "Etsy", ebay: "eBay", amazon: "Amazon", walmart: "Walmart",
  woocommerce: "WooCommerce", tiktok: "TikTok Shop", bigcommerce: "BigCommerce", squarespace: "Squarespace",
};
