"use client";

// The top of every CRM page, in the homepage's style: a soft panel with
// blue, violet and pink glows, the app's coloured icon, a bold title, a
// one-line description and the page's main buttons on the right.

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { Settings } from "lucide-react";
import { MODULES, type Module } from "@/lib/navigation/modules";

const EXTRA: Module[] = [
  { id: "settings", labelKey: "settings", label: "Settings", hint: "", icon: Settings, href: "/settings", group: "money", color: "#475569" },
];

function moduleFor(pathname: string): Module | undefined {
  return [...MODULES, ...EXTRA].sort((a, b) => b.href.length - a.href.length).find((m) => pathname === m.href || pathname.startsWith(m.href + "/"));
}

export function PageHero({
  title,
  description,
  actions,
  icon,
  color,
  eyebrow,
  children,
  className = "",
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  /** Defaults to the current app's icon and colour. */
  icon?: Module["icon"];
  color?: string;
  eyebrow?: ReactNode;
  /** Extra content under the title row (stats, tabs). */
  children?: ReactNode;
  className?: string;
}) {
  const pathname = usePathname();
  const mod = moduleFor(pathname);
  const Icon = icon ?? mod?.icon;
  const c = color ?? mod?.color ?? "#4f46e5";
  return (
    <section className={`relative mb-6 overflow-hidden rounded-3xl border bg-card/70 p-5 shadow-sm backdrop-blur sm:p-6 ${className}`}>
      <div aria-hidden className="pointer-events-none absolute -left-20 -top-24 size-64 rounded-full bg-blue-300/25 blur-3xl dark:bg-blue-500/10" />
      <div aria-hidden className="pointer-events-none absolute -right-16 -top-20 size-72 rounded-full bg-violet-300/30 blur-3xl dark:bg-violet-500/15" />
      <div aria-hidden className="pointer-events-none absolute -bottom-28 left-1/3 size-56 rounded-full bg-pink-200/35 blur-3xl dark:bg-pink-500/10" />
      <div className="relative flex flex-wrap items-center gap-4">
        {Icon && (
          <span className="grid size-12 shrink-0 place-items-center rounded-2xl shadow-sm" style={{ background: `linear-gradient(135deg, ${c}, ${c}cc)`, color: "#fff", boxShadow: `0 10px 24px -12px ${c}` }}>
            <Icon className="size-6" />
          </span>
        )}
        <div className="min-w-0 flex-1">
          {eyebrow && <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-muted-foreground">{eyebrow}</p>}
          <h1 className="truncate text-2xl font-extrabold tracking-tight text-foreground sm:text-3xl">{title}</h1>
          {description && <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{description}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {children && <div className="relative mt-5">{children}</div>}
    </section>
  );
}

/** The same panel around a page's own header row (title block plus
 *  buttons), for pages that lay out their header themselves. */
export function PageHeroShell({ className = "", children }: { className?: string; children: ReactNode }) {
  const pathname = usePathname();
  const mod = moduleFor(pathname);
  const c = mod?.color ?? "#4f46e5";
  return (
    <section className="page-hero relative overflow-hidden rounded-3xl border bg-card/70 p-5 shadow-sm backdrop-blur sm:p-6">
      <div aria-hidden className="pointer-events-none absolute -left-20 -top-24 size-64 rounded-full bg-blue-300/25 blur-3xl dark:bg-blue-500/10" />
      <div aria-hidden className="pointer-events-none absolute -right-16 -top-20 size-72 rounded-full bg-violet-300/30 blur-3xl dark:bg-violet-500/15" />
      <div aria-hidden className="pointer-events-none absolute -bottom-28 left-1/3 size-56 rounded-full bg-pink-200/35 blur-3xl dark:bg-pink-500/10" />
      <div className="relative flex items-start gap-4">
        {mod && (
          <span className="grid size-12 shrink-0 place-items-center rounded-2xl" style={{ background: `linear-gradient(135deg, ${c}, ${c}cc)`, color: "#fff", boxShadow: `0 10px 24px -12px ${c}` }}>
            <mod.icon className="size-6" />
          </span>
        )}
        <div className={`min-w-0 flex-1 ${className}`}>{children}</div>
      </div>
    </section>
  );
}
