"use client";

// Phone Orders, Shopify-style: every store and marketplace order in one list,
// filters, an order screen with fulfil and tracking, and the WhatsApp quotes.

import Link from "next/link";
import { useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Check, Copy, Loader2, Mail, MapPin, Package, Phone, Search, Truck } from "lucide-react";
import { toast } from "sonner";
import { unify, useStoreData } from "@/components/store/store-data";
import { MobileQuotes } from "@/components/mobile/quotes";
import { Card, Chips, Empty, Pill, ago, money, SOURCE_LABEL } from "./ui";
import { SwipeRow } from "./swipe-row";
import { cn } from "@/lib/utils";

type F = "all" | "open" | "unpaid" | "shipped";

export function ShopOrders() {
  const params = useSearchParams();
  const router = useRouter();
  const tab = params.get("tab") === "quotes" ? "quotes" : "orders";
  const [f, setF] = useState<F>((["open", "unpaid", "shipped"].includes(params.get("f") ?? "") ? params.get("f") : "all") as F);
  const [q, setQ] = useState("");
  const { web, market, channels, reload } = useStoreData({ orders: true });
  const all = useMemo(() => (web && market ? unify(web, market, channels) : null), [web, market, channels]);
  async function next(id: string, fulfillment: string) {
    const r = await fetch(`/api/site/orders/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fulfillment }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { toast.error(d.error || "Could not save"); return; }
    toast.success(`Marked as ${fulfillment}`);
    void reload();
  }
  const counts = {
    open: (all ?? []).filter((o) => o.open).length,
    unpaid: (all ?? []).filter((o) => !o.paid).length,
    shipped: (all ?? []).filter((o) => /ship|deliver|fulfil/i.test(o.fulfillment) && !o.open).length,
  };
  const list = (all ?? []).filter((o) => {
    if (f === "open" && !o.open) return false;
    if (f === "unpaid" && o.paid) return false;
    if (f === "shipped" && !(/ship|deliver|fulfil/i.test(o.fulfillment) && !o.open)) return false;
    if (!q) return true;
    const s = q.toLowerCase();
    return [o.number, o.buyer, o.email, o.items, o.country].some((x) => (x ?? "").toLowerCase().includes(s));
  });

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 rounded-2xl bg-muted p-1 text-sm font-semibold">
        {(["orders", "quotes"] as const).map((t) => (
          <button key={t} type="button" aria-pressed={tab === t} onClick={() => router.replace(t === "quotes" ? "/app/orders?tab=quotes" : "/app/orders")} className={cn("h-9 rounded-xl", tab === t ? "bg-card shadow" : "text-muted-foreground")}>
            {t === "orders" ? "Orders" : "WhatsApp quotes"}
          </button>
        ))}
      </div>
      {tab === "quotes" ? <MobileQuotes /> : (
        <>
          <label className="flex h-11 items-center gap-2 rounded-2xl border border-border/70 bg-card px-3.5">
            <Search className="size-4 text-muted-foreground" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search orders, buyers, products" className="min-w-0 flex-1 bg-transparent text-[15px] outline-none" />
          </label>
          <Chips value={f} onChange={setF} options={[["all", "All"], ["open", "Unfulfilled", counts.open], ["unpaid", "Unpaid", counts.unpaid], ["shipped", "Shipped"]] as const} />
          {counts.open > 0 && <p className="-mt-1 px-1 text-[11px] text-muted-foreground">Tip: swipe an order left to mark it packed or shipped, or to WhatsApp the buyer.</p>}
          {!all && <Loader2 className="mx-auto mt-10 size-6 animate-spin text-muted-foreground" />}
          {all && list.length === 0 && <Empty icon={Package} title={q ? "No matching orders" : f === "open" ? "All caught up" : "No orders yet"} sub={f === "open" ? "Every paid order has shipped." : "Orders from your online store and marketplaces show up here."} />}
          {list.length > 0 && (
            <Card className="divide-y divide-border/60 overflow-hidden">
              {list.slice(0, 200).map((o) => (
                <SwipeRow key={o.key} actions={[
                  ...(o.webId && o.open ? [{ label: o.fulfillment === "packed" ? "Shipped" : "Packed", onClick: () => void next(o.webId!, o.fulfillment === "packed" ? "shipped" : "packed") }] : []),
                  ...(o.phone ? [{ label: "WhatsApp", className: "bg-[#25d366]", onClick: () => window.open(`https://wa.me/${o.phone!.replace(/\D/g, "")}`, "_blank") }] : []),
                ]}>
                <Link href={`/app/orders/${o.key}`} className="block px-4 py-3.5 active:bg-muted/60">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[15px] font-bold">{o.number}</p>
                      <p className="truncate text-[13px] text-muted-foreground">{o.buyer}{o.country ? ` · ${o.country}` : ""}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-[15px] font-bold">{money(o.total, o.currency)}</p>
                      <p className="text-xs text-muted-foreground">{ago(o.when)}</p>
                    </div>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    {o.paid ? <Pill tone="green">Paid</Pill> : <Pill tone="amber">Payment {o.payment}</Pill>}
                    {o.open ? <Pill tone="amber">Unfulfilled</Pill> : <Pill tone={/deliver/i.test(o.fulfillment) ? "green" : "gray"}>{o.fulfillment}</Pill>}
                    <span className="ml-auto text-[11px] text-muted-foreground">{SOURCE_LABEL[o.source] ?? o.source}</span>
                  </div>
                  <p className="mt-1.5 line-clamp-1 text-xs text-muted-foreground">{o.items}</p>
                </Link>
                </SwipeRow>
              ))}
            </Card>
          )}
        </>
      )}
    </div>
  );
}

