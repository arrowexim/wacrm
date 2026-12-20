"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Search, Settings } from "lucide-react";
import { useTranslations } from "next-intl";
import { useAuth } from "@/hooks/use-auth";
import { useMenuPrefs } from "@/hooks/use-menu-prefs";
import { GROUPS, visibleModules, type Module } from "@/lib/navigation/modules";

const SETTINGS: Module = {
  id: "settings", labelKey: "settings", label: "Settings", hint: "Team, WhatsApp, AI, billing and your menu",
  icon: Settings, href: "/settings", group: "money", color: "#475569",
};

function Card({ m, label }: { m: Module; label: string }) {
  return (
    <Link
      href={m.href}
      className="group relative flex items-start gap-3.5 rounded-2xl border bg-card p-4 shadow-sm outline-none transition-all hover:-translate-y-0.5 hover:border-transparent hover:shadow-[0_18px_40px_-24px_rgb(79_70_229_/_0.55)] focus-visible:ring-2 focus-visible:ring-primary"
    >
      <span className="grid size-11 shrink-0 place-items-center rounded-xl transition-transform group-hover:scale-105" style={{ background: `${m.color}17`, color: m.color }}>
        <m.icon className="size-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold leading-tight text-foreground">{label}</span>
        <span className="mt-1 line-clamp-2 block text-[13px] leading-snug text-muted-foreground">{m.hint}</span>
      </span>
      <ArrowUpRight className="size-4 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
    </Link>
  );
}

/** Home screen: every app as a card, grouped like the menu, with search. */
export function AppLauncher() {
  const t = useTranslations("Sidebar");
  const { profile } = useAuth();
  const { prefs } = useMenuPrefs();
  const [q, setQ] = useState("");
  const [greeting] = useState(() => {
    const h = new Date().getHours();
    return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
  });
  const first = profile?.full_name?.trim().split(/\s+/)[0];

  const groups = useMemo(() => {
    const s = q.trim().toLowerCase();
    const all = [...visibleModules(prefs), SETTINGS];
    const match = (m: Module) => !s || `${m.label} ${t(m.labelKey)} ${m.hint}`.toLowerCase().includes(s);
    return [
      ...GROUPS.map((g) => ({ id: g.id as string, title: g.title, sub: g.sub, items: all.filter((m) => m.id !== "settings" && m.group === g.id && match(m)) })),
      { id: "setup", title: "Set up", sub: "Your workspace", items: match(SETTINGS) ? [SETTINGS] : [] },
    ].filter((g) => g.items.length);
  }, [prefs, q, t]);

  return (
    <div className="mx-auto w-full max-w-6xl pb-10">
      <section className="relative overflow-hidden rounded-3xl border bg-card/70 px-5 py-8 shadow-sm backdrop-blur sm:px-10 sm:py-12">
        <div aria-hidden className="pointer-events-none absolute -left-24 -top-28 size-80 rounded-full bg-blue-300/30 blur-3xl" />
        <div aria-hidden className="pointer-events-none absolute -right-24 -top-16 size-96 rounded-full bg-violet-300/35 blur-3xl" />
        <div aria-hidden className="pointer-events-none absolute -bottom-32 left-1/3 size-72 rounded-full bg-pink-200/40 blur-3xl" />
        <div className="relative">
          <span className="inline-flex rounded-full border border-indigo-100 bg-indigo-50 px-3 py-1 text-[11px] font-bold tracking-wider text-indigo-600 dark:border-indigo-400/20 dark:bg-indigo-400/10 dark:text-indigo-300">
            ALL YOUR APPS · ONE LOGIN
          </span>
          <h1 className="mt-4 text-3xl font-extrabold leading-tight tracking-tight sm:text-5xl" suppressHydrationWarning>
            {greeting}{first ? "," : ""} <span className="text-brand-hero">{first ?? "welcome back"}.</span>
          </h1>
          <p className="mt-2 max-w-xl text-muted-foreground">Pick an app, or search for anything.</p>
          <label className="relative mt-6 block w-full max-w-lg">
            <Search className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-muted-foreground" />
            <input
              autoFocus
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search apps…"
              aria-label="Search apps"
              className="h-12 w-full rounded-2xl border bg-card pl-12 pr-4 text-base shadow-sm outline-none focus:border-primary/50 focus:ring-4 focus:ring-primary/15"
            />
          </label>
        </div>
      </section>

      {groups.map((g) => (
        <section key={g.id} className="mt-8">
          <div className="mb-3 flex items-baseline gap-3 px-1">
            <h2 className="text-lg font-extrabold tracking-tight">{g.title}</h2>
            <p className="text-sm text-muted-foreground">{g.sub}</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {g.items.map((m) => <Card key={m.id} m={m} label={t(m.labelKey)} />)}
          </div>
        </section>
      ))}
      {groups.length === 0 && <p className="mt-10 text-center text-sm text-muted-foreground">No app matches “{q}”.</p>}

      <p className="mt-10 text-center text-xs text-muted-foreground">
        Missing an app? Turn it on in{" "}
        <Link href="/settings?tab=menu" className="font-medium text-primary hover:underline">Settings → Menu</Link>.
      </p>
    </div>
  );
}
