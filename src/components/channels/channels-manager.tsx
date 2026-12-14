"use client";

// Website stores & marketplaces (Wix, Shopify, WooCommerce, Walmart, Amazon, eBay, Etsy): connect a store, see its orders, keep
// stock in step. Desktop /channels and the phone app's Stores screen.

import { useCallback, useEffect, useState, type CSSProperties } from "react";
import { AlertTriangle, ArrowRight, CheckCircle2, Loader2, Package, Plus, RefreshCw, ShoppingBag, Unplug, X, Zap } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { AMAZON_MARKETPLACES } from "@/lib/channels/amazon";
import { ProductFeedCard } from "./product-feed-card";
import { Switch } from "@/components/ui/switch";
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
  settings?: { create_products?: boolean; unmatched?: { name: string; sku: string | null }[] } | null;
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
const money = (n: number | null, c: string | null) =>
  n === null ? "" : new Intl.NumberFormat("en-US", { style: "currency", currency: c || "USD" }).format(Number(n));

type Kind = "wix" | "shopify" | "woocommerce" | "bigcommerce" | "squarespace" | "tiktok" | "walmart" | "amazon" | "ebay" | "etsy";

const KIND_LABEL: Record<string, string> = { wix: "Wix", shopify: "Shopify", woocommerce: "WooCommerce", bigcommerce: "BigCommerce", squarespace: "Squarespace", tiktok: "TikTok Shop", walmart: "Walmart", amazon: "Amazon", ebay: "eBay", etsy: "Etsy" };

/** Brand-coloured marks (letters, not logos) and one line about each channel. */
const BRAND: Record<string, { mark: string; bg: string; fg: string; blurb: string; type: string }> = {
  wix: { mark: "W", bg: "#0c0c0c", fg: "#ffffff", blurb: "Your Wix store: products, orders and stock.", type: "Website" },
  shopify: { mark: "S", bg: "#95bf47", fg: "#0d2b05", blurb: "Sync your Shopify catalogue and orders.", type: "Website" },
  woocommerce: { mark: "Wc", bg: "#7f54b3", fg: "#ffffff", blurb: "WordPress shops with WooCommerce.", type: "Website" },
  bigcommerce: { mark: "B", bg: "#121118", fg: "#ffffff", blurb: "BigCommerce stores: catalogue, orders and stock.", type: "Website" },
  squarespace: { mark: "Sq", bg: "#000000", fg: "#ffffff", blurb: "Squarespace Commerce products, orders and stock.", type: "Website" },
  tiktok: { mark: "TS", bg: "#010101", fg: "#25f4ee", blurb: "Sell in TikTok Shop with orders and stock in step.", type: "Social commerce" },
  walmart: { mark: "W", bg: "#0071dc", fg: "#ffc220", blurb: "Walmart Marketplace orders and inventory.", type: "Marketplace" },
  amazon: { mark: "a", bg: "#232f3e", fg: "#ff9900", blurb: "Amazon Seller Central, any marketplace.", type: "Marketplace" },
  ebay: { mark: "e", bg: "#ffffff", fg: "#e53238", blurb: "eBay listings, orders and stock.", type: "Marketplace" },
  etsy: { mark: "E", bg: "#f1641e", fg: "#ffffff", blurb: "Your Etsy shop, signed in with Etsy.", type: "Marketplace" },
};

function Mark({ kind, size = "md" }: { kind: string; size?: "sm" | "md" | "lg" }) {
  const b = BRAND[kind] ?? { mark: "?", bg: "#6d4cff", fg: "#fff" };
  return (
    <span
      aria-hidden="true"
      className={cn("flex flex-none items-center justify-center rounded-xl font-bold shadow-sm ring-1 ring-black/5", size === "lg" ? "size-12 text-lg" : size === "sm" ? "size-8 rounded-lg text-sm" : "size-10 text-base")}
      style={{ background: b.bg, color: b.fg }}
    >
      {b.mark}
    </span>
  );
}

