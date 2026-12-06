"use client";

// Website stores & marketplaces (Wix, Shopify, WooCommerce, Walmart, Amazon, eBay, Etsy): connect a store, see its orders, keep
// stock in step. Desktop /channels and the phone app's Stores screen.

import { useCallback, useEffect, useState, type CSSProperties } from "react";
import { AlertTriangle, CheckCircle2, Loader2, RefreshCw, ShoppingBag, Store, Unplug } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { AMAZON_MARKETPLACES } from "@/lib/channels/amazon";
import { LeadFeeds } from "@/components/sales/lead-feeds";
import { isSelloraApp, whatsappHref } from "@/lib/wa-link";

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

const SOON = ["GoDaddy", "Zoho Commerce", "Alibaba"];

type Kind = "wix" | "shopify" | "woocommerce" | "walmart" | "amazon" | "ebay" | "etsy";

const KIND_LABEL: Record<string, string> = { wix: "Wix", shopify: "Shopify", woocommerce: "WooCommerce", walmart: "Walmart", amazon: "Amazon", ebay: "eBay", etsy: "Etsy" };

interface Field {
  key: string;
  placeholder: string;
  secret?: boolean;
  optional?: boolean;
  /** A dropdown instead of a text box. */
  options?: { value: string; label: string }[];
}

const FORMS: Record<Kind, { steps: React.ReactNode[]; fields: Field[] }> = {
  wix: {
    steps: [
      <>Open your Wix dashboard. Its address looks like <span className="font-mono text-xs">manage.wix.com/dashboard/<b>site-ID</b>/home</span>: copy that site ID.</>,
      <>In Wix account settings → <b>API Keys</b>, generate a key named “Sellora” with Wix Stores (products, inventory) and eCommerce (orders) permissions.</>,
    ],
    fields: [
      { key: "site_id", placeholder: "Site ID" },
      { key: "api_key", placeholder: "API key", secret: true },
    ],
  },
  shopify: {
    steps: [
      <>In Shopify admin → <b>Settings → Apps → Develop apps</b>, build an app in the Dev Dashboard named “Sellora”.</>,
      <>Give it Admin API access: <span className="font-mono text-xs">read_products, read_inventory, write_inventory, read_orders, read_customers</span>. Release it and install it on your store.</>,
      <>Copy the app’s <b>Client ID</b> and <b>Client secret</b>. (An older app’s access token starting <span className="font-mono text-xs">shpat_</span> also works.)</>,
    ],
    fields: [
      { key: "shop", placeholder: "Store address, e.g. yourstore.myshopify.com" },
      { key: "client_id", placeholder: "Client ID", optional: true },
      { key: "client_secret", placeholder: "Client secret", secret: true, optional: true },
      { key: "access_token", placeholder: "or older access token (shpat_…)", secret: true, optional: true },
    ],
  },
  woocommerce: {
    steps: [
      <>In WordPress → <b>WooCommerce → Settings → Advanced → REST API</b>, click Add key, name it “Sellora”, permission <b>Read/Write</b>.</>,
      <>Copy the <b>Consumer key</b> (ck_…) and <b>Consumer secret</b> (cs_…).</>,
    ],
    fields: [
      { key: "url", placeholder: "Store address, e.g. https://shop.example.com" },
      { key: "consumer_key", placeholder: "Consumer key (ck_…)", secret: true },
      { key: "consumer_secret", placeholder: "Consumer secret (cs_…)", secret: true },
    ],
  },
  walmart: {
    steps: [
      <>In Walmart Seller Center → <b>Settings → API Key Management</b>, open the Developer Portal and create a key named “Sellora”.</>,
      <>Give it access to <b>Orders</b>, <b>Items</b> and <b>Inventory</b>. Copy the <b>Client ID</b> and <b>Client Secret</b>.</>,
    ],
    fields: [
      { key: "client_id", placeholder: "Client ID" },
      { key: "client_secret", placeholder: "Client Secret", secret: true },
    ],
  },
  amazon: {
    steps: [
      <>In Seller Central → <b>Apps and Services → Develop Apps</b>, register as a private developer if asked, then add a new app client named “Sellora” with the <b>Product Listing</b>, <b>Inventory and Order Tracking</b> roles.</>,
      <>Open the app’s <b>LWA credentials</b> and copy the <b>Client ID</b> and <b>Client Secret</b>. Then choose <b>Authorize</b> for your own account and copy the <b>Refresh Token</b>.</>,
      <>Your <b>Seller ID</b> is under Settings → Account Info → Merchant Token.</>,
    ],
    fields: [
      { key: "marketplace_id", placeholder: "Marketplace", options: Object.entries(AMAZON_MARKETPLACES).map(([value, m]) => ({ value, label: `Amazon ${m.label}` })) },
      { key: "seller_id", placeholder: "Seller ID (Merchant Token)" },
      { key: "client_id", placeholder: "LWA Client ID (amzn1.application-oa2-client…)" },
      { key: "client_secret", placeholder: "LWA Client Secret", secret: true },
      { key: "refresh_token", placeholder: "Refresh Token (Atzr|…)", secret: true },
    ],
  },
  ebay: {
    steps: [
      <>At developer.ebay.com → <b>Application Keys</b>, create a <b>Production</b> keyset named “Sellora” and copy the <b>App ID</b> and <b>Cert ID</b>.</>,
      <>Open <b>User Tokens</b>, choose “Get OAuth User Token”, sign in with your eBay seller account and allow access. Copy the <b>refresh token</b>.</>,
      <>Stock is set only for items listed through eBay’s Inventory API; orders sync for every listing.</>,
    ],
    fields: [
      { key: "client_id", placeholder: "App ID (Client ID)" },
      { key: "client_secret", placeholder: "Cert ID (Client Secret)", secret: true },
      { key: "refresh_token", placeholder: "Refresh token (v^1.1#…)", secret: true },
    ],
  },
  etsy: {
    steps: [
      <>At etsy.com/developers → <b>Create a New App</b> named “Sellora”. Set its callback URL to <span className="break-all font-mono text-xs">{typeof window !== "undefined" ? window.location.origin : ""}/api/channels/etsy/callback</span>.</>,
      <>Copy the app’s <b>Keystring</b> and <b>Shared secret</b>, paste them below and press Connect. Etsy then asks you to allow access to your shop.</>,
    ],
    fields: [
      { key: "keystring", placeholder: "Keystring" },
      { key: "secret", placeholder: "Shared secret", secret: true },
    ],
  },
};

