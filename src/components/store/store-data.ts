"use client";

// Data the Stores pages share: website orders, marketplace orders,
// products with their options, and store set-up.

import { useCallback, useEffect, useState } from "react";

export interface WebOrder {
  id: string;
  number: string;
  status: "pending" | "awaiting_payment" | "paid" | "cancelled" | "failed" | "refunded";
  fulfillment: "unfulfilled" | "packed" | "shipped" | "delivered";
  /** How the buyer chose to pay. */
  provider?: "paypal" | "stripe" | "razorpay" | "cod" | "manual" | "cashfree" | "mollie" | "flutterwave" | "paystack" | "airwallex" | "checkoutcom" | "adyen" | "square" | "whatsapp" | null;
  total: number;
  buyer_name: string | null;
  buyer_email: string | null;
  buyer_phone: string | null;
  country: string | null;
  lines: { description: string; qty: number; unitPrice?: number; lineTotal?: number }[];
  created_at: string;
  tracking?: string | null;
  subtotal?: number;
  discount?: number;
  shipping?: number;
  shipping_method?: string | null;
  fee?: number;
  tax?: number;
  tax_included?: boolean;
  duties?: number;
  ship_to?: { line1?: string; line2?: string; city?: string; state?: string; postcode?: string; country?: string };
  note?: string | null;
  paid_at?: string | null;
}
export interface MarketOrder {
  id: string;
  channel_id: string;
  number: string | null;
  status: string | null;
  payment_status: string | null;
  fulfillment_status: string | null;
  currency: string | null;
  total: number | null;
  buyer_name: string | null;
  buyer_email: string | null;
  buyer_phone: string | null;
  country: string | null;
  items: { name: string; option: string | null; qty: number }[];
  ordered_at: string | null;
}
export interface Channel {
  id: string;
  kind: string;
  name: string;
  status: string;
}
export interface Variant {
  id: string;
  name: string;
  sku: string | null;
  price: number | null;
  qty: number;
  avg_cost: number;
  low_stock_at: number;
  position: number;
}
export interface Product {
  id: string;
  name: string;
  sku: string | null;
  category: string | null;
  description: string | null;
  image_url: string | null;
  unit: string;
  option_name: string | null;
  price: number | null;
  price_currency: string;
  cost_currency: string;
  active: boolean;
  /** "sample:<theme>:<n>" for a theme's sample product. */
  external_key?: string | null;
  variants: Variant[];
}

/** One unified order row for lists. */
export interface AnyOrder {
  key: string;
  source: "website" | string;
  number: string;
  buyer: string;
  email: string | null;
  phone: string | null;
  country: string | null;
  when: string;
  total: number | null;
  currency: string;
  paid: boolean;
  payment: string;
  fulfillment: string;
  open: boolean;
  items: string;
  webId?: string;
  id: string;
}

const DONE = /fulfil|shipp|deliver|complete|closed/i;

export function unify(web: WebOrder[], market: MarketOrder[], channels: Channel[]): AnyOrder[] {
  const kind = new Map(channels.map((c) => [c.id, c.kind]));
  const a: AnyOrder[] = web
    .filter((o) => o.status !== "pending" && o.status !== "failed")
    .map((o) => ({
      key: `w-${o.id}`,
      source: "website",
      number: o.number,
      buyer: o.buyer_name || "Buyer",
      email: o.buyer_email,
      phone: o.buyer_phone,
      country: o.country,
      when: o.created_at,
      total: Number(o.total),
      currency: "USD",
      paid: o.status === "paid",
      payment: o.status === "awaiting_payment" ? (o.provider === "cod" ? "cash on delivery" : "awaiting transfer") : o.status,
      fulfillment: o.fulfillment,
      // Cash-on-delivery orders are shipped before they are paid.
      open: (o.status === "paid" || (o.status === "awaiting_payment" && o.provider === "cod")) && (o.fulfillment === "unfulfilled" || o.fulfillment === "packed"),
      items: o.lines.map((l) => `${l.qty} × ${l.description}`).join(", "),
      webId: o.id,
      id: o.id,
    }));
  const b: AnyOrder[] = market.map((o) => {
    const paid = /paid|complete/i.test(o.payment_status ?? "");
    const ful = o.fulfillment_status || "unfulfilled";
    return {
      key: `m-${o.id}`,
      source: kind.get(o.channel_id) ?? "store",
      number: o.number ? `#${o.number}` : "—",
      buyer: o.buyer_name || "Buyer",
      email: o.buyer_email,
      phone: o.buyer_phone,
      country: o.country,
      when: o.ordered_at ?? "",
      total: o.total,
      currency: o.currency || "USD",
      paid,
      payment: o.payment_status || "unknown",
      fulfillment: ful,
      open: paid && !DONE.test(ful) && !/cancel/i.test(o.status ?? ""),
      items: o.items.map((i) => `${i.qty} × ${i.name}${i.option ? ` (${i.option})` : ""}`).join(", "),
      id: o.id,
    };
  });
  return [...a, ...b].sort((x, y) => (y.when || "").localeCompare(x.when || ""));
}

