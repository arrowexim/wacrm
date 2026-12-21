"use client";

// Catalogue link, website chat button and the photos the WhatsApp bot
// sends. Nothing here messages anyone: links are copied for you to share.

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Copy, Loader2, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { ThemesPage } from "@/components/site/themes-page";
import { StoreContentPanel, type ContentTab } from "@/components/site/store-content";
import { StoreOrders, StorePayments } from "@/components/site/store-orders";
import { StoreDomains } from "@/components/site/store-domains";

export type ShareTab = "website" | "orders" | "payments" | "domains" | ContentTab | "catalogue" | "chat" | "photos";

interface CatLink {
  token: string;
  enabled: boolean;
  title: string | null;
  note: string | null;
  whatsapp: string | null;
}
interface Photo {
  key: string;
  image: string;
  caption: string;
  url: string;
  custom: boolean;
}

const fieldCls = "h-10 w-full rounded-xl border bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring";
const chip = (on: boolean) =>
  cn("h-8 flex-none rounded-full px-3 text-xs font-semibold", on ? "bg-primary text-primary-foreground" : "bg-card text-muted-foreground border");

async function call(url: string, method = "GET", body?: unknown) {
  const res = await fetch(url, { method, headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
  const b = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(b?.error ?? `Request failed (${res.status})`);
  return b;
}
const fail = (e: unknown) => toast.error(e instanceof Error ? e.message : String(e));
async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success("Copied");
  } catch {
    toast.error("Could not copy. Select the text and copy it.");
  }
}

export function ShareManager({ initialTab = "catalogue" }: { initialTab?: ShareTab }) {
  const [tab, setTab] = useState<ShareTab>(initialTab);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex gap-1.5 overflow-x-auto">
        <button onClick={() => setTab("website")} className={chip(tab === "website")}>Themes</button>
        <button onClick={() => setTab("orders")} className={chip(tab === "orders")}>Orders</button>
        <button onClick={() => setTab("payments")} className={chip(tab === "payments")}>Payments</button>
        <button onClick={() => setTab("domains")} className={chip(tab === "domains")}>Domains</button>
        <button onClick={() => setTab("pages")} className={chip(tab === "pages")}>Pages</button>
        <button onClick={() => setTab("blog")} className={chip(tab === "blog")}>Blog posts</button>
        <button onClick={() => setTab("navigation")} className={chip(tab === "navigation")}>Navigation</button>
        <button onClick={() => setTab("preferences")} className={chip(tab === "preferences")}>Preferences</button>
        <button onClick={() => setTab("embeds")} className={chip(tab === "embeds")}>App embeds</button>
        <button onClick={() => setTab("markets")} className={chip(tab === "markets")}>Languages &amp; currencies</button>
        <button onClick={() => setTab("catalogue")} className={chip(tab === "catalogue")}>Catalogue link</button>
        <button onClick={() => setTab("chat")} className={chip(tab === "chat")}>Website chat</button>
        <button onClick={() => setTab("photos")} className={chip(tab === "photos")}>Product photos</button>
      </div>
      {tab === "website" ? <ThemesPage /> : tab === "orders" ? <StoreOrders /> : tab === "payments" ? <StorePayments /> : tab === "domains" ? <StoreDomains /> : tab === "pages" || tab === "blog" || tab === "navigation" || tab === "preferences" || tab === "embeds" || tab === "markets" ? <StoreContentPanel key={tab} tab={tab} /> : <div className="w-full max-w-3xl">{tab === "catalogue" ? <Catalogue /> : tab === "chat" ? <WebsiteChat /> : <Photos />}</div>}
    </div>
  );
}

