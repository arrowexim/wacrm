"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "@/hooks/use-auth";
import { LogOut, Menu, Search, Settings as SettingsIcon, User, LayoutGrid } from "lucide-react";
import { openCommandPalette, useShortcutLabel } from "@/components/layout/command-palette";
import { MODULES } from "@/lib/navigation/modules";
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ModeToggle } from "@/components/layout/mode-toggle";
import { AskAiButton } from "@/components/ai/ask-ai";
import { HelpButton } from "@/components/help/help";

const pageTitles: Record<string, string> = {
  "/home": "apps",
  "/social": "social",
  "/ads": "ads",
  "/dashboard": "dashboard",
  "/inbox": "inbox",
  "/mail": "mail",
  "/notifications": "notifications",
  "/contacts": "contacts",
  "/broadcasts": "broadcasts",
  "/email-campaigns": "emailCampaigns",
  "/automations": "automations",
  "/settings": "settings",
  "/apps": "appStore",
  "/store": "store",
};

function getPageTitleKey(pathname: string): string {
  if (pageTitles[pathname]) return pageTitles[pathname];
  const match = Object.entries(pageTitles).find(([path]) =>
    pathname.startsWith(path),
  );
  return match ? match[1] : "dashboard";
}

interface HeaderProps {
  /** Wired to the shell's drawer state. Used only on mobile — the
   *  hamburger button is hidden on lg+. */
  onOpenSidebar?: () => void;
}

import { useTranslations } from "next-intl";

export function Header({ onOpenSidebar }: HeaderProps) {
  const t = useTranslations("Header");
  const ts = useTranslations("Sidebar");
  const pathname = usePathname();
  const { profile, signOut } = useAuth();
  const titleKey = getPageTitleKey(pathname);
  const shortcut = useShortcutLabel();
  // The current app, for its coloured icon next to the title.
  const mod = [...MODULES].sort((a, b) => b.href.length - a.href.length).find((m) => pathname === m.href || pathname.startsWith(m.href + "/"));

  const initial =
    profile?.full_name?.charAt(0)?.toUpperCase() ??
    profile?.email?.charAt(0)?.toUpperCase() ??
    "U";

  return (
    <header className="flex h-16 shrink-0 items-center justify-between gap-1 border-b border-border bg-background/60 sm:gap-3 px-4 backdrop-blur-xl lg:px-6">
      <div className="flex min-w-0 items-center gap-2 md:shrink-0">
        {/* Hamburger — mobile only. 44×44 hit target per Apple HIG. */}
        <button
          type="button"
          onClick={onOpenSidebar}
          aria-label={t("openMenu")}
          className="flex h-10 w-10 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground lg:hidden"
        >
          <Menu className="h-5 w-5" />
        </button>
        {mod && (
          <span className="hidden size-9 shrink-0 place-items-center rounded-xl sm:grid" style={{ background: `${mod.color}17`, color: mod.color }}>
            <mod.icon className="size-5" />
          </span>
        )}
        <h1 className="truncate text-base font-extrabold tracking-tight text-foreground sm:text-2xl">
          {mod ? ts(mod.labelKey as string) : pathname.startsWith("/help") ? "Help" : t(titleKey as string)}
        </h1>
      </div>

      <button
        type="button"
        onClick={openCommandPalette}
        className="mx-auto hidden h-10 w-full min-w-0 max-w-md items-center gap-2 rounded-xl border bg-card/80 px-3 text-sm text-muted-foreground shadow-sm transition-colors hover:border-primary/40 hover:text-foreground md:flex"
      >
        <Search className="size-4" />
        <span className="min-w-0 flex-1 truncate text-left">Search apps and settings…</span>
        <kbd className="rounded-md border bg-muted px-1.5 text-[11px] font-medium">{shortcut}</kbd>
      </button>

      <div className="flex shrink-0 items-center gap-1 whitespace-nowrap sm:gap-2">
        <button type="button" onClick={openCommandPalette} aria-label="Search" className="flex size-9 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground md:hidden">
          <Search className="size-5" />
        </button>
        <Link href="/home" aria-label="All apps" title="All apps" className="hidden size-9 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground sm:flex">
          <LayoutGrid className="size-5" />
        </Link>
        <HelpButton />
        <AskAiButton />
        {/* On a phone the title needs the room: All apps is the menu's logo, and the mode is in Settings → Appearance. */}
        <div className="hidden sm:block"><ModeToggle /></div>

        <DropdownMenu>
        <DropdownMenuTrigger
          className="flex items-center gap-2 rounded-md px-1 py-1 transition-colors hover:bg-muted/70 focus:bg-muted/70 focus:outline-none data-popup-open:bg-muted/70 sm:gap-3 sm:pl-1 sm:pr-3"
          aria-label={t("openAccountMenu")}
        >
          <Avatar className="size-8">
            {profile?.avatar_url ? (
              <AvatarImage
                src={profile.avatar_url}
                alt={profile.full_name ?? t("defaultAvatar")}
              />
            ) : null}
            <AvatarFallback className="bg-primary/10 text-sm font-medium text-primary">
              {initial}
            </AvatarFallback>
          </Avatar>
          <span className="hidden max-w-36 truncate text-sm font-medium text-foreground sm:inline md:hidden xl:inline">
            {profile?.full_name ?? t("defaultUser")}
          </span>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          sideOffset={6}
          className="min-w-56 bg-popover text-popover-foreground ring-border"
        >
          <div className="px-2 py-1.5">
            <p className="truncate text-sm font-medium text-foreground">
              {profile?.full_name ?? t("defaultUser")}
            </p>
            <p className="truncate text-xs text-muted-foreground">
              {profile?.email ?? ""}
            </p>
          </div>
          <DropdownMenuSeparator className="bg-border" />
          <DropdownMenuItem
            render={
              <Link
                href="/settings?tab=profile"
                className="text-popover-foreground focus:bg-accent focus:text-accent-foreground"
              />
            }
          >
            <User className="size-4" />
            {t("menuProfile")}
          </DropdownMenuItem>
          <DropdownMenuItem
            render={
              <Link
                href="/settings?tab=whatsapp"
                className="text-popover-foreground focus:bg-accent focus:text-accent-foreground"
              />
            }
          >
            <SettingsIcon className="size-4" />
            {t("menuSettings")}
          </DropdownMenuItem>
          <DropdownMenuSeparator className="bg-border" />
          <DropdownMenuItem
            onClick={signOut}
            className="text-popover-foreground focus:bg-accent focus:text-accent-foreground"
          >
            <LogOut className="size-4" />
            {t("menuSignOut")}
          </DropdownMenuItem>
        </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
