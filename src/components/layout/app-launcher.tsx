"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Search, Settings } from "lucide-react";
import { useMenuPrefs } from "@/hooks/use-menu-prefs";
import { GROUPS, visibleModules, type Module } from "@/lib/navigation/modules";

/** One colour per app, like Odoo's home screen. */
const COLORS: Record<string, string> = {
  dashboard: "from-violet-500 to-purple-700",
  brief: "from-amber-400 to-orange-500",
  notifications: "from-rose-500 to-red-600",
  tasks: "from-sky-500 to-blue-600",
  inbox: "from-emerald-500 to-green-700",
  leads: "from-fuchsia-500 to-pink-600",
  buyers: "from-indigo-500 to-violet-600",
  contacts: "from-cyan-500 to-teal-600",
  outbox: "from-teal-500 to-emerald-600",
  agents: "from-purple-500 to-indigo-700",
  broadcasts: "from-orange-500 to-red-500",
  "email-campaigns": "from-blue-500 to-indigo-600",
  social: "from-pink-500 via-fuchsia-500 to-violet-600",
  ads: "from-orange-500 via-amber-500 to-yellow-400",
  share: "from-pink-500 to-rose-600",
  automations: "from-yellow-400 to-amber-600",
  products: "from-lime-500 to-green-600",
  channels: "from-teal-400 to-cyan-600",
  export: "from-amber-500 to-orange-700",
  invoices: "from-violet-400 to-fuchsia-600",
  finance: "from-green-500 to-emerald-700",
  analytics: "from-blue-400 to-sky-600",
  settings: "from-slate-500 to-slate-700",
};
const fallback = "from-violet-500 to-purple-700";

function Tile({ href, label, hint, color, Icon }: { href: string; label: string; hint: string; color: string; Icon: Module["icon"] }) {
  return (
    <Link href={href} title={hint} className="group flex flex-col items-center gap-2 rounded-2xl p-2 outline-none focus-visible:ring-2 focus-visible:ring-primary">
      <span
        className={`flex size-16 items-center justify-center rounded-2xl bg-gradient-to-br ${color} text-white shadow-md transition-transform duration-150 group-hover:-translate-y-0.5 group-hover:shadow-lg sm:size-[72px]`}
      >
        <Icon className="size-8" strokeWidth={1.75} />
      </span>
      <span className="line-clamp-2 text-center text-xs font-medium leading-tight sm:text-sm">{label}</span>
    </Link>
  );
}

/** Odoo-style home: every app as a big icon, with search. */
export function AppLauncher() {
  const { prefs } = useMenuPrefs();
  const [q, setQ] = useState("");
  const [greeting] = useState(() => {
    const h = new Date().getHours();
    return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
  });

  const apps = useMemo(() => {
    const order = new Map(GROUPS.map((g, i) => [g.id, i]));
    const list = visibleModules(prefs).sort((a, b) => (order.get(a.group) ?? 0) - (order.get(b.group) ?? 0));
    const s = q.trim().toLowerCase();
    return s ? list.filter((m) => `${m.label} ${m.hint}`.toLowerCase().includes(s)) : list;
  }, [prefs, q]);
  const showSettings = !q.trim() || "settings menu team billing ai".includes(q.trim().toLowerCase());

  return (
    <div className="mx-auto flex min-h-full w-full max-w-4xl flex-col items-center px-4 py-8 sm:py-12">
      <h1 className="text-xl font-semibold sm:text-2xl" suppressHydrationWarning>{greeting}</h1>
      <p className="mt-1 text-sm text-muted-foreground">Pick an app to start</p>

      <label className="relative mt-6 w-full max-w-md">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <input
          autoFocus
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search apps…"
          aria-label="Search apps"
          className="h-11 w-full rounded-full border bg-card pl-10 pr-4 text-sm shadow-sm outline-none focus:ring-2 focus:ring-primary/40"
        />
      </label>

      <div className="mt-8 grid w-full grid-cols-3 gap-x-2 gap-y-5 sm:grid-cols-4 md:grid-cols-6">
        {apps.map((m) => (
          <Tile key={m.id} href={m.href} label={m.label} hint={m.hint} color={COLORS[m.id] ?? fallback} Icon={m.icon} />
        ))}
        {showSettings && <Tile href="/settings" label="Settings" hint="Team, menu, AI, WhatsApp and more" color={COLORS.settings} Icon={Settings} />}
      </div>
      {apps.length === 0 && !showSettings && <p className="mt-8 text-sm text-muted-foreground">No app matches “{q}”.</p>}

      <p className="mt-10 text-center text-xs text-muted-foreground">
        Missing an app? Turn it on in{" "}
        <Link href="/settings?tab=menu" className="underline">
          Settings → Menu
        </Link>
        .
      </p>
    </div>
  );
}
