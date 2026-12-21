// ============================================================
// OrchidBird's sections, in one place.
//
// The computer sidebar, the phone app's "All features" page and
// Settings → Menu all read this list, so a section hidden by a
// business disappears everywhere at once. Hiding only takes a
// section out of the menus; its page and data stay, and turning it
// back on brings everything back.
// ============================================================

import {
  Blocks, BarChart3, Bell, Megaphone, Rocket, Bot, Boxes, LayoutDashboard, ListChecks, Mail, MessageSquare, Package, Radio, Receipt, Send, Share2, Store, Sun, Target, Users, UsersRound, Wallet, Zap, type LucideIcon,
} from "lucide-react";

export type ModuleGroup = "today" | "sell" | "marketing" | "stock" | "money";

export const GROUPS: { id: ModuleGroup; title: string; sub: string }[] = [
  { id: "today", title: "Today", sub: "What needs you now" },
  { id: "sell", title: "Sell", sub: "Chats, leads and buyers" },
  { id: "marketing", title: "Marketing", sub: "Reach buyers again" },
  { id: "stock", title: "Products & orders", sub: "Stock, stores, export orders" },
  { id: "money", title: "Money", sub: "Invoices, costs and reports" },
];

export interface Module {
  id: string;
  /** Sidebar translation key (messages/*.json → Sidebar). */
  labelKey: string;
  /** Plain label for the phone app and settings. */
  label: string;
  hint: string;
  icon: LucideIcon;
  href: string;
  /** Phone-app page, when it has its own. */
  appHref?: string;
  group: ModuleGroup;
  /** Off until a business turns it on (little used, or covered elsewhere). */
  defaultHidden?: boolean;
  /** Can't be hidden (the CRM doesn't work without it). */
  core?: boolean;
  beta?: boolean;
  /** ARROW EXIM's own desk (its hair price list): only in its workspace. */
  hairOnly?: boolean;
  /** Brand colour for its icon tile (same palette as the homepage). */
  color: string;
}

export const MODULES: Module[] = [
  { id: "dashboard", labelKey: "dashboard", label: "Dashboard", hint: "Today's numbers", icon: LayoutDashboard, href: "/dashboard", appHref: "/app", group: "today", core: true , color: "#4f46e5" },
  { id: "brief", labelKey: "brief", label: "Daily brief", hint: "AI summary of what to do today", icon: Sun, href: "/brief", appHref: "/app/brief", group: "today" , color: "#d97706" },
  { id: "notifications", labelKey: "notifications", label: "Alerts", hint: "Orders, payments, buyers who need you", icon: Bell, href: "/notifications", appHref: "/app/alerts", group: "today", core: true , color: "#e11d48" },
  { id: "tasks", labelKey: "tasks", label: "Tasks", hint: "Follow-ups and to-dos", icon: ListChecks, href: "/tasks", appHref: "/app/tasks", group: "today" , color: "#0284c7" },

  { id: "inbox", labelKey: "inbox", label: "Chats", hint: "WhatsApp inbox", icon: MessageSquare, href: "/inbox", appHref: "/app/chats", group: "sell", core: true , color: "#16a34a" },
  { id: "mail", labelKey: "mail", label: "Mail", hint: "Your business email: Titan, Google Workspace, Zoho, Outlook and more", icon: Mail, href: "/mail", group: "sell" , color: "#2563eb" },
  { id: "leads", labelKey: "leads", label: "Leads", hint: "Enquiries, AI replies, follow-ups, board", icon: Target, href: "/leads", appHref: "/app/leads", group: "sell" , color: "#c026d3" },
  { id: "buyers", labelKey: "buyers", label: "Buyers", hint: "Every buyer, orders and scores", icon: UsersRound, href: "/buyers", appHref: "/app/buyers", group: "sell" , color: "#6366f1" },
  { id: "contacts", labelKey: "contacts", label: "Contacts", hint: "Address book, imports, tags", icon: Users, href: "/contacts", group: "sell" , color: "#0891b2" },
  { id: "outbox", labelKey: "outbox", label: "Buyer messages", hint: "Messages the AI agents want to send, for your OK", icon: Send, href: "/outbox", appHref: "/app/outbox", group: "sell" , color: "#0d9488" },
  { id: "agents", labelKey: "aiAgents", label: "AI agents", hint: "The AI that answers buyers", icon: Bot, href: "/agents", group: "sell" , color: "#7c3aed" },

  { id: "broadcasts", labelKey: "broadcasts", label: "Broadcasts", hint: "Send one message to many buyers", icon: Radio, href: "/broadcasts", group: "marketing" , color: "#ea580c" },
  { id: "social", labelKey: "social", label: "Social", hint: "Post and schedule to Facebook, Instagram, Threads, LinkedIn, Pinterest, TikTok and Google", icon: Megaphone, href: "/social", group: "marketing" , color: "#db2777" },
  { id: "ads", labelKey: "ads", label: "Ads", hint: "Run ads on Meta, Google and Apple", icon: Rocket, href: "/ads", group: "marketing" , color: "#d97706" },
  { id: "email-campaigns", labelKey: "emailCampaigns", label: "Email campaigns", hint: "Email many contacts at once", icon: Mail, href: "/email-campaigns", group: "marketing" , color: "#2563eb" },
  { id: "share", labelKey: "share", label: "Themes", hint: "Your store's look: themes, pages and menus", icon: Share2, href: "/store/themes", appHref: "/app/share", group: "stock", defaultHidden: true , color: "#e11d48" },
  { id: "automations", labelKey: "automations", label: "Automations", hint: "If this happens, do that", icon: Zap, href: "/automations", group: "marketing" , color: "#ca8a04" },
  { id: "apps", labelKey: "apps", label: "Apps", hint: "Connect channels, payments and tools", icon: Blocks, href: "/apps", group: "marketing" , color: "#475569" },

  { id: "channels", labelKey: "channels", label: "Stores", hint: "Online store, themes, orders, products, inventory and marketplaces", icon: Store, href: "/store", appHref: "/app/stores", group: "stock" , color: "#0284c7" },
  { id: "products", labelKey: "productsStock", label: "Products & stock", hint: "Stock levels and prices", icon: Boxes, href: "/store/products", appHref: "/app/products", group: "stock" , color: "#0f766e" },
  { id: "export", labelKey: "exportStock", label: "Export & quotes", hint: "Quotes, raw lots, price list, payment links", icon: Package, href: "/export", appHref: "/app/orders", group: "stock", hairOnly: true, color: "#b45309" },

  { id: "invoices", labelKey: "invoices", label: "Invoices", hint: "Invoices and payments", icon: Receipt, href: "/invoices", appHref: "/app/invoices", group: "money" , color: "#9333ea" },
  { id: "finance", labelKey: "finance", label: "Finance", hint: "Expenses, suppliers, GST, cash flow", icon: Wallet, href: "/finance", appHref: "/app/finance", group: "money" , color: "#059669" },
  { id: "analytics", labelKey: "analytics", label: "Reports", hint: "Countries, products, AI performance", icon: BarChart3, href: "/analytics", appHref: "/app/analytics", group: "money" , color: "#0ea5e9" },

];