export function money(n: number | null, currency = "USD"): string {
  if (n === null || !Number.isFinite(Number(n))) return "—";
  try {
    return new Intl.NumberFormat(undefined, { style: "currency", currency, maximumFractionDigits: 2 }).format(Number(n));
  } catch {
    return `${currency} ${Number(n).toFixed(2)}`;
  }
}

export const isLow = (v: Variant) => Number(v.qty) <= 0 || Number(v.qty) <= Number(v.low_stock_at);

// Kept between screens so switching tabs shows data at once, then refreshes
// quietly in the background (stale-while-revalidate). Fresh for 45 seconds.
const cache: { web?: WebOrder[]; market?: MarketOrder[]; channels?: Channel[]; products?: Product[]; ordersAt?: number; productsAt?: number } = {};
const inflight: { orders?: Promise<void>; products?: Promise<void> } = {};
const FRESH = 45_000;

function fetchOrders(): Promise<void> {
  inflight.orders ??= Promise.all([
    fetch("/api/site/orders").then((r) => r.json()).then((d) => { cache.web = d.orders ?? []; }).catch(() => { cache.web ??= []; }),
    fetch("/api/channels").then((r) => r.json()).then((d) => { cache.market = d.orders ?? []; cache.channels = d.channels ?? []; }).catch(() => { cache.market ??= []; }),
  ]).then(() => { cache.ordersAt = Date.now(); }).finally(() => { inflight.orders = undefined; });
  return inflight.orders;
}
function fetchProducts(): Promise<void> {
  inflight.products ??= fetch("/api/products")
    .then(async (r) => {
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Could not load products");
      cache.products = d.products ?? [];
      cache.productsAt = Date.now();
    })
    .finally(() => { inflight.products = undefined; });
  return inflight.products;
}

export function useStoreData(want: { orders?: boolean; products?: boolean }) {
  const [web, setWeb] = useState<WebOrder[] | null>(want.orders ? cache.web ?? null : null);
  const [market, setMarket] = useState<MarketOrder[] | null>(want.orders ? cache.market ?? null : null);
  const [channels, setChannels] = useState<Channel[]>(cache.channels ?? []);
  const [products, setProducts] = useState<Product[] | null>(want.products ? cache.products ?? null : null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (force = true) => {
    try {
      const jobs: Promise<void>[] = [];
      const now = Date.now();
      if (want.orders && (force || !cache.ordersAt || now - cache.ordersAt > FRESH)) jobs.push(fetchOrders());
      if (want.products && (force || !cache.productsAt || now - cache.productsAt > FRESH)) jobs.push(fetchProducts());
      await Promise.all(jobs);
      if (want.orders) {
        setWeb(cache.web ?? []);
        setMarket(cache.market ?? []);
        setChannels(cache.channels ?? []);
      }
      if (want.products) setProducts(cache.products ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [want.orders, want.products]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- show cached data, refresh if stale
    void load(false);
  }, [load]);

  const reload = useCallback(() => load(true), [load]);
  return { web, market, channels, products, error, reload };
}
