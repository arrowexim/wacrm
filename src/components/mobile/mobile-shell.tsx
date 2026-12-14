"use client";

import Link from "next/link";
import { AskAiButton } from "@/components/ai/ask-ai";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { Bell, Boxes, Home, LayoutGrid, MessageSquare, Receipt } from "lucide-react";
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
  { href: "/app/chats", label: "Chats", icon: MessageSquare },
  { href: "/app/orders", label: "Orders", icon: Receipt },
  { href: "/app/stock", label: "Stock", icon: Boxes },
  { href: "/app/more", label: "More", icon: LayoutGrid },
];

const TITLES: Record<string, string> = {
  "/app": "Home",
  "/app/chats": "Chats",
  "/app/orders": "Orders & profit",
  "/app/stock": "Products & stock",
  "/app/more": "All features",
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
      <header className="flex items-center justify-between px-5 pb-3 pt-[max(1rem,env(safe-area-inset-top))]">
        <div className="flex flex-col">
          <span className="truncate text-xs uppercase tracking-wide text-muted-foreground">{account?.name ?? ""}</span>
          <h1 className="text-2xl font-bold">{TITLES[pathname] ?? ""}</h1>
        </div>
        <div className="flex items-center gap-2">
        <AskAiButton variant="mobile" />
        <Link
          href="/app/alerts"
          aria-label={unread ? `Alerts, ${unread} unread` : "Alerts"}
          className="relative flex size-11 items-center justify-center rounded-2xl border bg-card"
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
      <main className="flex-1 overflow-y-auto px-4 pb-4">{children}</main>
      <nav className="grid grid-cols-5 border-t bg-background px-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-1.5 backdrop-blur">
        {TABS.map((t) => {
          const active = t.href === "/app" ? pathname === "/app" : pathname.startsWith(t.href);
          return (
            <Link
              key={t.href}
              href={t.href}
              className={cn(
                "flex min-h-[52px] flex-col items-center justify-center gap-1 text-xs font-semibold",
                active ? "text-primary" : "text-muted-foreground",
              )}
            >
              <t.icon className="size-5" />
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
