"use client";

// Website stores & marketplaces: connect a store, see its orders, keep
// stock in step. Desktop /channels and the phone app's Stores screen.

import { useCallback, useEffect, useState, type CSSProperties } from "react";
import { AlertTriangle, CheckCircle2, Loader2, RefreshCw, ShoppingBag, Store, Unplug } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

interface Channel {
  id: string;
  kind: string;
  name: string;
  external_id: string;
  catalog_version: string | null;
  currency: string | null;
  import_orders: boolean;
  push_stock: boolean;
  status: "ok" | "error";
  last_error: string | null;
  products_synced_at: string | null;
  orders_synced_until: string | null;
  stock_pushed_at: string | null;
  listings: number;
}

interface Order {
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
  stock_applied_at: string | null;
  stock_note: string | null;
}

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) } });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body?.error ?? `Request failed (${res.status})`);
  return body as T;
}

const fieldCls = "h-11 w-full rounded-xl border bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring";
const when = (s: string | null) => (s ? new Date(s).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "never");
const money = (n: number | null, c: string | null) =>
  n === null ? "" : new Intl.NumberFormat("en-US", { style: "currency", currency: c || "USD" }).format(Number(n));

const SOON = [
  "Shopify", "WooCommerce", "GoDaddy", "Zoho Commerce",
  "Amazon", "Walmart", "Etsy", "eBay", "Alibaba", "IndiaMART", "TradeIndia",
];

function ConnectWix({ onDone }: { onDone: () => void }) {
  const [siteId, setSiteId] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true);
    try {
      const r = await api<{
        products?: { products_created: number; variants_created: number; linked_by_sku: number };
        products_error?: string;
        orders?: { fetched: number };
        orders_error?: string;
      }>("/api/channels", {
        method: "POST",
        body: JSON.stringify({ kind: "wix", site_id: siteId, api_key: apiKey, name }),
      });
      setApiKey("");
      const parts = [
        r.products ? `${r.products.products_created} products, ${r.products.variants_created} options added` : null,
        r.orders ? `${r.orders.fetched} recent orders` : null,
      ].filter(Boolean);
      toast.success(`Wix connected${parts.length ? `: ${parts.join(", ")}` : ""}`);
      if (r.products_error) toast.warning(r.products_error);
      if (r.orders_error) toast.warning(r.orders_error);
      onDone();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-col gap-3 rounded-2xl border bg-card p-4">
      <div className="flex items-center gap-2">
        <ShoppingBag className="size-5 text-primary" aria-hidden="true" />
        <h2 className="font-semibold">Connect your Wix store</h2>
      </div>
      <ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
        <li>Open your Wix dashboard. Its address looks like <span className="font-mono text-xs">manage.wix.com/dashboard/<b>site-ID</b>/home</span>: copy that site ID.</li>
        <li>In your Wix account settings, open <b>API Keys</b> and generate a key named “Sellora” with Wix Stores (products, inventory) and eCommerce (orders) permissions.</li>
        <li>Paste both below. The key is stored encrypted and never shown again.</li>
      </ol>
      <input className={fieldCls} placeholder="Store name, e.g. arrowexim.com" value={name} onChange={(e) => setName(e.target.value)} />
      {/* Not a sign-in form: text inputs (key masked with CSS) so the
          browser never autofills a saved email and password here. */}
      <input
        className={fieldCls}
        placeholder="Site ID"
        name="wix-site-id"
        value={siteId}
        onChange={(e) => setSiteId(e.target.value)}
        autoComplete="off"
        spellCheck={false}
        data-1p-ignore
        data-lpignore="true"
      />
      <input
        className={fieldCls}
        placeholder="API key"
        name="wix-api-key"
        type="text"
        style={{ WebkitTextSecurity: "disc" } as CSSProperties}
        value={apiKey}
        onChange={(e) => setApiKey(e.target.value)}
        autoComplete="off"
        spellCheck={false}
        data-1p-ignore
        data-lpignore="true"
      />
      <button
        onClick={submit}
        disabled={busy || !siteId.trim() || !apiKey.trim()}
        className="flex h-11 items-center justify-center gap-2 rounded-xl bg-primary font-semibold text-primary-foreground disabled:opacity-50"
      >
        {busy && <Loader2 className="size-4 animate-spin" />}
        {busy ? "Connecting and importing…" : "Connect Wix"}
      </button>
    </div>
  );
}

