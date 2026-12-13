"use client";

// Stores: one place for the online store and everything it sells, laid out
// like a store admin. Its own menu sits beside the page: home, orders,
// products, inventory, customers, then the online store (themes, pages,
// domains, payments…) and the other sales channels.

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import {
  BookOpen, Boxes, ExternalLink, FileText, Globe, Home, Image as ImageIcon, Languages, LayoutTemplate, Link2, ListTree, MessageCircle, Package, Plug, Settings2, ShoppingBag, Store, Tag, Users, Wallet,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";

export interface StoreNavItem {
  slug: string;
  label: string;
  icon: LucideIcon;
}
export const STORE_NAV: { title: string | null; items: StoreNavItem[] }[] = [
  {
    title: null,
    items: [
      { slug: "", label: "Home", icon: Home },
      { slug: "orders", label: "Orders", icon: ShoppingBag },
      { slug: "products", label: "Products", icon: Tag },
      { slug: "inventory", label: "Inventory", icon: Boxes },
      { slug: "customers", label: "Customers", icon: Users },
    ],
  },
  {
    title: "Online store",
    items: [
      { slug: "themes", label: "Themes", icon: LayoutTemplate },
      { slug: "pages", label: "Pages", icon: FileText },
      { slug: "blog", label: "Blog posts", icon: BookOpen },
      { slug: "navigation", label: "Navigation", icon: ListTree },
      { slug: "domains", label: "Domains", icon: Globe },
      { slug: "payments", label: "Payments", icon: Wallet },
      { slug: "markets", label: "Languages & currencies", icon: Languages },
      { slug: "embeds", label: "App embeds", icon: Plug },
      { slug: "preferences", label: "Preferences", icon: Settings2 },
    ],
  },
  {
    title: "Sales channels",
    items: [
      { slug: "marketplaces", label: "Marketplaces", icon: Store },
      { slug: "catalogue", label: "Catalogue link", icon: Link2 },
      { slug: "chat", label: "Website chat", icon: MessageCircle },
      { slug: "photos", label: "Bot photos", icon: ImageIcon },
    ],
  },
];

export const STORE_SECTIONS = STORE_NAV.flatMap((g) => g.items.map((i) => i.slug)).filter(Boolean);

interface Info {
  url: string | null;
  name: string;
  live: boolean;
}

export function StoreShell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const slug = path.replace(/^\/store\/?/, "").split("/")[0] ?? "";
  const [info, setInfo] = useState<Info | null>(null);

  useEffect(() => {
    let live = true;
    Promise.all([fetch("/api/catalogue").then((r) => (r.ok ? r.json() : null)), fetch("/api/site/domains").then((r) => (r.ok ? r.json() : null))])
      .then(([c, d]) => {
        if (!live) return;
        const token = c?.link?.token as string | undefined;
        const main = (d?.domains ?? []).find((x: { verified_at: string | null; is_primary: boolean }) => x.verified_at && x.is_primary) ?? (d?.domains ?? []).find((x: { verified_at: string | null }) => x.verified_at);
        setInfo({
          url: main ? `https://${main.domain}` : token ? `/c/${token}` : null,
          name: (c?.link?.title as string) || "Your store",
          live: !!c?.link?.enabled,
        });
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);

  return (
    <div className="-m-4 flex min-h-[calc(100vh-4rem)] flex-col sm:-m-6 md:flex-row">
      <aside aria-label="Store menu" className="border-b bg-card/60 md:sticky md:top-0 md:h-[calc(100vh-4rem)] md:w-60 md:flex-none md:overflow-y-auto md:border-b-0 md:border-r">
        <div className="hidden items-center gap-3 px-4 pb-3 pt-5 md:flex">
          <span aria-hidden="true" className="flex size-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#5b3df0] to-[#e64bd8] text-white">
            <Package className="size-4" />
          </span>
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold">{info?.name ?? "Stores"}</div>
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <span aria-hidden="true" className={cn("size-1.5 rounded-full", info?.live ? "bg-emerald-500" : "bg-muted-foreground/50")} />
              {info ? (info.live ? "Online" : "Offline") : "…"}
            </div>
          </div>
        </div>
        <nav className="flex gap-1 overflow-x-auto px-2 py-2 md:flex-col md:gap-4 md:overflow-visible md:py-1">
          {STORE_NAV.map((g, gi) => (
            <div key={gi} className="flex gap-1 md:flex-col md:gap-0.5">
              {g.title && <div className="hidden px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground md:block">{g.title}</div>}
              {g.items.map((it) => {
                const on = it.slug === slug;
                const Icon = it.icon;
                return (
                  <Link
                    key={it.slug || "home"}
                    href={it.slug ? `/store/${it.slug}` : "/store"}
                    aria-current={on ? "page" : undefined}
                    className={cn(
                      "flex min-h-9 flex-none items-center gap-2.5 whitespace-nowrap rounded-lg px-3 text-sm transition-colors",
                      on ? "bg-primary/10 font-semibold text-primary" : "text-muted-foreground hover:bg-muted hover:text-foreground",
                    )}
                  >
                    <Icon className="size-4 flex-none" aria-hidden="true" />
                    {it.label}
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>
        {info?.url && (
          <div className="hidden p-3 md:block">
            <a href={info.url} target="_blank" rel="noopener noreferrer" className="flex min-h-10 items-center justify-center gap-2 rounded-lg border bg-background text-sm font-medium hover:bg-muted">
              View your store <ExternalLink className="size-3.5" aria-hidden="true" />
            </a>
          </div>
        )}
      </aside>
      <div className="min-w-0 flex-1 bg-muted/20">{children}</div>
    </div>
  );
}

/** Page frame inside Stores: title, a line under it, actions on the right. */
export function StorePage({ title, sub, actions, children, wide = false }: { title: string; sub?: string; actions?: ReactNode; children: ReactNode; wide?: boolean }) {
  return (
    <div className={cn("mx-auto flex w-full flex-col gap-5 p-4 md:p-8", wide ? "max-w-7xl" : "max-w-5xl")}>
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          {sub && <p className="mt-1 text-sm text-muted-foreground">{sub}</p>}
        </div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </header>
      {children}
    </div>
  );
}

export const card = "rounded-2xl border bg-card shadow-sm";