const ago = (s: string | null) => {
  if (!s) return "Never";
  const m = Math.round((Date.now() - new Date(s).getTime()) / 60000);
  if (m < 1) return "Just now";
  if (m < 60) return `${m} min ago`;
  if (m < 48 * 60) return `${Math.round(m / 60)} h ago`;
  return `${Math.round(m / 1440)} days ago`;
};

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
      <>In Wix account settings → <b>API Keys</b>, generate a key named “OrchidBird” with Wix Stores (products, inventory) and eCommerce (orders) permissions.</>,
    ],
    fields: [
      { key: "site_id", placeholder: "Site ID" },
      { key: "api_key", placeholder: "API key", secret: true },
    ],
  },
  shopify: {
    steps: [
      <>In Shopify admin → <b>Settings → Apps → Develop apps</b>, build an app in the Dev Dashboard named “OrchidBird”.</>,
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
      <>In WordPress → <b>WooCommerce → Settings → Advanced → REST API</b>, click Add key, name it “OrchidBird”, permission <b>Read/Write</b>.</>,
      <>Copy the <b>Consumer key</b> (ck_…) and <b>Consumer secret</b> (cs_…).</>,
    ],
    fields: [
      { key: "url", placeholder: "Store address, e.g. https://shop.example.com" },
      { key: "consumer_key", placeholder: "Consumer key (ck_…)", secret: true },
      { key: "consumer_secret", placeholder: "Consumer secret (cs_…)", secret: true },
    ],
  },
  bigcommerce: {
    steps: [
      <>In BigCommerce → <b>Settings → Store-level API accounts</b>, create an API account named “OrchidBird” (token type: V2/V3 API token).</>,
      <>Set scopes: <b>Products</b> modify, <b>Orders</b> read-only, <b>Information &amp; settings</b> read-only. Save.</>,
      <>Copy the <b>Access token</b>, and the <b>store hash</b>: the code after <span className="font-mono text-xs">/stores/</span> in the API path.</>,
    ],
    fields: [
      { key: "store_hash", placeholder: "Store hash, e.g. abc123xyz" },
      { key: "access_token", placeholder: "Access token", secret: true },
    ],
  },
  squarespace: {
    steps: [
      <>In Squarespace → <b>Settings → Advanced → Developer API keys</b>, generate a key named “OrchidBird”. Your site needs a Commerce plan.</>,
      <>Allow <b>Orders</b> (read), <b>Products</b> (read) and <b>Inventory</b> (read and write). Copy the key: Squarespace shows it once.</>,
    ],
    fields: [{ key: "api_key", placeholder: "API key", secret: true }],
  },
  tiktok: {
    steps: [
      <>In TikTok Shop <b>Partner Center</b>, create an app named “OrchidBird” with the <b>Product</b>, <b>Order</b> and <b>Inventory</b> scopes.</>,
      <>Set its redirect URL to <span className="break-all font-mono text-xs">{typeof window !== "undefined" ? window.location.origin : ""}/api/channels/tiktok/callback</span>.</>,
      <>Copy the <b>App key</b>, <b>App secret</b> and <b>Service ID</b>, paste them below and press Connect. TikTok then asks you to authorize your shop.</>,
    ],
    fields: [
      { key: "region", placeholder: "Where your shop sells", options: [{ value: "global", label: "Global (UK, Europe, Asia)" }, { value: "us", label: "United States" }] },
      { key: "app_key", placeholder: "App key" },
      { key: "app_secret", placeholder: "App secret", secret: true },
      { key: "service_id", placeholder: "Service ID" },
    ],
  },
  walmart: {
    steps: [
      <>In Walmart Seller Center → <b>Settings → API Key Management</b>, open the Developer Portal and create a key named “OrchidBird”.</>,
      <>Give it access to <b>Orders</b>, <b>Items</b> and <b>Inventory</b>. Copy the <b>Client ID</b> and <b>Client Secret</b>.</>,
    ],
    fields: [
      { key: "client_id", placeholder: "Client ID" },
      { key: "client_secret", placeholder: "Client Secret", secret: true },
    ],
  },
  amazon: {
    steps: [
      <>In Seller Central → <b>Apps and Services → Develop Apps</b>, register as a private developer if asked, then add a new app client named “OrchidBird” with the <b>Product Listing</b>, <b>Inventory and Order Tracking</b> roles.</>,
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
      <>At developer.ebay.com → <b>Application Keys</b>, create a <b>Production</b> keyset named “OrchidBird” and copy the <b>App ID</b> and <b>Cert ID</b>.</>,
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
      <>At etsy.com/developers → <b>Create a New App</b> named “OrchidBird”. Set its callback URL to <span className="break-all font-mono text-xs">{typeof window !== "undefined" ? window.location.origin : ""}/api/channels/etsy/callback</span>.</>,
      <>Copy the app’s <b>Keystring</b> and <b>Shared secret</b>, paste them below and press Connect. Etsy then asks you to allow access to your shop.</>,
    ],
    fields: [
      { key: "keystring", placeholder: "Keystring" },
      { key: "secret", placeholder: "Shared secret", secret: true },
    ],
  },
};

