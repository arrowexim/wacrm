"use client";

// Stores: a full-screen store admin, laid out like Shopify's. One dark menu
// on the left (with sub-items under the open section), a top bar with
// search, and the page on a light canvas. "OrchidBird" at the top goes back
// to the rest of the CRM.

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import {
  ArrowLeft, BarChart3, Blocks, ExternalLink, FileText, Globe2, Home, Inbox, Link2, Menu, MessageCircle, Package, Percent, Search, Settings, ShoppingBag, Store, Tag, Users, X,
  type LucideIcon,
} from "lucide-react";
import { HelpButton } from "@/components/help/help";
import { cn } from "@/lib/utils";
import { AccountAccessAlert } from "@/components/layout/account-access-alert";
import { PlanBanner } from "@/components/layout/plan-banner";

interface Item {
  href: string;
  label: string;
  icon?: LucideIcon;
  /** Other paths that light this item up. */
  match?: string[];
  children?: { href: string; label: string; match?: string[] }[];
}

export const STORE_MENU: Item[] = [
  { href: "/store", label: "Home", icon: Home },
  { href: "/store/orders", label: "Orders", icon: Inbox, children: [{ href: "/store/orders/abandoned", label: "Abandoned carts" }] },
  {
    href: "/store/products",
    label: "Products",
    icon: Tag,
    children: [
      { href: "/store/collections", label: "Collections" },
      { href: "/store/inventory", label: "Inventory" },
    ],
  },
  { href: "/store/customers", label: "Customers", icon: Users },
  { href: "/store/discounts", label: "Discounts", icon: Percent },
  {
    href: "/store/content",
    label: "Content",
    icon: FileText,
    match: ["/store/pages", "/store/blog", "/store/navigation", "/store/photos"],
    children: [
      { href: "/store/pages", label: "Pages" },
      { href: "/store/blog", label: "Blog posts" },
      { href: "/store/navigation", label: "Menus" },
      { href: "/store/photos", label: "Files" },
    ],
  },
  { href: "/store/markets", label: "Markets", icon: Globe2 },
  { href: "/store/analytics", label: "Analytics", icon: BarChart3 },
];

const CHANNELS: Item[] = [
  {
    href: "/store/themes",
    label: "Online Store",
    icon: Store,
    match: ["/store/preferences", "/store/embeds", "/store/domains", "/store/seo"],
    children: [
      { href: "/store/themes", label: "Themes" },
      { href: "/store/domains", label: "Domains" },
      { href: "/store/seo", label: "SEO & GEO" },
      { href: "/store/preferences", label: "Preferences" },
      { href: "/store/embeds", label: "App embeds" },
    ],
  },
  { href: "/store/marketplaces", label: "Marketplaces", icon: ShoppingBag },
  { href: "/store/catalogue", label: "Catalogue link", icon: Link2 },
  { href: "/store/chat", label: "Website chat", icon: MessageCircle },
];

const isOn = (path: string, href: string, match: string[] = []) =>
  href === "/store" ? path === "/store" : path === href || path.startsWith(`${href}/`) || match.some((m) => path === m || path.startsWith(`${m}/`));

