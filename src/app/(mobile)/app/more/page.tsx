"use client";

import Link from "next/link";
import { useState } from "react";
import {
  BarChart3, Bell, Bot, Boxes, Building2, Cable, ClipboardCheck, Coins, CreditCard, Factory, FileText, Filter,
  Gauge, GitBranch, Globe, Image as ImageIcon, KeyRound, Landmark, Layers, LineChart, ListChecks, Mail, Map,
  Megaphone, MessageCircle, MessageSquare, Package, Plug, Radio, Receipt, RefreshCw, Repeat, Search, ShieldCheck,
  ShoppingBag, Sparkles, Star, Store, Tags, Truck, User, UserPlus, Users, UsersRound, Wallet, Workflow, Zap,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";

// Every CRM area on one screen. `href` = live today; no href = planned,
// tapping shows what it will do.
interface Item { label: string; icon: LucideIcon; href?: string; plan?: string }
interface Group { title: string; sub: string; items: Item[] }

const GROUPS: Group[] = [
  { title: "AI agents", sub: "Digital staff that work 24/7", items: [
    { label: "Sales agent", icon: Bot, href: "/agents" },
    { label: "Follow-up agent", icon: Repeat, plan: "Chases unpaid quotes and quiet buyers with a template message after 24 h and 3 days." },
    { label: "Service agent", icon: MessageCircle, plan: "Answers “where is my order?” with live tracking and opens a case when something is wrong." },
    { label: "Stock agent", icon: Boxes, plan: "Warns when a popular product runs low and suggests what to produce." },
    { label: "Marketing agent", icon: Megaphone, plan: "Drafts broadcast offers and picks buyers, for you to approve." },
    { label: "Daily brief", icon: Sparkles, plan: "Morning summary: leads, payments, unpaid quotes, low stock, rate." },
  ] },
  { title: "Sales", sub: "Win buyers: leads, deals, quotes", items: [
    { label: "Leads", icon: UserPlus, plan: "All enquiries from WhatsApp, Alibaba, IndiaMART, TradeIndia, website and ads, scored hot / warm / cold." },
    { label: "Contacts", icon: Users, href: "/contacts" },
    { label: "Pipelines", icon: GitBranch, href: "/pipelines" },
    { label: "Quotes", icon: Receipt, href: "/export" },
    { label: "Tasks", icon: ListChecks, plan: "Reminders for you and staff: call back, send samples, chase payment." },
    { label: "Forecast", icon: LineChart, plan: "Expected sales this month from open deals and quotes." },
  ] },
  { title: "Service", sub: "Look after buyers", items: [
    { label: "Shared inbox", icon: MessageSquare, href: "/inbox" },
    { label: "Complaints", icon: ShieldCheck, plan: "Track order problems from report to solved." },
    { label: "Shipment tracking", icon: Truck, plan: "DHL / FedEx / Delhivery tracking per order, sent to the buyer on WhatsApp." },
    { label: "Quick replies", icon: Zap, href: "/settings?tab=quick-replies" },
    { label: "Knowledge base", icon: FileText, href: "/agents" },
  ] },
  { title: "Marketing", sub: "Bring buyers back, find new ones", items: [
    { label: "Broadcasts", icon: Radio, href: "/broadcasts" },
    { label: "Templates", icon: FileText, href: "/settings?tab=templates" },
    { label: "Segments", icon: Filter, plan: "Buyer groups by country, type, last order and product." },
    { label: "Automations", icon: Zap, href: "/automations" },
    { label: "Flows", icon: Workflow, href: "/flows" },
    { label: "Lead sources", icon: Search, plan: "Which channel brings buyers and sales." },
  ] },
  { title: "Commerce", sub: "Products, stock, getting paid", items: [
    { label: "Price list", icon: Tags, href: "/export" },
    { label: "Stock", icon: Boxes, href: "/app/stock" },
    { label: "Raw lots", icon: Layers, href: "/export" },
    { label: "Payment links", icon: CreditCard, href: "/app/orders" },
    { label: "Product photos", icon: ImageIcon, plan: "Manage the photos the bot sends (today they come from your website)." },
  ] },
  { title: "Buyer experience", sub: "What buyers see", items: [
    { label: "Buyer portal", icon: User, plan: "Private page per buyer: quotes, invoices, payments, tracking." },
    { label: "Catalogue link", icon: Globe, plan: "Live price list and photos in one shareable link." },
    { label: "Reviews", icon: Star, plan: "Ask for reviews after delivery." },
    { label: "Website chat", icon: MessageCircle, plan: "WhatsApp chat button for your website that lands in the CRM." },
  ] },
  { title: "Revenue", sub: "Money in, profit", items: [
    { label: "Profit report", icon: BarChart3, href: "/app/orders" },
    { label: "Invoices", icon: Receipt, plan: "Export invoice and packing list PDFs with your GST details." },
    { label: "Exchange rate", icon: Coins, href: "/app" },
    { label: "Discount rules", icon: Tags, href: "/export" },
  ] },
  { title: "Manufacturing", sub: "Your factory: plan, make, check", items: [
    { label: "Production orders", icon: Factory, plan: "Plan what to make from which lot, for which order." },
    { label: "Work stages", icon: Workflow, plan: "Track each batch through your production stages, from raw material to packing." },
    { label: "Worker output", icon: UsersRound, plan: "Pieces per worker per day." },
    { label: "Quality checks", icon: ClipboardCheck, plan: "Quality checks per batch, with photos." },
    { label: "Raw material plan", icon: Package, plan: "How much raw material to buy next." },
  ] },
  { title: "Resellers", sub: "Buyers who resell", items: [
    { label: "Resellers", icon: Store, plan: "Salons, shops and distributors with tier and buying pattern." },
    { label: "Price tiers", icon: Tags, plan: "Wholesale price levels per tier." },
    { label: "Standing orders", icon: Repeat, plan: "Repeat agreements with automatic quote and reminder." },
    { label: "Reorder reminders", icon: Bell, plan: "Message a reseller when their usual reorder time comes." },
  ] },
  { title: "Export finance", sub: "Costs, receipts, GST", items: [
    { label: "Expenses", icon: Wallet, plan: "Factory costs for true profit." },
    { label: "Supplier payments", icon: Landmark, plan: "What you owe per lot." },
    { label: "Export receipts", icon: FileText, plan: "Match foreign payments to orders with e-BRC / FIRC." },
    { label: "GST & LUT", icon: ShieldCheck, plan: "Monthly summary for your accountant." },
    { label: "Cash flow", icon: LineChart, plan: "Money in vs out by month." },
  ] },
  { title: "Buyer data 360", sub: "Everything about each buyer", items: [
    { label: "Buyer 360", icon: User, plan: "One profile joining chats, quotes, orders and marketplace orders." },
    { label: "Data imports", icon: RefreshCw, plan: "Import buyers and orders from stores and spreadsheets." },
    { label: "Merge duplicates", icon: Users, plan: "Find and merge the same buyer saved twice." },
    { label: "Buyer scores", icon: Gauge, plan: "Rank buyers by value and reorder chance." },
  ] },
  { title: "Analytics", sub: "Charts to decide faster", items: [
    { label: "Sales dashboard", icon: BarChart3, href: "/dashboard" },
    { label: "Countries map", icon: Map, plan: "Sales and leads by country." },
    { label: "Product & length", icon: Layers, plan: "Best-selling and most profitable lengths." },
    { label: "Bot performance", icon: Bot, plan: "Chats handled and orders closed by the bot." },
    { label: "Yield & wastage", icon: Factory, plan: "Yield per lot and grade." },
  ] },
  { title: "Integrations", sub: "Stores, marketplaces, apps", items: [
    { label: "Website stores", icon: ShoppingBag, plan: "Wix, Shopify, WooCommerce, GoDaddy, Zoho: orders, buyers and stock sync both ways." },
    { label: "Marketplaces", icon: Building2, plan: "Amazon, Walmart, Etsy, eBay, Alibaba, IndiaMART, TradeIndia: orders, messages and leads." },
    { label: "Email & Sheets", icon: Mail, plan: "Quotes by email, reports to Google Sheets." },
    { label: "Webhooks", icon: Plug, href: "/settings?tab=api" },
    { label: "API keys", icon: KeyRound, href: "/settings?tab=api" },
  ] },
  { title: "Team", sub: "Work with staff", items: [
    { label: "Team members", icon: UsersRound, href: "/settings?tab=members" },
    { label: "Team chat", icon: MessageSquare, plan: "Private staff chat inside the CRM." },
    { label: "Slack", icon: Cable, plan: "Optional: alerts to Slack." },
  ] },
  { title: "Settings", sub: "", items: [
    { label: "WhatsApp", icon: MessageCircle, href: "/settings?tab=whatsapp" },
    { label: "Profile", icon: User, href: "/settings?tab=profile" },
    { label: "Notifications", icon: Bell, href: "/notifications" },
    { label: "All settings", icon: Plug, href: "/settings" },
  ] },
];

export default function MobileMore() {
  const [open, setOpen] = useState<Item | null>(null);
  return (
    <div className="flex flex-col gap-4">
      {GROUPS.map((g) => (
        <section key={g.title} className="flex flex-col gap-2">
          <div>
            <h2 className="text-sm font-bold">{g.title}</h2>
            {g.sub && <p className="text-[11.5px] text-muted-foreground">{g.sub}</p>}
          </div>
          <div className="grid grid-cols-3 gap-2">
            {g.items.map((it) => {
              const body = (
                <>
                  <it.icon className="size-5 text-primary" aria-hidden="true" />
                  <span className="text-center text-[11.5px] leading-tight">{it.label}</span>
                  {!it.href && <span className="text-[9.5px] font-bold text-orange-500">SOON</span>}
                </>
              );
              const cls = "flex min-h-[76px] flex-col items-center justify-center gap-1.5 rounded-2xl border bg-card px-1.5 py-3";
              return it.href ? (
                <Link key={it.label} href={it.href} className={cls}>{body}</Link>
              ) : (
                <button key={it.label} onClick={() => setOpen(it)} className={cn(cls, "opacity-80")}>{body}</button>
              );
            })}
          </div>
        </section>
      ))}
      {open && (
        <div className="fixed inset-0 z-50 flex items-end bg-black/50" onClick={() => setOpen(null)}>
          <div className="w-full rounded-t-3xl border-t bg-card p-5 pb-[max(1.5rem,env(safe-area-inset-bottom))]" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center gap-2">
              <open.icon className="size-5 text-primary" aria-hidden="true" />
              <h3 className="text-lg font-bold">{open.label}</h3>
              <span className="ml-auto rounded-full bg-orange-500/15 px-2.5 py-1 text-[11px] font-semibold text-orange-500">Coming soon</span>
            </div>
            <p className="mt-3 text-sm text-muted-foreground">{open.plan}</p>
            <button onClick={() => setOpen(null)} className="mt-5 h-12 w-full rounded-2xl bg-primary font-semibold text-primary-foreground">OK</button>
          </div>
        </div>
      )}
    </div>
  );
}