/**
 * Which sections show. `shown` = sections a business turned on that are
 * off by default; `hidden` = sections it turned off.
 */
export interface MenuPrefs {
  hidden?: string[];
  shown?: string[];
  /** This workspace has ARROW EXIM's built-in hair catalogue (not saved; read from the account). */
  hair?: boolean;
}

export function isShown(m: Module, prefs: MenuPrefs | null | undefined): boolean {
  if (m.hairOnly && !prefs?.hair) return false;
  if (m.core) return true;
  if (prefs?.hidden?.includes(m.id)) return false;
  if (m.defaultHidden) return !!prefs?.shown?.includes(m.id);
  return true;
}

export function visibleModules(prefs: MenuPrefs | null | undefined): Module[] {
  return MODULES.filter((m) => isShown(m, prefs));
}

/** Sections grouped in menu order, empty groups dropped. */
export function groupedModules(prefs: MenuPrefs | null | undefined) {
  const shown = visibleModules(prefs);
  return GROUPS.map((g) => ({ ...g, modules: shown.filter((m) => m.group === g.id) })).filter((g) => g.modules.length);
}

/** Clean a saved/posted value: only known ids, never core ones. */
export function cleanMenuPrefs(v: unknown): MenuPrefs {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const ids = (x: unknown) =>
    Array.isArray(x) ? [...new Set(x.filter((i): i is string => typeof i === "string" && MODULES.some((m) => m.id === i && !m.core)))] : [];
  return { hidden: ids(o.hidden), shown: ids(o.shown) };
}

/** Turn one section on or off. */
export function setShown(prefs: MenuPrefs, id: string, on: boolean): MenuPrefs {
  const m = MODULES.find((x) => x.id === id);
  if (!m || m.core) return prefs;
  const hidden = new Set(prefs.hidden ?? []);
  const shown = new Set(prefs.shown ?? []);
  hidden.delete(id);
  shown.delete(id);
  if (m.defaultHidden && on) shown.add(id);
  if (!m.defaultHidden && !on) hidden.add(id);
  return { hidden: [...hidden], shown: [...shown] };
}
