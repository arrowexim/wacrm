"use client";

import Link from "next/link";
import { AskAiButton } from "@/components/ai/ask-ai";
import { usePathname, useRouter } from "next/navigation";
import { PlanGate } from "@/components/layout/plan-gate";
import { useEffect } from "react";
import { Bell, ChevronLeft, Home, LayoutGrid, MessageSquare, Receipt, Search, Tag } from "lucide-react";
import { NewButton } from "@/components/mobile/shop/new-sheet";
import { PullToRefresh, useNewOrderAlert } from "@/components/mobile/shop/live";
import { AuthProvider, useAuth } from "@/hooks/use-auth";
import { useUnreadNotifications } from "@/hooks/use-unread-notifications";
import { useAlertPopups } from "@/hooks/use-alert-popups";
import { startPhonePush } from "@/lib/notifications/native-push";
import { cn } from "@/lib/utils";

interface CapacitorBridge {
  Plugins?: {
    App?: {
      addListener: (
        event: "backButton",
        cb: (e: { canGoBack: boolean }) => void,
      ) => { remove?: () => void } | Promise<{ remove?: () => void }>;
      exitApp: () => void;
    };
  };
}

const TABS = [
  { href: "/app", label: "Home", icon: Home },
  { href: "/app/orders", label: "Orders", icon: Receipt },
  { href: "/app/products", label: "Products", icon: Tag },
  { href: "/app/chats", label: "Chats", icon: MessageSquare },
  { href: "/app/more", label: "Menu", icon: LayoutGrid },
];

const TITLES: Record<string, string> = {
  "/app": "Home",
  "/app/chats": "Chats",
  "/app/orders": "Orders",
  "/app/products": "Products",
  "/app/stock": "Products",
  "/app/more": "Menu",
  "/app/customers": "Customers",
  "/app/analytics": "Analytics",
  "/app/search": "Search",
  "/app/review": "Email review",
  "/app/store": "Store",
  "/app/leads": "Leads",
  "/app/tasks": "Tasks",
  "/app/stores": "Website stores",
  "/app/alerts": "Alerts",
  "/app/alerts/settings": "Alert settings",
};

function Shell({ children }: { children: React.ReactNode }) {
  const { user, loading, account } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const unread = useUnreadNotifications();
  useAlertPopups();
  useNewOrderAlert();

  // Phone alerts: register this phone on every start. The first time,
  // ask Android for permission; after that never nag (Settings has a button).
  useEffect(() => {
    if (!user) return;
    let ask = false;
    try {
      ask = !window.localStorage.getItem("sellora.push.asked");
      window.localStorage.setItem("sellora.push.asked", "1");
    } catch {
      /* storage unavailable */
    }
    void startPhonePush({ ask });
  }, [user]);

  useEffect(() => {
    if (!loading && !user) router.push("/login");
  }, [user, loading, router]);

  // Inside the OrchidBird Android app, the phone's back button goes back a
  // screen instead of closing the app (exits only from the first screen).
  useEffect(() => {
    const cap = (window as unknown as { Capacitor?: CapacitorBridge }).Capacitor;
    const app = cap?.Plugins?.App;
    if (!app) return;
    const handle = app.addListener("backButton", ({ canGoBack }) => {
      if (canGoBack) window.history.back();
      else app.exitApp();
    });
    return () => {
      void Promise.resolve(handle).then((h) => h?.remove?.());
    };
  }, []);

  if (loading || !user) {
    return (
      <div className="sellora flex h-dvh items-center justify-center bg-background">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
      </div>
    );
  }

  return (
    <div className="sellora flex h-dvh flex-col bg-background text-foreground">
      <header className="z-10 flex items-center justify-between gap-2 bg-background/85 px-5 pb-3 pt-[max(1rem,env(safe-area-inset-top))] backdrop-blur-xl">
        {/^\/app\/(orders|products|customers)\/[^/]+$/.test(pathname) ? (
          <button type="button" onClick={() => router.back()} className="-ml-2 flex h-11 items-center gap-1 rounded-2xl pr-3 text-[15px] font-semibold text-primary">
            <ChevronLeft className="size-6" /> {pathname.startsWith("/app/orders") ? "Orders" : pathname.startsWith("/app/customers") ? "Customers" : "Products"}
          </button>
        ) : (
          <div className="flex min-w-0 flex-col">
            <span className="truncate text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">{account?.name ?? ""}</span>
            <h1 className="text-[28px] font-bold leading-tight tracking-tight">{TITLES[pathname] ?? ""}</h1>
          </div>
        )}
        <div className="flex items-center gap-2">
        {pathname !== "/app/search" && (
          <Link href="/app/search" aria-label="Search everything" className="flex size-11 items-center justify-center rounded-full bg-card shadow-[var(--shadow-card)]">
            <Search className="size-5" />
          </Link>
        )}
        <AskAiButton variant="mobile" />
        <Link
          href="/app/alerts"
          aria-label={unread ? `Alerts, ${unread} unread` : "Alerts"}
          className="relative flex size-11 items-center justify-center rounded-full bg-card shadow-[var(--shadow-card)]"
        >
          <Bell className="size-5" />
          {unread > 0 && (
            <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-bold text-white">
              {unread > 99 ? "99+" : unread}
            </span>
          )}
        </Link>
        </div>
      </header>
      <PullToRefresh className="flex-1 overflow-y-auto overscroll-y-contain px-4 pb-24"><PlanGate>{children}</PlanGate></PullToRefresh>
      {["/app", "/app/orders", "/app/products", "/app/customers"].includes(pathname) && <NewButton />}
      <nav className="grid grid-cols-5 border-t border-border/70 bg-white/90 px-2 pb-[max(0.6rem,env(safe-area-inset-bottom))] pt-1.5 shadow-[0_-10px_30px_-20px_rgba(60,40,120,.35)] backdrop-blur-xl">
        {TABS.map((t) => {
          const active = t.href === "/app" ? pathname === "/app" : pathname.startsWith(t.href);
          return (
            <Link
              key={t.href}
              href={t.href}
              className={cn(
                "flex min-h-[52px] flex-col items-center justify-center gap-1 text-[11px] font-semibold",
                active ? "text-foreground" : "text-muted-foreground",
              )}
            >
              <span className={cn("grid h-7 w-12 place-items-center rounded-full transition", active && "bg-primary/15 text-primary")}>
                <t.icon className="size-[20px]" strokeWidth={active ? 2.4 : 2} />
              </span>
              {t.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}

export function MobileShell({ children }: { children: React.ReactNode }) {
  return (
    <AuthProvider>
      <Shell>{children}</Shell>
    </AuthProvider>
  );
}