export function Catalogue() {
  const [link, setLink] = useState<CatLink | null | undefined>(undefined);
  const [form, setForm] = useState({ title: "", note: "", whatsapp: "" });
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    try {
      const b = await call("/api/catalogue");
      setLink(b.link);
      if (b.link) setForm({ title: b.link.title ?? "", note: b.link.note ?? "", whatsapp: b.link.whatsapp ?? "" });
    } catch (e) {
      fail(e);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  const run = async (f: () => Promise<unknown>, ok?: string) => {
    setBusy(true);
    try {
      await f();
      if (ok) toast.success(ok);
      await load();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };
  if (link === undefined) return <Loader2 className="mx-auto size-5 animate-spin text-muted-foreground" />;
  const url = link && typeof window !== "undefined" ? `${window.location.origin}/c/${link.token}` : "";

  return (
    <div className="flex flex-col gap-3 rounded-2xl border bg-card p-3 text-sm">
      <p className="text-xs text-muted-foreground">
        One page with your bundle prices by length and product photos. Anyone with the link can open it, so it stays off until you turn it on.
      </p>
      {!link ? (
        <button disabled={busy} onClick={() => run(() => call("/api/catalogue", "POST"), "Link made. Turn it on when you're ready.")} className="h-10 rounded-xl bg-primary font-semibold text-primary-foreground disabled:opacity-50">
          Make my catalogue link
        </button>
      ) : (
        <>
          <div className="flex items-center gap-2">
            <span className={cn("rounded-full px-2 py-0.5 text-xs font-semibold", link.enabled ? "bg-primary/15 text-primary" : "bg-muted text-muted-foreground")}>{link.enabled ? "On" : "Off"}</span>
            <button disabled={busy} onClick={() => run(() => call("/api/catalogue", "PATCH", { enabled: !link.enabled }), link.enabled ? "Turned off" : "Turned on")} className="h-8 rounded-full border px-3 text-xs font-semibold">
              {link.enabled ? "Turn off" : "Turn on"}
            </button>
          </div>
          <div className="flex gap-2">
            <input readOnly value={url} aria-label="Catalogue link" className={cn(fieldCls, "text-xs")} />
            <button aria-label="Copy link" onClick={() => copy(url)} className="flex size-10 flex-none items-center justify-center rounded-xl border">
              <Copy className="size-4" />
            </button>
          </div>
          {link.enabled && (
            <a href={url} target="_blank" rel="noopener noreferrer" className="text-xs text-primary underline">Open the catalogue</a>
          )}
          <label className="text-xs">
            Title
            <input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Your business name" className={fieldCls} />
          </label>
          <label className="text-xs">
            Note at the top
            <textarea rows={2} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder="e.g. Minimum order 3 bundles. Ships in 3–5 days." className="w-full rounded-xl border bg-background p-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring" />
          </label>
          <label className="text-xs">
            WhatsApp number for the Order button (with country code)
            <input value={form.whatsapp} onChange={(e) => setForm({ ...form, whatsapp: e.target.value })} placeholder="91…" inputMode="tel" className={fieldCls} />
          </label>
          <button disabled={busy} onClick={() => run(() => call("/api/catalogue", "PATCH", form), "Saved")} className="h-10 rounded-xl bg-primary font-semibold text-primary-foreground disabled:opacity-50">
            Save
          </button>
          <button disabled={busy} onClick={() => run(() => call("/api/catalogue", "POST"), "New link made. The old one no longer works.")} className="flex h-9 items-center justify-center gap-1 rounded-xl border text-xs font-semibold">
            <RotateCcw className="size-3.5" /> Change the link address
          </button>
        </>
      )}
    </div>
  );
}

export function WebsiteChat() {
  const [phone, setPhone] = useState("");
  const [text, setText] = useState("Hi, I have a question about your hair extensions.");
  const [label, setLabel] = useState("Chat with us");
  const digits = phone.replace(/\D/g, "");
  const valid = digits.length >= 6 && digits.length <= 15;
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const esc = (v: string) => v.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
  const snippet = `<script src="${origin}/w.js" data-phone="${digits}" data-text="${esc(text)}" data-label="${esc(label)}" async></script>`;
  return (
    <div className="flex flex-col gap-3 rounded-2xl border bg-card p-3 text-sm">
      <p className="text-xs text-muted-foreground">
        A green WhatsApp button for your website. Visitors who tap it start a WhatsApp chat with you, and the chat lands in your CRM inbox like any other.
      </p>
      <label className="text-xs">
        Your WhatsApp Business number (with country code)
        <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="91…" inputMode="tel" className={fieldCls} />
      </label>
      <label className="text-xs">
        First message the visitor sends
        <input value={text} onChange={(e) => setText(e.target.value)} className={fieldCls} />
      </label>
      <label className="text-xs">
        Button text
        <input value={label} onChange={(e) => setLabel(e.target.value)} className={fieldCls} />
      </label>
      {valid ? (
        <>
          <div className="text-xs font-semibold">Paste this into your website, just before &lt;/body&gt;:</div>
          <pre className="whitespace-pre-wrap break-all rounded-xl bg-muted p-3 text-[11px]">{snippet}</pre>
          <button onClick={() => copy(snippet)} className="flex h-10 items-center justify-center gap-1 rounded-xl bg-primary font-semibold text-primary-foreground">
            <Copy className="size-4" /> Copy code
          </button>
          <p className="text-xs text-muted-foreground">On Wix: Settings, Custom code, Add custom code, paste it, and choose Body end on all pages.</p>
        </>
      ) : (
        <p className="text-xs text-muted-foreground">Enter your number to get the code.</p>
      )}
    </div>
  );
}

export function Photos() {
  const [list, setList] = useState<Photo[] | null>(null);
  const [edit, setEdit] = useState<{ key: string; image_url: string; caption: string; page_url: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    try {
      setList((await call("/api/bot-photos")).photos);
    } catch (e) {
      fail(e);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  const save = async () => {
    if (!edit) return;
    setBusy(true);
    try {
      await call("/api/bot-photos", "PUT", edit);
      toast.success("Saved. The bot sends this photo from now on.");
      setEdit(null);
      await load();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };
  const reset = async (key: string) => {
    setBusy(true);
    try {
      await call(`/api/bot-photos?key=${encodeURIComponent(key)}`, "DELETE");
      toast.success("Back to the original photo");
      await load();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };
  if (!list) return <Loader2 className="mx-auto size-5 animate-spin text-muted-foreground" />;
  if (list.length === 0)
    return (
      <div className="flex flex-col items-start gap-3 rounded-2xl border bg-card p-6 text-sm">
        <p className="m-0 font-semibold">Your bot sends your own product photos</p>
        <p className="m-0 text-muted-foreground">When a buyer asks to see something, the WhatsApp bot uses the photo on that product. Add or change photos in Products.</p>
        <Link href="/store/products" className="inline-flex h-10 items-center rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 font-semibold text-white">Go to Products</Link>
      </div>
    );
  return (
    <div className="flex flex-col gap-2">
      <p className="text-xs text-muted-foreground">
        The photos the WhatsApp bot sends when a buyer asks to see a product. They also show on your catalogue page. To use your own, paste a link to the picture (for example from your Wix media).
      </p>
      <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {list.map((p) => (
          <li key={p.key} className="rounded-2xl border bg-card p-2 text-sm">
            <div className="flex gap-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.image} alt="" className="size-16 flex-none rounded-xl object-cover" loading="lazy" />
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium">{p.caption}</div>
                <div className="text-[11px] text-muted-foreground">{p.custom ? "Your photo" : "Original photo"}</div>
                <div className="mt-1 flex gap-1.5">
                  <button onClick={() => setEdit({ key: p.key, image_url: p.custom ? p.image : "", caption: p.caption, page_url: p.url })} className="h-7 rounded-full border px-2.5 text-[11px] font-semibold">Change</button>
                  {p.custom && (
                    <button disabled={busy} onClick={() => reset(p.key)} className="h-7 rounded-full border px-2.5 text-[11px] font-semibold">Use original</button>
                  )}
                </div>
              </div>
            </div>
            {edit?.key === p.key && (
              <div className="mt-2 flex flex-col gap-1.5">
                <input aria-label="Image link" value={edit.image_url} onChange={(e) => setEdit({ ...edit, image_url: e.target.value })} placeholder="https://… image link" className={fieldCls} />
                <input aria-label="Caption" value={edit.caption} onChange={(e) => setEdit({ ...edit, caption: e.target.value })} placeholder="Caption" className={fieldCls} />
                <input aria-label="Product page link" value={edit.page_url} onChange={(e) => setEdit({ ...edit, page_url: e.target.value })} placeholder="https://… product page" className={fieldCls} />
                <div className="flex gap-1.5">
                  <button onClick={() => setEdit(null)} className="h-9 flex-1 rounded-xl border text-xs font-semibold">Cancel</button>
                  <button disabled={busy || !edit.image_url.trim()} onClick={save} className="h-9 flex-1 rounded-xl bg-primary text-xs font-semibold text-primary-foreground disabled:opacity-50">Save</button>
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