function ConnectStore({ onDone }: { onDone: () => void }) {
  const [kind, setKind] = useState<Kind>("shopify");
  const [values, setValues] = useState<Record<string, string>>({});
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const form = FORMS[kind];
  const ready =
    form.fields.filter((f) => !f.optional).every((f) => values[f.key]?.trim()) &&
    (kind !== "shopify" || !!values.access_token?.trim() || (!!values.client_id?.trim() && !!values.client_secret?.trim()));
  const submit = async () => {
    setBusy(true);
    if (kind === "etsy") {
      try {
        const r = await api<{ url: string }>("/api/channels/etsy/start", { method: "POST", body: JSON.stringify({ name, ...values }) });
        window.location.href = r.url;
      } catch (e) {
        toast.error((e as Error).message);
        setBusy(false);
      }
      return;
    }
    try {
      const r = await api<{
        products?: { products_created: number; variants_created: number; linked_by_sku: number };
        products_error?: string;
        orders?: { fetched: number };
        orders_error?: string;
      }>("/api/channels", { method: "POST", body: JSON.stringify({ kind, name, ...values }) });
      setValues({});
      const parts = [
        r.products ? `${r.products.products_created} products, ${r.products.variants_created} options added` : null,
        r.orders ? `${r.orders.fetched} recent orders` : null,
      ].filter(Boolean);
      toast.success(`${KIND_LABEL[kind]} connected${parts.length ? `: ${parts.join(", ")}` : ""}`);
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
        <h2 className="font-semibold">Connect a website store</h2>
      </div>
      <div className="grid grid-cols-4 gap-2 sm:grid-cols-7">
        {(Object.keys(FORMS) as Kind[]).map((k) => (
          <button
            key={k}
            onClick={() => {
              setKind(k);
              setValues({});
            }}
            className={cn("h-10 rounded-xl border text-sm font-medium", kind === k && "border-primary bg-primary/15 text-primary")}
          >
            {KIND_LABEL[k]}
          </button>
        ))}
      </div>
      <ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
        {form.steps.map((st, i) => (
          <li key={i}>{st}</li>
        ))}
        <li>Paste below. Keys are stored encrypted and never shown again.</li>
      </ol>
      <input className={fieldCls} placeholder="Store name (optional)" value={name} onChange={(e) => setName(e.target.value)} />
      {/* Not a sign-in form: text inputs (secrets masked with CSS) so the
          browser never autofills a saved email and password here. */}
      {form.fields.map((f) =>
        f.options ? (
          <select
            key={`${kind}-${f.key}`}
            aria-label={f.placeholder}
            className={fieldCls}
            value={values[f.key] ?? ""}
            onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
          >
            <option value="">{f.placeholder}…</option>
            {f.options.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        ) : (
        <input
          key={`${kind}-${f.key}`}
          className={fieldCls}
          placeholder={f.placeholder}
          name={`store-${f.key}`}
          type="text"
          style={f.secret ? ({ WebkitTextSecurity: "disc" } as CSSProperties) : undefined}
          value={values[f.key] ?? ""}
          onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
          autoComplete="off"
          spellCheck={false}
          data-1p-ignore
          data-lpignore="true"
        />
        ),
      )}
      <button
        onClick={submit}
        disabled={busy || !ready}
        className="flex h-11 items-center justify-center gap-2 rounded-xl bg-primary font-semibold text-primary-foreground disabled:opacity-50"
      >
        {busy && <Loader2 className="size-4 animate-spin" />}
        {busy ? (kind === "etsy" ? "Opening Etsy…" : "Connecting and importing…") : `Connect ${KIND_LABEL[kind]}`}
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
  const v1 = ch.kind === "wix" && !!ch.catalog_version && ch.catalog_version !== "V3_CATALOG";
  const label = KIND_LABEL[ch.kind] ?? "the store";
  return (
    <div className="flex flex-col gap-3 rounded-2xl border bg-card p-4">
      <div className="flex items-center gap-2">
        <Store className="size-5 text-primary" aria-hidden="true" />
        <div className="min-w-0">
          <h2 className="truncate font-semibold">{ch.name}</h2>
          <p className="text-xs text-muted-foreground">{KIND_LABEL[ch.kind] ?? ch.kind} · {ch.listings} options linked</p>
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
        <div>Latest order update: <span className="text-foreground">{when(ch.orders_synced_until)}</span></div>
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
                `Send Sellora stock to ${label}? Options whose stock you manage in Sellora will show that exact quantity there; any at 0 show as out of stock.`,
              )
            )
              return;
            patch({ push_stock: e.target.checked });
          }}
        />
        <span>
          <b>Send stock to {label}</b>
          <span className="block text-xs text-muted-foreground">
            Off by default. Only options you have counted or moved in Sellora are sent; the rest stay as they are on the store.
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
          href={whatsappHref(o.buyer_phone)}
          target={isSelloraApp() ? undefined : "_blank"}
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
  // Back from the Etsy sign-in.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const ok = q.get("connected");
    const err = q.get("error");
    if (!ok && !err) return;
    if (ok) toast.success(`${ok} connected. Products and recent orders were imported.`);
    if (err) toast.error(err);
    q.delete("connected");
    q.delete("error");
    window.history.replaceState(null, "", `${window.location.pathname}${q.toString() ? `?${q}` : ""}`);
  }, []);

  if (error) return <p className="text-sm text-destructive">{error}</p>;
  if (!data) return <Loader2 className="mx-auto mt-8 size-6 animate-spin text-muted-foreground" />;
  const byId = new Map(data.channels.map((c) => [c.id, c]));

  return (
    <div className="flex flex-col gap-4">
      {data.channels.map((c) => (
        <ChannelCard key={c.id} ch={c} onChange={() => void load()} />
      ))}
      {data.channels.length === 0 ? (
        <ConnectStore onDone={() => void load()} />
      ) : (
        <details className="rounded-2xl border bg-card p-4">
          <summary className="cursor-pointer text-sm font-semibold">Connect another store (Wix, Shopify, WooCommerce, Walmart, Amazon, eBay, Etsy)</summary>
          <div className="mt-3">
            <ConnectStore onDone={() => void load()} />
          </div>
        </details>
      )}

      <LeadFeeds />

      <section className="flex flex-col gap-2">
        <h2 className="text-sm font-bold">Store orders</h2>
        {data.orders.length === 0 && <p className="text-sm text-muted-foreground">No store orders yet.</p>}
        {data.orders.map((o) => (
          <OrderRow key={o.id} o={o} channel={byId.get(o.channel_id)} />
        ))}
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-sm font-bold">More stores and marketplaces</h2>
        <div className="grid grid-cols-4 gap-2 sm:grid-cols-7">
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