function ChannelCard({ ch, onChange }: { ch: Channel; onChange: () => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const sync = async (what: "orders" | "products" | "stock") => {
    setBusy(what);
    try {
      const r = await api<{
        products?: { products_created: number; variants_created: number; linked_by_sku: number; listings: number };
        orders?: { fetched: number; new_sales: number };
        stock?: { updated: number; failed: number };
      }>(`/api/channels/${ch.id}/sync`, { method: "POST", body: JSON.stringify({ what }) });
      if (r.products) toast.success(`${r.products.listings} store options linked (${r.products.variants_created} new)`);
      if (r.orders) toast.success(`${r.orders.fetched} order updates, ${r.orders.new_sales} new sales`);
      if (r.stock) toast.success(`Stock sent for ${r.stock.updated} options${r.stock.failed ? `, ${r.stock.failed} failed` : ""}`);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
      onChange();
    }
  };
  const patch = async (body: Record<string, unknown>) => {
    try {
      await api(`/api/channels/${ch.id}`, { method: "PATCH", body: JSON.stringify(body) });
      onChange();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  const disconnect = async () => {
    if (!window.confirm(`Disconnect ${ch.name}? Products and stock stay in Sellora.`)) return;
    try {
      await api(`/api/channels/${ch.id}`, { method: "DELETE" });
      toast.success("Disconnected");
      onChange();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  const v1 = ch.catalog_version && ch.catalog_version !== "V3_CATALOG";
  return (
    <div className="flex flex-col gap-3 rounded-2xl border bg-card p-4">
      <div className="flex items-center gap-2">
        <Store className="size-5 text-primary" aria-hidden="true" />
        <div className="min-w-0">
          <h2 className="truncate font-semibold">{ch.name}</h2>
          <p className="text-xs text-muted-foreground">Wix · {ch.listings} options linked</p>
        </div>
        {ch.status === "ok" ? (
          <span className="ml-auto flex items-center gap-1 rounded-full bg-primary/15 px-2.5 py-1 text-[11px] font-semibold text-primary">
            <CheckCircle2 className="size-3.5" /> Connected
          </span>
        ) : (
          <span className="ml-auto flex items-center gap-1 rounded-full bg-destructive/15 px-2.5 py-1 text-[11px] font-semibold text-destructive">
            <AlertTriangle className="size-3.5" /> Problem
          </span>
        )}
      </div>
      {ch.last_error && <p className="rounded-xl bg-destructive/10 p-2.5 text-sm text-destructive">{ch.last_error}</p>}
      {v1 && <p className="text-sm text-muted-foreground">This store uses the older Wix catalog: orders sync now, products and stock come next.</p>}
      <dl className="grid grid-cols-1 gap-1 text-xs text-muted-foreground sm:grid-cols-3">
        <div>Orders checked: <span className="text-foreground">{when(ch.orders_synced_until)}</span></div>
        <div>Products imported: <span className="text-foreground">{when(ch.products_synced_at)}</span></div>
        <div>Stock sent: <span className="text-foreground">{when(ch.stock_pushed_at)}</span></div>
      </dl>
      <div className="grid grid-cols-3 gap-2">
        {(["orders", "products", "stock"] as const).map((w) => (
          <button
            key={w}
            onClick={() => sync(w)}
            disabled={!!busy || (w !== "orders" && !!v1) || (w === "stock" && !ch.push_stock)}
            className="flex h-10 items-center justify-center gap-1.5 rounded-xl border text-sm font-medium disabled:opacity-40"
          >
            {busy === w ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
            {w === "orders" ? "Orders" : w === "products" ? "Products" : "Stock"}
          </button>
        ))}
      </div>
      <label className="flex items-start gap-3 text-sm">
        <input type="checkbox" className="mt-0.5 size-4 accent-primary" checked={ch.import_orders} onChange={(e) => patch({ import_orders: e.target.checked })} />
        <span>
          <b>Bring in orders</b>
          <span className="block text-xs text-muted-foreground">Every 30 minutes. Paid orders come off Sellora stock once, and you get a phone alert.</span>
        </span>
      </label>
      <label className="flex items-start gap-3 text-sm">
        <input
          type="checkbox"
          className="mt-0.5 size-4 accent-primary"
          checked={ch.push_stock}
          disabled={!!v1}
          onChange={(e) => {
            if (
              e.target.checked &&
              !window.confirm(
                "Send Sellora stock to Wix? Options whose stock you manage in Sellora will show that exact quantity on Wix; any at 0 show as out of stock.",
              )
            )
              return;
            patch({ push_stock: e.target.checked });
          }}
        />
        <span>
          <b>Send stock to Wix</b>
          <span className="block text-xs text-muted-foreground">
            Off by default. Only options you have counted or moved in Sellora are sent; the rest stay as they are on Wix.
          </span>
        </span>
      </label>
      <button onClick={disconnect} className="flex items-center gap-1.5 self-start text-xs text-muted-foreground hover:text-destructive">
        <Unplug className="size-3.5" /> Disconnect
      </button>
    </div>
  );
}

function OrderRow({ o, channel }: { o: Order; channel?: Channel }) {
  const paid = o.payment_status === "PAID";
  return (
    <div className="flex flex-col gap-1 rounded-2xl border bg-card p-3.5">
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-sm font-semibold">
          #{o.number} · {o.buyer_name || o.buyer_email || "Buyer"}
          {o.country ? ` · ${o.country}` : ""}
        </span>
        <span
          className={cn(
            "shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold",
            o.status === "CANCELED" ? "bg-muted text-muted-foreground" : paid ? "bg-primary/15 text-primary" : "bg-destructive/15 text-destructive",
          )}
        >
          {o.status === "CANCELED" ? "Cancelled" : paid ? (o.fulfillment_status === "FULFILLED" ? "Shipped" : "Paid · to ship") : "Not paid"}
        </span>
      </div>
      <div className="text-[13px] text-muted-foreground">
        {o.items.map((i) => `${i.qty} × ${i.name}${i.option ? ` (${i.option})` : ""}`).join(" · ")}
      </div>
      <div className="flex items-center justify-between text-sm">
        <span className="font-bold">{money(o.total, o.currency)}</span>
        <span className="text-xs text-muted-foreground">
          {channel?.name ?? "Store"} · {o.ordered_at ? new Date(o.ordered_at).toLocaleDateString("en-IN") : ""}
        </span>
      </div>
      {o.stock_note && <p className="text-xs text-muted-foreground">{o.stock_note}</p>}
      {o.buyer_phone && (
        <a
          href={`https://wa.me/${o.buyer_phone.replace(/\D/g, "")}`}
          target="_blank"
          rel="noreferrer"
          className="self-start text-xs font-medium text-primary"
        >
          WhatsApp {o.buyer_phone}
        </a>
      )}
    </div>
  );
}

export function ChannelsManager() {
  const [data, setData] = useState<{ channels: Channel[]; orders: Order[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(
    () => api<{ channels: Channel[]; orders: Order[] }>("/api/channels").then(setData, (e: Error) => setError(e.message)),
    [],
  );
  useEffect(() => {
    void load();
  }, [load]);

  if (error) return <p className="text-sm text-destructive">{error}</p>;
  if (!data) return <Loader2 className="mx-auto mt-8 size-6 animate-spin text-muted-foreground" />;
  const byId = new Map(data.channels.map((c) => [c.id, c]));
  const hasWix = data.channels.some((c) => c.kind === "wix");
  return (
    <div className="flex flex-col gap-4">
      {data.channels.map((c) => (
        <ChannelCard key={c.id} ch={c} onChange={() => void load()} />
      ))}
      {!hasWix && <ConnectWix onDone={() => void load()} />}
      {hasWix && (
        <details className="rounded-2xl border bg-card p-4">
          <summary className="cursor-pointer text-sm font-semibold">Connect another Wix store</summary>
          <div className="mt-3">
            <ConnectWix onDone={() => void load()} />
          </div>
        </details>
      )}

      <section className="flex flex-col gap-2">
        <h2 className="text-sm font-bold">Store orders</h2>
        {data.orders.length === 0 && <p className="text-sm text-muted-foreground">No store orders yet.</p>}
        {data.orders.map((o) => (
          <OrderRow key={o.id} o={o} channel={byId.get(o.channel_id)} />
        ))}
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-sm font-bold">More stores and marketplaces</h2>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {SOON.map((s) => (
            <div key={s} className="flex items-center justify-between rounded-xl border bg-card px-3 py-2.5 text-sm">
              <span>{s}</span>
              <span className="text-[9.5px] font-bold text-destructive">SOON</span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