function ConnectStore({ kind, onDone, onClose }: { kind: Kind; onDone: () => void; onClose: () => void }) {
  const [values, setValues] = useState<Record<string, string>>({});
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const form = FORMS[kind];
  const ready =
    form.fields.filter((f) => !f.optional).every((f) => values[f.key]?.trim()) &&
    (kind !== "shopify" || !!values.access_token?.trim() || (!!values.client_id?.trim() && !!values.client_secret?.trim()));
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !busy && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onClose]);
  const submit = async () => {
    setBusy(true);
    if (kind === "etsy" || kind === "tiktok") {
      try {
        const r = await api<{ url: string }>(`/api/channels/${kind}/start`, { method: "POST", body: JSON.stringify({ name, ...values }) });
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
      onClose();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const b = BRAND[kind];
  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-labelledby="connect-title">
      <button type="button" aria-label="Close" onClick={() => !busy && onClose()} className="absolute inset-0 bg-[#140f22]/50 backdrop-blur-[2px]" />
      <div className="relative flex h-full w-full max-w-[480px] flex-col overflow-y-auto border-l bg-card text-card-foreground shadow-2xl">
        <div className="relative overflow-hidden border-b p-5">
          <div aria-hidden="true" className="absolute inset-x-0 top-0 h-1" style={{ background: b.bg === "#ffffff" ? "linear-gradient(90deg,#e53238,#0064d2,#f5af02,#86b817)" : b.bg }} />
          <div className="flex items-start gap-3">
            <Mark kind={kind} size="lg" />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{b.type}</p>
              <h2 id="connect-title" className="font-display text-2xl leading-tight">Connect {KIND_LABEL[kind]}</h2>
              <p className="mt-1 text-sm text-muted-foreground">{b.blurb}</p>
            </div>
            <button type="button" onClick={onClose} disabled={busy} aria-label="Close" className="flex size-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted">
              <X className="size-4" />
            </button>
          </div>
        </div>
        <div className="flex flex-1 flex-col gap-5 p-5">
          <ol className="m-0 flex list-none flex-col gap-3 p-0">
            {[...form.steps, <>Paste the details below. Keys are stored encrypted and never shown again.</>].map((st, i) => (
              <li key={i} className="flex gap-3 text-sm leading-relaxed">
                <span className="flex size-6 flex-none items-center justify-center rounded-full bg-primary-soft-2 text-xs font-bold text-primary">{i + 1}</span>
                <span className="text-muted-foreground [&_b]:text-foreground">{st}</span>
              </li>
            ))}
          </ol>
          <div className="flex flex-col gap-2.5 rounded-2xl border bg-card-2 p-4">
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
                  aria-label={f.placeholder}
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
          </div>
        </div>
        <div className="sticky bottom-0 flex gap-2 border-t bg-card p-4">
          <button type="button" onClick={onClose} disabled={busy} className="h-11 rounded-xl border px-4 text-sm font-medium hover:bg-muted">Cancel</button>
          <button
            type="button"
            onClick={submit}
            disabled={busy || !ready}
            className="flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-primary text-sm font-semibold text-primary-foreground shadow-[0_6px_18px_-8px_var(--primary)] disabled:opacity-50"
          >
            {busy && <Loader2 className="size-4 animate-spin" />}
            {busy ? (kind === "etsy" || kind === "tiktok" ? `Opening ${KIND_LABEL[kind]}…` : "Connecting and importing…") : `Connect ${KIND_LABEL[kind]}`}
          </button>
        </div>
      </div>
    </div>
  );
}

function SyncTile({ label, when: at, busy, disabled, onClick, icon: Icon }: { label: string; when: string | null; busy: boolean; disabled: boolean; onClick: () => void; icon: typeof RefreshCw }) {
  return (
    <div className="flex flex-col gap-2 rounded-xl border bg-card-2 p-3">
      <div className="flex items-center gap-2 text-xs font-semibold text-muted-foreground">
        <Icon className="size-3.5" aria-hidden="true" /> {label}
      </div>
      <div className="text-sm font-semibold">{ago(at)}</div>
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        className="mt-auto flex h-8 items-center justify-center gap-1.5 rounded-lg border bg-card text-xs font-semibold hover:border-primary hover:text-primary disabled:opacity-40"
      >
        {busy ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />} Sync now
      </button>
    </div>
  );
}

function ChannelCard({ ch, orders, onChange }: { ch: Channel; orders: number; onChange: () => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const sync = async (what: "orders" | "products" | "stock") => {
    setBusy(what);
    try {
      const r = await api<{
        products?: { products_created: number; variants_created: number; linked_by_sku: number; linked_by_name?: number; unmatched?: number; listings: number };
        orders?: { fetched: number; new_sales: number };
        stock?: { updated: number; failed: number };
      }>(`/api/channels/${ch.id}/sync`, { method: "POST", body: JSON.stringify({ what }) });
      if (r.products) toast.success(`${r.products.listings} listings linked to your products${r.products.variants_created ? ` (${r.products.variants_created} new)` : ""}${r.products.unmatched ? ` · ${r.products.unmatched} with no match, not added` : ""}`);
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
    if (!window.confirm(`Disconnect ${ch.name}? Products and stock stay in OrchidBird.`)) return;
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
  const ok = ch.status === "ok";
  return (
    <article className="flex flex-col overflow-hidden rounded-2xl border bg-card shadow-[var(--shadow-card)]">
      <div className="flex items-center gap-3 border-b p-4">
        <Mark kind={ch.kind} />
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-[15px] font-semibold">{ch.name}</h3>
          <p className="text-xs text-muted-foreground">{BRAND[ch.kind]?.type ?? "Channel"} · {KIND_LABEL[ch.kind] ?? ch.kind}{ch.currency ? ` · ${ch.currency}` : ""}</p>
        </div>
        <span className={cn("flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold", ok ? "bg-[#14a670]/12 text-[#0b8a5a]" : "bg-destructive/12 text-destructive")}>
          <span aria-hidden="true" className={cn("size-1.5 rounded-full", ok ? "bg-[#14a670]" : "bg-destructive")} />
          {ok ? "Live" : "Needs attention"}
        </span>
      </div>
      <div className="flex flex-col gap-4 p-4">
        <dl className="grid grid-cols-2 gap-3">
          <div className="rounded-xl bg-primary-soft p-3">
            <dt className="text-xs text-muted-foreground">Linked listings</dt>
            <dd className="m-0 text-xl font-bold">{ch.listings.toLocaleString("en-US")}</dd>
          </div>
          <div className="rounded-xl bg-primary-soft p-3">
            <dt className="text-xs text-muted-foreground">Orders here</dt>
            <dd className="m-0 text-xl font-bold">{orders.toLocaleString("en-US")}</dd>
          </div>
        </dl>
        {ch.last_error && (
          <p className="m-0 flex gap-2 rounded-xl bg-destructive/10 p-3 text-sm text-destructive">
            <AlertTriangle className="mt-0.5 size-4 flex-none" aria-hidden="true" /> {ch.last_error}
          </p>
        )}
        {v1 && <p className="m-0 text-sm text-muted-foreground">This store uses the older Wix catalog: orders sync now, products and stock come next.</p>}
        <div className="grid grid-cols-3 gap-2">
          <SyncTile label="Orders" icon={ShoppingBag} when={ch.orders_synced_until} busy={busy === "orders"} disabled={!!busy} onClick={() => sync("orders")} />
          <SyncTile label="Products" icon={Package} when={ch.products_synced_at} busy={busy === "products"} disabled={!!busy || !!v1} onClick={() => sync("products")} />
          <SyncTile label="Stock" icon={Zap} when={ch.stock_pushed_at} busy={busy === "stock"} disabled={!!busy || !!v1 || !ch.push_stock} onClick={() => sync("stock")} />
        </div>
        <div className="flex flex-col divide-y rounded-xl border">
          <label className="flex items-start gap-3 p-3 text-sm">
            <span className="min-w-0 flex-1">
              <b className="font-semibold">Bring in orders</b>
              <span className="block text-xs text-muted-foreground">Every 30 minutes. Paid orders come off OrchidBird stock once, and you get a phone alert.</span>
            </span>
            <Switch checked={ch.import_orders} onCheckedChange={(v) => patch({ import_orders: v })} aria-label={`Bring in orders from ${ch.name}`} />
          </label>
          <label className="flex items-start gap-3 p-3 text-sm">
            <span className="min-w-0 flex-1">
              <b className="font-semibold">Send stock to {label}</b>
              <span className="block text-xs text-muted-foreground">Off by default. Only options you have counted or moved in OrchidBird are sent; the rest stay as they are.</span>
            </span>
            <Switch
              checked={ch.push_stock}
              disabled={!!v1}
              aria-label={`Send stock to ${label}`}
              onCheckedChange={(v) => {
                if (v && !window.confirm(`Send OrchidBird stock to ${label}? Options whose stock you manage in OrchidBird will show that exact quantity there; any at 0 show as out of stock.`)) return;
                patch({ push_stock: v });
              }}
            />
          </label>
          <label className="flex items-start gap-3 p-3 text-sm">
            <span className="min-w-0 flex-1">
              <b className="font-semibold">Add new products from {label}</b>
              <span className="block text-xs text-muted-foreground">Off: listings only link to your products (same SKU or same name), nothing new is added. On: listings with no match become new products.</span>
            </span>
            <Switch checked={!!ch.settings?.create_products} onCheckedChange={(v) => patch({ create_products: v })} aria-label={`Add new products from ${label}`} />
          </label>
        </div>
        {!!ch.settings?.unmatched?.length && !ch.settings?.create_products && (
          <details className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-sm">
            <summary className="cursor-pointer font-semibold">{ch.settings.unmatched.length} {label} listings have no match</summary>
            <p className="mt-1 text-xs text-muted-foreground">Give the product in OrchidBird the same SKU or the same name, then sync products again. They were not added to your Products.</p>
            <ul className="mt-2 max-h-48 space-y-1 overflow-y-auto text-xs">
              {ch.settings.unmatched.slice(0, 100).map((u, i) => <li key={i} className="flex gap-2"><span className="min-w-0 flex-1 truncate">{u.name}</span>{u.sku && <span className="font-mono text-muted-foreground">{u.sku}</span>}</li>)}
            </ul>
          </details>
        )}
        <button type="button" onClick={disconnect} className="flex items-center gap-1.5 self-start text-xs text-muted-foreground hover:text-destructive">
          <Unplug className="size-3.5" /> Disconnect
        </button>
      </div>
    </article>
  );
}

function statusOf(o: Order): { label: string; cls: string } {
  if (o.status === "CANCELED") return { label: "Cancelled", cls: "bg-muted text-muted-foreground" };
  if (o.payment_status !== "PAID") return { label: "Not paid", cls: "bg-[#e08a3c]/15 text-[#b45f14]" };
  if (o.fulfillment_status === "FULFILLED") return { label: "Shipped", cls: "bg-[#14a670]/12 text-[#0b8a5a]" };
  return { label: "Paid · to ship", cls: "bg-primary-soft-2 text-primary" };
}

function OrdersTable({ orders, channels }: { orders: Order[]; channels: Channel[] }) {
  const [filter, setFilter] = useState<string>("all");
  const byId = new Map(channels.map((c) => [c.id, c]));
  const shown = orders.filter((o) => filter === "all" || o.channel_id === filter);
  return (
    <section aria-labelledby="ch-orders" className="flex flex-col overflow-hidden rounded-2xl border bg-card shadow-[var(--shadow-card)]">
      <div className="flex flex-wrap items-center gap-2 border-b p-4">
        <h2 id="ch-orders" className="mr-auto text-[15px] font-semibold">Channel orders</h2>
        <div role="group" aria-label="Filter by channel" className="flex flex-wrap gap-1">
          {[{ id: "all", name: "All" }, ...channels].map((c) => (
            <button
              key={c.id}
              type="button"
              aria-pressed={filter === c.id}
              onClick={() => setFilter(c.id)}
              className={cn("min-h-8 rounded-lg px-3 text-xs font-semibold", filter === c.id ? "bg-foreground text-background" : "text-muted-foreground hover:bg-muted")}
            >
              {c.name}
            </button>
          ))}
        </div>
      </div>
      {shown.length === 0 ? (
        <p className="m-0 p-8 text-center text-sm text-muted-foreground">No channel orders yet. They appear here as soon as a connected store gets one.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead>
              <tr className="border-b bg-card-2 text-left text-xs text-muted-foreground">
                <th scope="col" className="px-4 py-2.5 font-semibold">Order</th>
                <th scope="col" className="px-4 py-2.5 font-semibold">Buyer</th>
                <th scope="col" className="px-4 py-2.5 font-semibold">Items</th>
                <th scope="col" className="px-4 py-2.5 font-semibold">Status</th>
                <th scope="col" className="px-4 py-2.5 text-right font-semibold">Total</th>
              </tr>
            </thead>
            <tbody>
              {shown.slice(0, 50).map((o) => {
                const ch = byId.get(o.channel_id);
                const st = statusOf(o);
                return (
                  <tr key={o.id} className="border-b last:border-0 hover:bg-card-2">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2.5">
                        {ch && <Mark kind={ch.kind} size="sm" />}
                        <div>
                          <div className="font-semibold">#{o.number}</div>
                          <div className="text-xs text-muted-foreground">{ch?.name ?? "Store"} · {o.ordered_at ? new Date(o.ordered_at).toLocaleDateString("en-IN", { day: "numeric", month: "short" }) : ""}</div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium">{o.buyer_name || o.buyer_email || "Buyer"}</div>
                      <div className="text-xs text-muted-foreground">
                        {o.country ?? ""}
                        {o.buyer_phone && (
                          <>
                            {o.country ? " · " : ""}
                            <a href={whatsappHref(o.buyer_phone)} target={isSelloraApp() ? undefined : "_blank"} rel="noreferrer" className="font-medium text-primary">WhatsApp</a>
                          </>
                        )}
                      </div>
                    </td>
                    <td className="max-w-[260px] px-4 py-3 text-xs text-muted-foreground">
                      <span className="line-clamp-2">{o.items.map((i) => `${i.qty} × ${i.name}${i.option ? ` (${i.option})` : ""}`).join(" · ")}</span>
                      {o.stock_note && <span className="mt-0.5 block text-[11px]">{o.stock_note}</span>}
                    </td>
                    <td className="px-4 py-3"><span className={cn("whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-semibold", st.cls)}>{st.label}</span></td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums">{money(o.total, o.currency)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export function ChannelsManager() {
  const [data, setData] = useState<{ channels: Channel[]; orders: Order[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [connecting, setConnecting] = useState<Kind | null>(null);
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

  const counts = new Map<string, number>();
  for (const o of data.orders) counts.set(o.channel_id, (counts.get(o.channel_id) ?? 0) + 1);
  const connectedKinds = new Set(data.channels.map((c) => c.kind));
  const listings = data.channels.reduce((n, c) => n + c.listings, 0);
  const issues = data.channels.filter((c) => c.status !== "ok").length;
  const toShip = data.orders.filter((o) => o.payment_status === "PAID" && o.fulfillment_status !== "FULFILLED" && o.status !== "CANCELED").length;
  const stats = [
    { label: "Connected channels", value: data.channels.length, note: `${Object.keys(FORMS).length} available` },
    { label: "Linked listings", value: listings, note: "Products in step" },
    { label: "Orders to ship", value: toShip, note: `${data.orders.length} recent orders` },
    { label: "Needs attention", value: issues, note: issues ? "Check the channel below" : "All channels healthy", warn: issues > 0 },
  ];

  return (
    <div className="flex flex-col gap-6">
      {/* summary */}
      <section aria-label="Channel summary" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map((s) => (
          <div key={s.label} className="flex flex-col gap-1 rounded-2xl border bg-card p-4 shadow-[var(--shadow-card)]">
            <span className="text-xs font-medium text-muted-foreground">{s.label}</span>
            <span className={cn("text-2xl font-bold tabular-nums", s.warn && "text-destructive")}>{s.value.toLocaleString("en-US")}</span>
            <span className="text-xs text-muted-foreground">{s.note}</span>
          </div>
        ))}
      </section>

      {/* connected */}
      {data.channels.length > 0 && (
        <section aria-labelledby="ch-yours" className="flex flex-col gap-3">
          <div className="flex items-end justify-between gap-2">
            <h2 id="ch-yours" className="m-0 text-[15px] font-semibold">Your channels</h2>
            <span className="text-xs text-muted-foreground">Orders every 30 minutes · products and stock on demand</span>
          </div>
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            {data.channels.map((c) => (
              <ChannelCard key={c.id} ch={c} orders={counts.get(c.id) ?? 0} onChange={() => void load()} />
            ))}
          </div>
        </section>
      )}

      {/* gallery */}
      <section aria-labelledby="ch-add" className="flex flex-col gap-3">
        <div>
          <h2 id="ch-add" className="m-0 text-[15px] font-semibold">{data.channels.length ? "Add a channel" : "Connect your first channel"}</h2>
          <p className="m-0 text-xs text-muted-foreground">Sell everywhere from one catalogue. Products, orders and stock stay in step.</p>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5">
          {(Object.keys(FORMS) as Kind[]).map((k) => {
            const on = connectedKinds.has(k);
            return (
              <button
                key={k}
                type="button"
                onClick={() => setConnecting(k)}
                className="group flex flex-col gap-3 rounded-2xl border bg-card p-4 text-left shadow-[var(--shadow-card)] transition-all hover:-translate-y-0.5 hover:border-primary/40"
              >
                <div className="flex items-center gap-3">
                  <Mark kind={k} />
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold">{KIND_LABEL[k]}</div>
                    <div className="text-xs text-muted-foreground">{BRAND[k].type}</div>
                  </div>
                  {on && (
                    <span title="Connected" className="flex size-6 flex-none items-center justify-center rounded-full bg-[#14a670]/12 text-[#0b8a5a]">
                      <CheckCircle2 className="size-3.5" aria-hidden="true" />
                      <span className="sr-only">Connected</span>
                    </span>
                  )}
                </div>
                <p className="m-0 text-[13px] leading-snug text-muted-foreground">{BRAND[k].blurb}</p>
                <span className="mt-auto inline-flex items-center gap-1 text-[13px] font-semibold text-primary">
                  {on ? <><Plus className="size-3.5" aria-hidden="true" /> Add another</> : <>Connect <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden="true" /></>}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      <OrdersTable orders={data.orders} channels={data.channels} />

      <ProductFeedCard />

      {connecting && <ConnectStore kind={connecting} onDone={() => void load()} onClose={() => setConnecting(null)} />}
    </div>
  );
}