function NavItem({ it, path, onGo }: { it: Item; path: string; onGo: () => void }) {
  const childOn = it.children?.some((c) => c.href !== it.href && isOn(path, c.href, c.match)) ?? false;
  const on = isOn(path, it.href, it.match) || childOn;
  const Icon = it.icon ?? Package;
  return (
    <li>
      <Link
        href={it.href}
        onClick={onGo}
        aria-current={on && !childOn && path === it.href ? "page" : undefined}
        className={cn(
          "flex min-h-8 items-center gap-2.5 rounded-lg px-2.5 text-[13px] font-medium transition-colors",
          on ? "bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-md shadow-indigo-500/25" : "text-slate-600 hover:bg-indigo-50 hover:text-slate-900 dark:text-[#cfc6e2] dark:hover:bg-white/[0.06] dark:hover:text-white",
        )}
      >
        <Icon className="size-4 flex-none opacity-90" aria-hidden="true" />
        {it.label}
      </Link>
      {on && it.children && (
        <ul className="mt-0.5 flex flex-col gap-0.5">
          {it.children.map((c) => {
            const cOn = c.href === it.href ? path === it.href : isOn(path, c.href, c.match);
            return (
              <li key={c.href}>
                <Link
                  href={c.href}
                  onClick={onGo}
                  aria-current={cOn ? "page" : undefined}
                  className={cn("flex min-h-7 items-center rounded-lg pl-9 pr-2 text-[13px]", cOn ? "bg-indigo-50 font-medium text-indigo-700 dark:bg-white/[0.07] dark:text-white" : "text-slate-500 hover:bg-indigo-50 hover:text-slate-900 dark:text-[#a59cb8] dark:hover:bg-white/[0.06] dark:hover:text-white")}
                >
                  {c.label}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </li>
  );
}

interface Info {
  url: string | null;
  name: string;
  live: boolean;
}

export function StoreShell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const [info, setInfo] = useState<Info | null>(null);
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");

  useEffect(() => {
    let live = true;
    Promise.all([fetch("/api/catalogue").then((r) => (r.ok ? r.json() : null)), fetch("/api/site/domains").then((r) => (r.ok ? r.json() : null))])
      .then(([c, d]) => {
        if (!live) return;
        const token = c?.link?.token as string | undefined;
        type D = { domain: string; verified_at: string | null; is_primary: boolean };
        const list = (d?.domains ?? []) as D[];
        const main = list.find((x) => x.verified_at && x.is_primary) ?? list.find((x) => x.verified_at);
        setInfo({ url: main ? `https://${main.domain}` : token ? `/c/${token}` : null, name: (c?.link?.title as string) || "Your store", live: !!c?.link?.enabled });
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);

  const close = () => setOpen(false);
  const settingsOn = isOn(path, "/store/settings", ["/store/payments"]);

  const nav = (
    <nav aria-label="Store" className="flex min-h-full flex-col gap-1 border-r border-slate-200/70 bg-white/85 px-2 pb-2 pt-3 text-slate-700 backdrop-blur-xl dark:border-white/10 dark:bg-[#140f22] dark:text-white">
      <div className="mb-2 flex items-center justify-between px-1.5">
        <Link href="/home" className="flex min-h-9 items-center gap-2 rounded-lg px-1 text-sm font-bold text-slate-900 hover:bg-indigo-50 dark:text-white dark:hover:bg-white/[0.07]" title="Back to OrchidBird">
          <span aria-hidden="true" className="flex size-6 items-center justify-center rounded-md bg-gradient-to-br from-[#5b3df0] to-[#7c3aed] text-white">
            <ArrowLeft className="size-3.5" />
          </span>
          OrchidBird
        </Link>
        <button type="button" onClick={close} aria-label="Close menu" className="inline-flex size-9 items-center justify-center rounded-lg hover:bg-indigo-50 dark:hover:bg-white/[0.07] lg:hidden">
          <X className="size-4" />
        </button>
      </div>
      <ul className="flex flex-col gap-0.5">
        {STORE_MENU.map((it) => (
          <NavItem key={it.href} it={it} path={path} onGo={close} />
        ))}
      </ul>
      <div className="mt-4 px-2.5 pb-1 text-[11px] font-bold uppercase tracking-[0.12em] text-slate-400 dark:text-[#9a9a9a]">Sales channels</div>
      <ul className="flex flex-col gap-0.5">
        {CHANNELS.map((it) => (
          <NavItem key={it.href} it={it} path={path} onGo={close} />
        ))}
      </ul>
      <div className="mt-4 px-2.5 pb-1 text-[11px] font-bold uppercase tracking-[0.12em] text-slate-400 dark:text-[#9a9a9a]">Apps</div>
      <ul className="flex flex-col gap-0.5">
        <NavItem it={{ href: "/apps", label: "App store", icon: Blocks }} path={path} onGo={close} />
      </ul>
      <div className="mt-auto flex flex-col gap-0.5 pt-4">
        <Link
          href="/store/settings"
          onClick={close}
          aria-current={settingsOn ? "page" : undefined}
          className={cn("flex min-h-8 items-center gap-2.5 rounded-lg px-2.5 text-[13px] font-medium", settingsOn ? "bg-gradient-to-r from-indigo-600 to-violet-600 text-white" : "text-slate-600 hover:bg-indigo-50 dark:text-[#ebe5f3] dark:hover:bg-white/[0.07]")}
        >
          <Settings className="size-4" aria-hidden="true" /> Settings
        </Link>
        <div className="flex min-h-9 items-center gap-2.5 px-2.5 text-[13px]">
          <span aria-hidden="true" className="flex size-5 items-center justify-center rounded bg-[#7c3aed] text-[10px] font-bold text-white">{(info?.name ?? "S").slice(0, 2).toUpperCase()}</span>
          <span className="min-w-0 flex-1 truncate">{info?.name ?? "Your store"}</span>
          <span role="img" aria-label={info?.live ? "Online" : "Offline"} className={cn("size-2 rounded-full", info?.live ? "bg-emerald-400" : "bg-zinc-500")} />
        </div>
      </div>
    </nav>
  );

  return (
    <div className="flex h-screen overflow-hidden bg-[#fcfcff] dark:bg-[#140f22]">
      <div className="hidden w-[240px] flex-none overflow-y-auto lg:block">{nav}</div>
      {open && (
        <div className="fixed inset-0 z-50 flex lg:hidden" onClick={close}>
          <div className="w-[260px] overflow-y-auto" onClick={(e) => e.stopPropagation()}>{nav}</div>
          <div className="flex-1 bg-black/50" />
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden lg:py-2 lg:pr-2">
        <div className="store-canvas flex min-h-0 flex-1 flex-col overflow-hidden bg-[#fcfcff] text-slate-900 accent-[#4f46e5] lg:border lg:border-slate-200/70 lg:shadow-sm dark:lg:border-white/10 [color-scheme:light] dark:[color-scheme:dark] dark:accent-white dark:bg-[#141414] dark:text-[#ebe5f3] lg:rounded-xl">
          <header className="flex h-12 flex-none items-center gap-2 border-b border-black/5 bg-white px-3 dark:border-white/10 dark:bg-[#181226]">
            <button type="button" onClick={() => setOpen(true)} aria-label="Open menu" className="inline-flex size-9 items-center justify-center rounded-lg hover:bg-black/5 dark:hover:bg-white/10 lg:hidden">
              <Menu className="size-5" />
            </button>
            <form
              role="search"
              className="mx-auto flex w-full max-w-xl items-center gap-2 rounded-lg border border-black/10 bg-[#f8f6fb] px-3 dark:border-white/10 dark:bg-[#221a35]"
              onSubmit={(e) => {
                e.preventDefault();
                if (q.trim()) router.push(`/store/products?q=${encodeURIComponent(q.trim())}`);
              }}
            >
              <Search className="size-4 text-[#8a80a0]" aria-hidden="true" />
              <label className="sr-only" htmlFor="store-search">Search products</label>
              <input id="store-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search products" className="h-8 min-w-0 flex-1 bg-transparent text-[13px] outline-none" />
            </form>
            {info?.url && (
              <a href={info.url} target="_blank" rel="noopener noreferrer" className="hidden min-h-8 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium hover:bg-black/5 dark:hover:bg-white/10 sm:inline-flex">
                View store <ExternalLink className="size-3.5" aria-hidden="true" />
              </a>
            )}
            <HelpButton />
          </header>
          <main className="min-h-0 flex-1 overflow-y-auto">
            <div className="px-4 pt-4 empty:hidden">
              <AccountAccessAlert />
              <PlanBanner />
            </div>
            {children}
          </main>
        </div>
      </div>
    </div>
  );
}

/** Page frame: title (with an optional back link), actions on the right. */
export function StorePage({ title, sub, actions, children, wide = false, back, narrow = false }: { title: string; sub?: string; actions?: ReactNode; children: ReactNode; wide?: boolean; back?: string; narrow?: boolean }) {
  return (
    <div className={cn("mx-auto flex w-full flex-col gap-4 px-4 py-5 sm:px-6", narrow ? "max-w-3xl" : wide ? "max-w-[1400px]" : "max-w-5xl")}>
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          {back && (
            <Link href={back} aria-label="Back" className="inline-flex size-8 flex-none items-center justify-center rounded-lg hover:bg-black/5 dark:hover:bg-white/10">
              <ArrowLeft className="size-4" />
            </Link>
          )}
          <div className="min-w-0">
            <h1 className="truncate text-2xl font-extrabold tracking-tight">{title}</h1>
            {sub && <p className="mt-0.5 text-[13px] text-[#6b6280] dark:text-[#a59cb8]">{sub}</p>}
          </div>
        </div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </header>
      {children}
    </div>
  );
}

/** Shopify-like white card. */
export const card = "rounded-xl border border-black/[0.08] bg-white shadow-[0_1px_0_rgba(0,0,0,0.05)] dark:border-white/10 dark:bg-[#181226]";
/** Primary (dark) and secondary (white) buttons. */
export const btnPrimary = "inline-flex min-h-8 items-center gap-1.5 rounded-lg bg-[#4f46e5] px-3 text-[13px] font-semibold text-white shadow-[0_6px_16px_-8px_#4f46e5] hover:bg-[#6366f1] disabled:opacity-50 dark:bg-white dark:text-[#140f22]";
export const btn = "inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-black/10 bg-white px-3 text-[13px] font-medium shadow-[0_1px_0_rgba(0,0,0,0.05)] hover:bg-[#f8f6fb] disabled:opacity-50 dark:border-white/15 dark:bg-[#221a35] dark:hover:bg-[#333]";
export const muted = "text-[#6b6280] dark:text-[#a59cb8]";
export const inputCls = "min-h-9 w-full rounded-lg border border-black/15 bg-white px-3 text-[13px] outline-none focus:border-[#4f46e5] focus:ring-1 focus:ring-[#4f46e5] dark:border-white/15 dark:bg-[#221a35]";
/** Table header and cells. */
export const th = "px-3 py-2 text-left text-[12px] font-medium text-[#6b6280] dark:text-[#a59cb8]";
export const td = "px-3 py-2.5 text-[13px]";

/** A first-time empty state: what the page is for, and the one thing to do next. */
export function StoreEmpty({
  icon: Icon,
  title,
  text,
  action,
  secondary,
}: {
  icon: React.ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
  title: string;
  text: string;
  action?: { label: string; href?: string; onClick?: () => void };
  secondary?: { label: string; href?: string; onClick?: () => void; disabled?: boolean };
}) {
  return (
    <div className="flex flex-col items-center px-6 py-14 text-center">
      <div className="relative mb-5 grid size-20 place-items-center">
        <div className="absolute inset-0 rounded-full bg-gradient-to-br from-[#4f46e5]/15 via-[#a855f7]/15 to-[#ec4899]/15 blur-md" aria-hidden="true" />
        <div className="relative grid size-16 place-items-center rounded-2xl border border-black/5 bg-white shadow-sm dark:border-white/10 dark:bg-[#221a35]">
          <Icon className="size-7 text-[#4f46e5] dark:text-[#a5b4fc]" aria-hidden={true} />
        </div>
      </div>
      <h2 className="text-base font-bold tracking-tight">{title}</h2>
      <p className="mt-1.5 max-w-md text-[13px] leading-relaxed text-[#6b6280] dark:text-[#a59cb8]">{text}</p>
      {(action || secondary) && (
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          {action && (action.href ? <Link href={action.href} className={btnPrimary}>{action.label}</Link> : <button type="button" onClick={action.onClick} className={btnPrimary}>{action.label}</button>)}
          {secondary && (secondary.href ? <Link href={secondary.href} className={btn}>{secondary.label}</Link> : <button type="button" onClick={secondary.onClick} disabled={secondary.disabled} className={btn}>{secondary.label}</button>)}
        </div>
      )}
    </div>
  );
}