const STEPS = ["unfulfilled", "packed", "shipped", "delivered"] as const;

export function ShopOrder({ orderKey }: { orderKey: string }) {
  const { web, market, channels, reload } = useStoreData({ orders: true });
  const [busy, setBusy] = useState<string | null>(null);
  const [tracking, setTracking] = useState<string | null>(null);
  const isWeb = orderKey.startsWith("w-");
  const id = orderKey.slice(2);
  const w = web?.find((o) => o.id === id);
  const m = market?.find((o) => o.id === id);
  const any = useMemo(() => (web && market ? unify(web, market, channels).find((o) => o.key === orderKey) : undefined), [web, market, channels, orderKey]);
  if (!web || !market) return <Loader2 className="mx-auto mt-10 size-6 animate-spin text-muted-foreground" />;
  if (!any && !w) return <Empty icon={Package} title="Order not found" />;

  async function save(body: Record<string, unknown>, label: string) {
    setBusy(label);
    const r = await fetch(`/api/site/orders/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    setBusy(null);
    if (!r.ok) { toast.error(d.error || "Could not save"); return; }
    toast.success("Saved");
    void reload();
  }
  const copy = (t: string) => { void navigator.clipboard?.writeText(t); toast.success("Copied"); };
  const step = w ? STEPS.indexOf(w.fulfillment) : -1;
  const lines = w ? w.lines.map((l) => ({ name: l.description, qty: l.qty, total: l.lineTotal ?? (l.unitPrice ?? 0) * l.qty })) : (m?.items ?? []).map((i) => ({ name: `${i.name}${i.option ? ` · ${i.option}` : ""}`, qty: i.qty, total: null as number | null }));
  const cur = any?.currency ?? "USD";
  const addr = w?.ship_to ? [w.ship_to.line1, w.ship_to.line2, [w.ship_to.city, w.ship_to.state, w.ship_to.postcode].filter(Boolean).join(" "), w.ship_to.country].filter(Boolean).join("\n") : null;

  return (
    <div className="flex flex-col gap-3 pb-4">
      <div className="px-1">
        <div className="flex items-center gap-2">
          <h2 className="text-2xl font-bold">{any?.number ?? w?.number}</h2>
          {any?.paid ? <Pill tone="green">Paid</Pill> : <Pill tone="amber">{any?.payment ?? w?.status}</Pill>}
          {any?.open ? <Pill tone="amber">Unfulfilled</Pill> : <Pill tone="gray">{any?.fulfillment}</Pill>}
        </div>
        <p className="mt-0.5 text-sm text-muted-foreground">{SOURCE_LABEL[any?.source ?? "website"] ?? any?.source} · {any?.when ? new Date(any.when).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : ""}</p>
      </div>

      {isWeb && w && w.status === "paid" && (
        <Card className="p-4">
          <p className="mb-3 flex items-center gap-2 text-sm font-bold"><Truck className="size-4 text-primary" /> Fulfilment</p>
          <div className="mb-4 flex items-center">
            {STEPS.map((s, i) => (
              <div key={s} className="flex flex-1 items-center last:flex-none">
                <span className={cn("grid size-7 place-items-center rounded-full text-[11px] font-bold", i <= step ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground")}>{i <= step ? <Check className="size-3.5" /> : i + 1}</span>
                {i < STEPS.length - 1 && <span className={cn("mx-1 h-0.5 flex-1 rounded", i < step ? "bg-primary" : "bg-muted")} />}
              </div>
            ))}
          </div>
          <div className="mb-3 grid grid-cols-4 text-center text-[11px] capitalize text-muted-foreground">{STEPS.map((s) => <span key={s}>{s}</span>)}</div>
          <label className="mb-3 flex h-11 items-center gap-2 rounded-2xl border bg-background px-3">
            <span className="text-xs text-muted-foreground">Tracking</span>
            <input value={tracking ?? w.tracking ?? ""} onChange={(e) => setTracking(e.target.value)} placeholder="DHL 1234567890" className="min-w-0 flex-1 bg-transparent text-sm outline-none" />
            {tracking !== null && tracking !== (w.tracking ?? "") && <button type="button" onClick={() => void save({ tracking }, "t")} className="text-sm font-semibold text-primary">Save</button>}
          </label>
          {step < STEPS.length - 1 && (
            <button type="button" disabled={!!busy} onClick={() => void save({ fulfillment: STEPS[step + 1], ...(tracking !== null ? { tracking } : {}) }, "f")} className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-primary text-[15px] font-semibold text-primary-foreground">
              {busy === "f" && <Loader2 className="size-4 animate-spin" />}Mark as {STEPS[step + 1]}
            </button>
          )}
        </Card>
      )}
      {isWeb && w && w.status === "pending" && (
        <button type="button" disabled={!!busy} onClick={() => void save({ action: "check" }, "c")} className="flex h-12 items-center justify-center gap-2 rounded-2xl border bg-card text-sm font-semibold">{busy === "c" && <Loader2 className="size-4 animate-spin" />}Check payment with PayPal</button>
      )}

      <Card className="p-4">
        <p className="mb-2 text-sm font-bold">Items</p>
        <div className="divide-y divide-border/60">
          {lines.map((l, i) => (
            <div key={i} className="flex items-start justify-between gap-3 py-2.5 text-sm">
              <span className="min-w-0"><span className="font-semibold">{l.qty} ×</span> {l.name}</span>
              {l.total != null && <span className="shrink-0 font-semibold">{money(l.total, cur)}</span>}
            </div>
          ))}
        </div>
        <div className="mt-2 space-y-1 border-t pt-3 text-sm">
          {w && <>
            <Row k="Subtotal" v={money(w.subtotal ?? null, cur)} />
            {!!w.discount && <Row k="Discount" v={`−${money(w.discount, cur)}`} />}
            <Row k={`Shipping${w.shipping_method ? ` · ${w.shipping_method}` : ""}`} v={money(w.shipping ?? 0, cur)} />
            {!!w.fee && <Row k="Payment fee" v={money(w.fee, cur)} />}
          </>}
          <div className="flex justify-between pt-1 text-base font-bold"><span>Total</span><span>{money(any?.total ?? w?.total ?? null, cur)}</span></div>
        </div>
      </Card>

      <Card className="p-4">
        <p className="mb-2 text-sm font-bold">Customer</p>
        <p className="text-[15px] font-semibold">{any?.buyer}</p>
        <div className="mt-2 flex flex-col gap-2 text-sm">
          {any?.email && <button type="button" onClick={() => copy(any.email!)} className="flex items-center gap-2 text-left"><Mail className="size-4 text-muted-foreground" /><span className="min-w-0 flex-1 truncate">{any.email}</span><Copy className="size-3.5 text-muted-foreground" /></button>}
          {any?.phone && <a href={`tel:${any.phone}`} className="flex items-center gap-2"><Phone className="size-4 text-muted-foreground" />{any.phone}</a>}
          {addr && <button type="button" onClick={() => copy(addr)} className="flex items-start gap-2 text-left"><MapPin className="mt-0.5 size-4 text-muted-foreground" /><span className="min-w-0 flex-1 whitespace-pre-line">{addr}</span><Copy className="size-3.5 text-muted-foreground" /></button>}
        </div>
        {any?.phone && (
          <a href={`https://wa.me/${any.phone.replace(/\D/g, "")}`} target="_blank" rel="noreferrer" className="mt-3 flex h-11 items-center justify-center gap-2 rounded-2xl bg-[#25d366] text-sm font-semibold text-white">Message on WhatsApp</a>
        )}
      </Card>
      {w?.note && <Card className="p-4 text-sm"><p className="mb-1 font-bold">Note from buyer</p><p className="text-muted-foreground">{w.note}</p></Card>}
      {!isWeb && <p className="px-1 text-xs text-muted-foreground">Marketplace orders are fulfilled in that marketplace; OrchidBird keeps the stock in step.</p>}
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return <div className="flex justify-between text-muted-foreground"><span>{k}</span><span>{v}</span></div>;
}
