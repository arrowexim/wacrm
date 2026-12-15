"use client";

// Phone Store screen, Shopify-style: your online store at a glance (link,
// share, status), set-up steps, sales channels (marketplaces), discounts and
// the store tools.

import Link from "next/link";
import { useEffect, useState } from "react";
import { Check, ChevronRight, Copy, ExternalLink, Globe, LayoutTemplate, Loader2, Percent, Search, Share2, ShoppingBag, Store, Wallet } from "lucide-react";
import { toast } from "sonner";
import { useStoreData } from "@/components/store/store-data";
import { Card, Pill, SectionTitle, SOURCE_LABEL } from "./ui";

interface Info { url: string | null; name: string; live: boolean; theme: boolean; payments: boolean; domain: string | null }
interface Discount { id: string; code: string; kind: string; value: number; used_count: number; usage_limit: number | null; ends_at: string | null; active: boolean }

export function ShopStore() {
  const { channels, products } = useStoreData({ orders: true, products: true });
  const [info, setInfo] = useState<Info | null>(null);
  const [discounts, setDiscounts] = useState<Discount[] | null>(null);
  const [now] = useState(() => Date.now());
  useEffect(() => {
    Promise.all([
      fetch("/api/catalogue").then((r) => r.json()).catch(() => ({})),
      fetch("/api/site/payments").then((r) => r.json()).catch(() => ({})),
      fetch("/api/site/domains").then((r) => r.json()).catch(() => ({})),
    ]).then(([c, p, d]) => {
      type D = { domain: string; verified_at: string | null; is_primary: boolean };
      const list = (d?.domains ?? []) as D[];
      const main = list.find((x) => x.verified_at && x.is_primary) ?? list.find((x) => x.verified_at);
      const token = c?.link?.token as string | undefined;
      setInfo({
        url: main ? `https://${main.domain}` : token ? `${window.location.origin}/c/${token}` : null,
        name: (c?.link?.title as string) || "Your store",
        live: !!c?.link?.enabled,
        theme: !!c?.siteReady || !!c?.link?.site,
        payments: !!p?.enabled,
        domain: main?.domain ?? null,
      });
    });
    fetch("/api/site/discounts").then((r) => r.json()).then((d) => setDiscounts(d.discounts ?? [])).catch(() => setDiscounts([]));
  }, []);

  const share = async () => {
    if (!info?.url) return;
    try {
      if (navigator.share) await navigator.share({ title: info.name, url: info.url });
      else { await navigator.clipboard.writeText(info.url); toast.success("Store link copied"); }
    } catch { /* closed */ }
  };
  const steps = info ? [
    { done: (products?.length ?? 0) > 0, label: "Add your products", href: "/app/products" },
    { done: info.theme, label: "Choose and edit a theme", href: "/store/themes" },
    { done: info.payments, label: "Turn on checkout with PayPal", href: "/store/payments" },
    { done: !!info.domain, label: "Connect your own domain", href: "/store/domains" },
    { done: channels.length > 0, label: "Connect a marketplace", href: "/store/marketplaces" },
  ] : [];
  const left = steps.filter((s) => !s.done).length;
  const liveCodes = (discounts ?? []).filter((d) => d.active && (!d.ends_at || Date.parse(d.ends_at) > now));

  return (
    <div className="flex flex-col gap-4 pb-4">
      {/* Store card */}
      <div className="relative overflow-hidden rounded-[28px] bg-gradient-to-br from-[#7b5cff] via-[#8f5cf6] to-[#e05dd0] p-5 text-white shadow-[0_24px_50px_-26px_rgba(109,76,255,.8)]">
        <div className="pointer-events-none absolute -right-14 -top-16 size-48 rounded-full bg-[#6d4cff]/45 blur-3xl" />
        <div className="relative flex items-start gap-3">
          <span className="grid size-12 place-items-center rounded-2xl bg-gradient-to-br from-[#8b6cff] to-[#e05dd0]"><ShoppingBag className="size-6" /></span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-lg font-bold">{info?.name ?? "…"}</p>
            <p className="truncate text-xs text-white/75">{info?.domain ?? (info?.url ? "Free OrchidBird link" : "No store link yet")}</p>
          </div>
          {info && (info.live ? <span className="flex items-center gap-1 rounded-full bg-emerald-400/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-300"><span className="size-1.5 rounded-full bg-emerald-400" />Live</span> : <span className="rounded-full bg-white/10 px-2.5 py-1 text-[11px]">Off</span>)}
        </div>
        {info?.url && (
          <div className="relative mt-4 grid grid-cols-3 gap-2 text-[12px] font-semibold">
            <a href={info.url} target="_blank" rel="noreferrer" className="flex h-11 items-center justify-center gap-1.5 rounded-2xl bg-white text-[#5b3df0]"><ExternalLink className="size-4" />View</a>
            <button type="button" onClick={() => void share()} className="flex h-11 items-center justify-center gap-1.5 rounded-2xl bg-white/10"><Share2 className="size-4" />Share</button>
            <button type="button" onClick={() => { void navigator.clipboard?.writeText(info.url!); toast.success("Copied"); }} className="flex h-11 items-center justify-center gap-1.5 rounded-2xl bg-white/10"><Copy className="size-4" />Copy</button>
          </div>
        )}
      </div>

      {/* Set-up */}
      {info && left > 0 && (
        <div>
          <SectionTitle title={`Set up your store · ${steps.length - left}/${steps.length}`} />
          <Card className="overflow-hidden">
            <div className="h-1.5 bg-muted"><div className="h-full bg-primary" style={{ width: `${((steps.length - left) / steps.length) * 100}%` }} /></div>
            <div className="divide-y divide-border/60">
              {steps.map((s) => (
                <Link key={s.label} href={s.href} className="flex items-center gap-3 px-4 py-3.5 active:bg-muted/60">
                  <span className={`grid size-6 place-items-center rounded-full ${s.done ? "bg-primary text-primary-foreground" : "border-2 border-dashed border-muted-foreground/40"}`}>{s.done && <Check className="size-3.5" />}</span>
                  <span className={`flex-1 text-[14px] ${s.done ? "text-muted-foreground line-through" : "font-semibold"}`}>{s.label}</span>
                  {!s.done && <ChevronRight className="size-4 text-muted-foreground" />}
                </Link>
              ))}
            </div>
          </Card>
        </div>
      )}

      {/* Online store tools */}
      <div>
        <SectionTitle title="Online store" />
        <Card className="divide-y divide-border/60 overflow-hidden">
          {([
            [LayoutTemplate, "Themes", "Edit your design, sections and pages", "/store/themes"],
            [Globe, "Domains", info?.domain ?? "Connect or buy a domain", "/store/domains"],
            [Search, "SEO & GEO", "Google and AI search", "/store/seo"],
            [Wallet, "Payments", info ? (info.payments ? "PayPal checkout is on" : "Turn on checkout") : "…", "/store/payments"],
          ] as const).map(([Icon, t, sub, href]) => (
            <Link key={t} href={href} className="flex items-center gap-3 px-4 py-3.5 active:bg-muted/60">
              <span className="grid size-9 place-items-center rounded-2xl bg-primary/12 text-primary"><Icon className="size-[18px]" /></span>
              <span className="min-w-0 flex-1"><span className="block text-[14px] font-semibold">{t}</span><span className="block truncate text-xs text-muted-foreground">{sub}</span></span>
              <ChevronRight className="size-4 text-muted-foreground" />
            </Link>
          ))}
        </Card>
      </div>

      {/* Sales channels */}
      <div>
        <SectionTitle title="Sales channels" href="/store/marketplaces" cta="Manage" />
        <Card className="divide-y divide-border/60 overflow-hidden">
          <div className="flex items-center gap-3 px-4 py-3.5">
            <span className="grid size-9 place-items-center rounded-2xl bg-gradient-to-br from-[#8b6cff] to-[#e05dd0] text-white"><Store className="size-[18px]" /></span>
            <span className="flex-1 text-[14px] font-semibold">Online store</span>
            {info ? (info.live ? <Pill tone="green">Live</Pill> : <Pill tone="gray">Off</Pill>) : <Loader2 className="size-4 animate-spin" />}
          </div>
          {channels.map((c) => (
            <Link key={c.id} href="/store/marketplaces" className="flex items-center gap-3 px-4 py-3.5 active:bg-muted/60">
              <span className="grid size-9 place-items-center rounded-2xl bg-muted text-[13px] font-bold">{(SOURCE_LABEL[c.kind] ?? c.kind).slice(0, 1)}</span>
              <span className="min-w-0 flex-1"><span className="block truncate text-[14px] font-semibold">{c.name || SOURCE_LABEL[c.kind] || c.kind}</span><span className="block text-xs text-muted-foreground">{SOURCE_LABEL[c.kind] ?? c.kind}</span></span>
              <Pill tone={c.status === "active" || c.status === "connected" ? "green" : c.status === "error" ? "red" : "gray"}>{c.status}</Pill>
            </Link>
          ))}
          <Link href="/store/marketplaces" className="flex items-center justify-center gap-1 px-4 py-3 text-[13px] font-semibold text-primary">+ Add a marketplace</Link>
        </Card>
      </div>

      {/* Discounts */}
      <div>
        <SectionTitle title="Discounts" href="/store/discounts" cta="Manage" />
        <Card className="divide-y divide-border/60 overflow-hidden">
          {!discounts && <p className="p-4 text-sm text-muted-foreground">Loading…</p>}
          {discounts?.length === 0 && <Link href="/store/discounts" className="flex items-center gap-3 p-4 text-sm"><Percent className="size-4 text-primary" /><span className="flex-1">Create your first discount code</span><ChevronRight className="size-4 text-muted-foreground" /></Link>}
          {(discounts ?? []).slice(0, 5).map((d) => {
            const on = liveCodes.includes(d);
            return (
              <div key={d.id} className="flex items-center gap-3 px-4 py-3">
                <span className="rounded-lg border border-dashed border-primary/50 bg-primary/5 px-2 py-1 font-mono text-[12px] font-bold text-primary">{d.code}</span>
                <span className="flex-1 text-xs text-muted-foreground">{d.kind === "percent" ? `${d.value}% off` : d.kind === "free_shipping" ? "Free shipping" : `$${d.value} off`} · used {d.used_count}{d.usage_limit ? `/${d.usage_limit}` : ""}</span>
                <Pill tone={on ? "green" : "gray"}>{on ? "Active" : "Off"}</Pill>
              </div>
            );
          })}
        </Card>
      </div>
    </div>
  );
}
