"use client";

import Link from "next/link";
import { BarChart3, Bell, FileText, LayoutList, MessageCircle, Settings, Store, Users, UsersRound, Zap, type LucideIcon } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { useMenuPrefs } from "@/hooks/use-menu-prefs";
import { groupedModules } from "@/lib/navigation/modules";

// Every section this business uses, grouped like the computer menu.
// Sections turned off in Settings → Menu don't show here either.
const SETTINGS: { label: string; icon: LucideIcon; href: string; admin?: boolean }[] = [
  { label: "WhatsApp", icon: MessageCircle, href: "/settings?tab=whatsapp" },
  { label: "Templates", icon: FileText, href: "/settings?tab=templates" },
  { label: "Quick replies", icon: Zap, href: "/settings?tab=quick-replies" },
  { label: "Alert settings", icon: Bell, href: "/app/alerts/settings" },
  { label: "Team members", icon: UsersRound, href: "/settings?tab=members" },
  { label: "Menu", icon: LayoutList, href: "/settings?tab=menu", admin: true },
  { label: "All settings", icon: Settings, href: "/settings" },
];

const tile = "flex min-h-[76px] flex-col items-center justify-center gap-1.5 rounded-2xl border bg-card px-1.5 py-3";

export default function MobileMore() {
  const { prefs } = useMenuPrefs();
  const { accountRole } = useAuth();
  const isAdmin = accountRole === "owner" || accountRole === "admin";
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-3 gap-2">
        {([["Store", "/app/store", Store], ["Customers", "/app/customers", Users], ["Analytics", "/app/analytics", BarChart3]] as const).map(([l, href, Icon]) => (
          <Link key={l} href={href} className="flex min-h-[76px] flex-col items-center justify-center gap-1.5 rounded-2xl bg-gradient-to-br from-primary/15 to-fuchsia-500/10 px-1.5 py-3 text-[12px] font-semibold">
            <Icon className="size-5 text-primary" aria-hidden="true" />{l}
          </Link>
        ))}
      </div>
      {groupedModules(prefs).map((g) => (
        <section key={g.id} className="flex flex-col gap-2">
          <div>
            <h2 className="text-sm font-bold">{g.title}</h2>
            <p className="text-[11.5px] text-muted-foreground">{g.sub}</p>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {g.modules.map((m) => (
              <Link key={m.id} href={m.appHref ?? m.href} className={tile}>
                <m.icon className="size-5 text-primary" aria-hidden="true" />
                <span className="text-center text-[11.5px] leading-tight">{m.label}</span>
              </Link>
            ))}
          </div>
        </section>
      ))}
      <section className="flex flex-col gap-2">
        <h2 className="text-sm font-bold">Settings</h2>
        <div className="grid grid-cols-3 gap-2">
          {SETTINGS.filter((s) => !s.admin || isAdmin).map((s) => (
            <Link key={s.label} href={s.href} className={tile}>
              <s.icon className="size-5 text-primary" aria-hidden="true" />
              <span className="text-center text-[11.5px] leading-tight">{s.label}</span>
            </Link>
          ))}
        </div>
      </section>
      {isAdmin && (
        <p className="pb-2 text-center text-xs text-muted-foreground">
          Missing a section? Turn it on in <Link href="/settings?tab=menu" className="underline">Settings → Menu</Link>.
        </p>
      )}
    </div>
  );
}
