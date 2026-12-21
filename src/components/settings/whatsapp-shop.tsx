"use client";

// Settings → WhatsApp → WhatsApp shop: link a Meta catalog to the
// WhatsApp number, copy OrchidBird products into it, and turn on the
// cart. Then agents send product cards from any chat, and carts buyers
// send land in Orders.

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, ExternalLink, Loader2, RefreshCw, ShoppingBag, Store } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

interface Shop {
  whatsapp?: boolean;
  needs121?: boolean;
  catalogId?: string | null;
  catalog?: { name: string; products: number | null } | { error: string } | null;
  settings?: { cart: boolean; visible: boolean } | null;
  syncedAt?: string | null;
  note?: string | null;
  storeLink?: boolean;
  skipped?: { name: string; why: string }[];
  products?: { id: string }[];
}

const field = "h-10 w-full rounded-xl border bg-background px-3 text-sm";

export function WhatsAppShopCard() {
  const [s, setS] = useState<Shop | null>(null);
  const [id, setId] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    const r = await fetch("/api/whatsapp/shop");
    setS(await r.json().catch(() => ({})));
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load once
    void load();
  }, [load]);

  async function call(method: string, body: unknown, done: string, what: string) {
    setBusy(what);
    const r = await fetch("/api/whatsapp/shop", { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    const d = await r.json().catch(() => ({}));
    setBusy(null);
    if (!r.ok) return toast.error(d.error || "Could not save.");
    toast.success(d.note || done);
    if (Array.isArray(d.notes) && d.notes.length) toast.message(d.notes.join(" "));
    setId("");
    await load();
  }

  const catalogName = s?.catalog && "name" in s.catalog ? s.catalog.name : null;
  const catalogError = s?.catalog && "error" in s.catalog ? s.catalog.error : null;

  return (
    <Card id="shop" className="scroll-mt-24">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-foreground"><ShoppingBag className="size-5 text-primary" />WhatsApp shop</CardTitle>
        <CardDescription>Show your products inside WhatsApp. Buyers browse, add to cart and send the order without leaving the chat, and it lands in your Orders.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4 text-sm">
        {!s ? (
          <Loader2 className="size-5 animate-spin" />
        ) : s.needs121 ? (
          <p className="m-0 rounded-xl border border-amber-300 bg-amber-50 p-3 text-amber-900">Run migration 121 in Supabase to turn on the WhatsApp shop.</p>
        ) : !s.whatsapp ? (
          <p className="m-0 text-muted-foreground">Connect WhatsApp above first.</p>
        ) : !s.catalogId ? (
          <>
            <div className="flex flex-col gap-2 rounded-2xl border bg-muted/30 p-4">
              <p className="m-0 text-muted-foreground">One tap: OrchidBird makes a catalog in your Meta business, links it to your WhatsApp number, turns on the cart and copies your products in.</p>
              <button type="button" disabled={!!busy} onClick={() => call("POST", { action: "create" }, "Your WhatsApp shop is ready.", "create")} className="inline-flex h-11 w-fit items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-5 font-semibold text-white disabled:opacity-50">
                {busy === "create" ? <Loader2 className="size-4 animate-spin" /> : <ShoppingBag className="size-4" />}
                {busy === "create" ? "Setting up your shop…" : "Create my WhatsApp shop"}
              </button>
            </div>
            <details className="rounded-xl border px-3 py-2">
              <summary className="cursor-pointer text-xs font-medium text-muted-foreground">I already have a catalog in Commerce Manager</summary>
              <div className="mt-2 flex flex-col gap-2">
                <p className="m-0 text-xs text-muted-foreground">Open the catalog in <a href="https://business.facebook.com/commerce" target="_blank" rel="noopener noreferrer" className="font-medium text-primary underline">Commerce Manager</a> → <b>Settings</b>, copy the <b>Catalog ID</b> and paste it here.</p>
                <div className="flex flex-wrap gap-2">
                  <input value={id} onChange={(e) => setId(e.target.value.replace(/\D/g, ""))} inputMode="numeric" placeholder="Catalog ID, e.g. 1234567890123456" className={`${field} max-w-sm`} />
                  <button type="button" disabled={!!busy || id.length < 5} onClick={() => call("PUT", { catalog_id: id }, "Catalog linked. Now copy your products in.", "link")} className="h-10 rounded-xl border px-4 font-semibold disabled:opacity-50">
                    {busy === "link" ? "Checking with Meta…" : "Link catalog"}
                  </button>
                </div>
              </div>
            </details>
          </>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-3 rounded-2xl border bg-muted/30 p-3">
              <Store className="size-5 text-primary" />
              <div className="min-w-0 flex-1">
                <div className="font-semibold">{catalogName ?? "Catalog"} <span className="font-normal text-muted-foreground">· {s.catalogId}</span></div>
                <div className="text-xs text-muted-foreground">
                  {catalogError ? <span className="text-destructive">{catalogError}</span> : `${s.products?.length ?? 0} products ready to send${s.syncedAt ? ` · last copied ${new Date(s.syncedAt).toLocaleString()}` : " · not copied yet"}`}
                </div>
              </div>
              <a href={`https://business.facebook.com/commerce/catalogs/${s.catalogId}/products`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs text-primary underline">Open in Meta <ExternalLink className="size-3" /></a>
            </div>

            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={!!busy} onClick={() => call("POST", { action: "sync" }, "Products sent to the catalog.", "sync")} className="inline-flex h-10 items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 font-semibold text-white disabled:opacity-50">
                <RefreshCw className={`size-4 ${busy === "sync" ? "animate-spin" : ""}`} />{busy === "sync" ? "Copying…" : s.syncedAt ? "Copy products again" : "Copy my products to WhatsApp"}
              </button>
              <Link href="/store/products" className="inline-flex h-10 items-center rounded-xl border px-4 font-medium hover:bg-muted">Edit products</Link>
            </div>
            {s.note && <p className="m-0 text-xs text-muted-foreground">{s.note}</p>}
            {!s.storeLink && <p className="m-0 text-xs text-amber-800">Turn on your catalogue link in Stores → Catalogue link, so each product in WhatsApp links to its page.</p>}
            {!!s.skipped?.length && (
              <details className="text-xs text-muted-foreground">
                <summary className="cursor-pointer">{s.skipped.length} product{s.skipped.length === 1 ? "" : "s"} left out (WhatsApp needs a photo and a price)</summary>
                <ul className="m-0 mt-1 list-disc pl-5">{s.skipped.slice(0, 30).map((x, i) => <li key={i}>{x.name}: {x.why}</li>)}</ul>
              </details>
            )}

            <div className="grid gap-2 sm:grid-cols-2">
              {([
                ["visible", "Catalog button in your WhatsApp profile", "Buyers see a shop icon next to your name."],
                ["cart", "Cart", "Buyers add products and send the cart to you as an order."],
              ] as const).map(([k, label, help]) => {
                const on = !!s.settings?.[k];
                return (
                  <button key={k} type="button" disabled={!!busy} onClick={() => call("PUT", { cart: k === "cart" ? !on : !!s.settings?.cart, visible: k === "visible" ? !on : !!s.settings?.visible }, "Saved.", k)}
                    className="flex items-start gap-3 rounded-xl border p-3 text-left hover:bg-muted/50 disabled:opacity-60" aria-pressed={on}>
                    <span className={`mt-0.5 relative h-5 w-9 flex-none rounded-full transition ${on ? "bg-gradient-to-r from-indigo-600 to-violet-600" : "bg-zinc-300"}`}><span className={`absolute top-0.5 size-4 rounded-full bg-white shadow transition-all ${on ? "left-[18px]" : "left-0.5"}`} /></span>
                    <span><span className="block font-medium">{label}</span><span className="block text-xs text-muted-foreground">{help}</span></span>
                  </button>
                );
              })}
            </div>

            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-3 text-xs dark:border-emerald-900 dark:bg-emerald-950/30">
              <div className="mb-1 flex items-center gap-1.5 font-semibold text-emerald-800 dark:text-emerald-300"><CheckCircle2 className="size-4" />How to use it</div>
              <ul className="m-0 list-disc space-y-0.5 pl-5 text-muted-foreground">
                <li>In a chat, press <b>+</b> → <b>Send products</b>: one product, up to 30, or the whole catalog.</li>
                <li>A cart the buyer sends appears in the chat and in Stores → Orders as <b>Awaiting payment</b>, and you get an alert.</li>
                <li>After you change prices or photos, press <b>Copy products again</b>.</li>
              </ul>
            </div>

            <button type="button" disabled={!!busy} onClick={() => confirm("Stop using this catalog in OrchidBird? The catalog stays in Meta; the cart and catalog button are turned off.") && call("DELETE", null, "Catalog unlinked.", "unlink")} className="self-start text-xs text-red-700 underline">Unlink catalog</button>
          </>
        )}
      </CardContent>
    </Card>
  );
}
