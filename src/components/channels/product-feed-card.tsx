"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, Copy, Globe, Loader2, RefreshCw, ShoppingBag } from "lucide-react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";

interface FeedState {
  feed: { enabled: boolean; brand: string | null; google_on: boolean; meta_on: boolean; last_read_at: string | null; last_reader: string | null; url: string } | null;
  brand: string;
  items: number;
  products: number;
  skipped: { no_page: number; no_photo: number; no_price: number; hidden: number };
}

async function call(method: string, body?: unknown) {
  const res = await fetch("/api/product-feed", { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(j.error ?? "Failed");
  return j;
}

const ago = (iso: string | null) => {
  if (!iso) return null;
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  return m < 60 ? `${m} min ago` : m < 48 * 60 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`;
};

/** Google free listings + WhatsApp / Instagram / Facebook shop, from one product feed. */
export function ProductFeedCard() {
  const [s, setS] = useState<FeedState | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const load = useCallback(async () => {
    try {
      setS(await call("GET"));
    } catch (e) {
      toast.error((e as Error).message);
    }
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    setBusy(true);
    try {
      await fn();
      if (ok) toast.success(ok);
      await load();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (!s) return <Loader2 className="mx-auto size-5 animate-spin text-muted-foreground" />;
  const f = s.feed;
  const skippedTotal = s.skipped.no_page + s.skipped.no_photo + s.skipped.no_price;

  const copy = async () => {
    if (!f) return;
    await navigator.clipboard.writeText(f.url);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <section className="flex flex-col gap-3 rounded-2xl border bg-card p-4">
      <div className="flex items-center gap-2">
        <Globe className="size-5 text-primary" aria-hidden="true" />
        <h2 className="font-semibold">Show your products on Google, WhatsApp and Instagram</h2>
      </div>
      <p className="text-sm text-muted-foreground">
        OrchidBird keeps one live product list (a feed) with your photos, prices and stock. Google and Meta read it every day, so buyers find
        your products on Google Search, Shopping and Lens, and in your WhatsApp, Instagram and Facebook shop. Each item links to its page on
        your website.
      </p>

      <div className="grid grid-cols-3 gap-2 text-center">
        <div className="rounded-xl border p-2.5">
          <div className="text-lg font-bold">{s.items}</div>
          <div className="text-[11px] text-muted-foreground">items in the feed</div>
        </div>
        <div className="rounded-xl border p-2.5">
          <div className="text-lg font-bold">{s.products}</div>
          <div className="text-[11px] text-muted-foreground">products</div>
        </div>
        <div className="rounded-xl border p-2.5">
          <div className={cn("text-lg font-bold", skippedTotal && "text-amber-600")}>{skippedTotal}</div>
          <div className="text-[11px] text-muted-foreground">left out</div>
        </div>
      </div>
      {skippedTotal > 0 && (
        <p className="text-xs text-muted-foreground">
          Left out: {[
            s.skipped.no_page && `${s.skipped.no_page} with no website page`,
            s.skipped.no_photo && `${s.skipped.no_photo} with no photo`,
            s.skipped.no_price && `${s.skipped.no_price} with no price`,
          ]
            .filter(Boolean)
            .join(", ")}
          . Google and Meta only accept products that have a page on your website, so options that exist only on a marketplace
          (like Walmart) stay out. Wix products get their page and photo when you press <b>Products</b> on the Wix store above.
        </p>
      )}

      {!f ? (
        <button disabled={busy} onClick={() => run(() => call("POST"), "Feed link made")} className="h-10 rounded-xl bg-primary font-semibold text-primary-foreground disabled:opacity-50">
          {busy ? "Making the link…" : "Make my product feed link"}
        </button>
      ) : (
        <>
          <div className="flex items-center gap-2 text-sm">
            <Switch checked={f.enabled} disabled={busy} onCheckedChange={(v: boolean) => void run(() => call("PATCH", { enabled: v }), v ? "Feed on" : "Feed off: Google and Meta stop updating")} aria-label="Feed on" />
            <span>{f.enabled ? "Feed is on" : "Feed is off"}</span>
            {f.last_read_at && (
              <span className="ml-auto text-xs text-muted-foreground">
                Read by {f.last_reader === "meta" ? "Meta" : "Google"} {ago(f.last_read_at)}
              </span>
            )}
          </div>
          <div className="flex gap-2">
            <input readOnly value={f.url} aria-label="Feed link" className="h-10 min-w-0 flex-1 rounded-xl border bg-background px-3 font-mono text-xs" onFocus={(e) => e.target.select()} />
            <button onClick={() => void copy()} className="flex h-10 flex-none items-center gap-1.5 rounded-xl border px-3 text-sm font-semibold">
              {copied ? <Check className="size-4" /> : <Copy className="size-4" />} {copied ? "Copied" : "Copy"}
            </button>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <span className="flex-none text-muted-foreground">Brand shown</span>
            <input
              defaultValue={f.brand ?? ""}
              placeholder={s.brand}
              onBlur={(e) => {
                if ((e.target.value.trim() || null) !== (f.brand ?? null)) void run(() => call("PATCH", { brand: e.target.value }), "Brand saved");
              }}
              className="h-9 min-w-0 flex-1 rounded-xl border bg-background px-3"
            />
          </label>

          <Setup
            title="Google free listings"
            icon={<Globe className="size-4" />}
            done={f.google_on}
            onDone={(v) => void run(() => call("PATCH", { google_on: v }))}
            steps={[
              <>Open <a className="text-primary underline" href="https://merchants.google.com" target="_blank" rel="noreferrer">merchants.google.com</a> and sign in (create a free Merchant Center account if asked, with your website).</>,
              <>Go to <b>Settings → Data sources → Add product source → Add products from a file</b>.</>,
              <>Choose <b>Enter a link to your file</b>, paste the feed link above, and set it to fetch <b>daily</b>. Pick your sales countries.</>,
              <>Save. Google checks the products in a few days; free listings are on by default.</>,
            ]}
          />
          <Setup
            title="WhatsApp, Instagram and Facebook shop"
            icon={<ShoppingBag className="size-4" />}
            done={f.meta_on}
            onDone={(v) => void run(() => call("PATCH", { meta_on: v }))}
            steps={[
              <>Open <a className="text-primary underline" href="https://business.facebook.com/commerce" target="_blank" rel="noreferrer">Commerce Manager</a> and choose your business. Create a catalog (type <b>E-commerce</b>) if you have none.</>,
              <>In the catalog: <b>Catalog → Data sources → Add items → Data feed</b>. Choose <b>Scheduled feed</b>, paste the feed link above, and set it to update <b>every hour</b>.</>,
              <>Then in <b>WhatsApp Manager → Catalog</b>, connect this catalog to your WhatsApp number. For Instagram and Facebook, set up a Shop with the same catalog.</>,
              <>Buyers can now open your catalog in WhatsApp and send you a cart; it arrives in OrchidBird&apos;s inbox.</>,
            ]}
          />
          <button disabled={busy} onClick={() => run(() => call("POST"), "New feed link made. Paste it into Google and Meta again.")} className="flex h-9 items-center justify-center gap-1.5 self-start rounded-xl border px-3 text-xs font-semibold">
            <RefreshCw className="size-3.5" /> Make a new link (the old one stops working)
          </button>
        </>
      )}
    </section>
  );
}

function Setup({ title, icon, steps, done, onDone }: { title: string; icon: React.ReactNode; steps: React.ReactNode[]; done: boolean; onDone: (v: boolean) => void }) {
  return (
    <details className="rounded-xl border p-3" open={!done}>
      <summary className="flex cursor-pointer items-center gap-2 text-sm font-semibold">
        {icon} {title}
        <span className={cn("ml-auto rounded-full px-2 py-0.5 text-[10px] font-bold", done ? "bg-emerald-500/15 text-emerald-600" : "bg-muted text-muted-foreground")}>{done ? "Set up" : "Not set up"}</span>
      </summary>
      <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-sm text-muted-foreground">
        {steps.map((st, i) => (
          <li key={i}>{st}</li>
        ))}
      </ol>
      <label className="mt-3 flex items-center gap-2 text-sm">
        <Switch checked={done} onCheckedChange={onDone} /> I&apos;ve done this
      </label>
    </details>
  );
}
