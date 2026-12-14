"use client";

// Try a free theme before adding it: the theme's demo layout and text,
// shown with this store's own products and photos. Nothing is saved
// unless the owner clicks "Add to library".

import Link from "next/link";
import { Suspense, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, Loader2, Monitor, Smartphone } from "lucide-react";
import { toast } from "sonner";
import { THEME_INFO, THEMES, type ThemeId } from "@/lib/site/config";
import { defaultDoc } from "@/lib/site/doc";
import { fillDemoImages, premiumDemoStore, storePhotos } from "@/lib/site/demo";
import { isPremium } from "@/lib/site/premium";
import type { StoreData } from "@/lib/site/data";
import { TEMPLATE_LABELS, type TemplateId } from "@/lib/site/schema";
import { Storefront } from "@/components/site/storefront";

const PAGES: TemplateId[] = ["home", "product", "collection", "about", "contact", "blog"];

function Demo() {
  const params = useSearchParams();
  const router = useRouter();
  const raw = params.get("t") ?? "";
  const preset: ThemeId = (THEMES as readonly string[]).includes(raw) ? (raw as ThemeId) : "lustre";
  const [store, setStore] = useState<StoreData | null>(null);
  const [page, setPage] = useState<TemplateId>("home");
  const [phone, setPhone] = useState(false);
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    fetch("/api/catalogue/preview", { cache: "no-store" })
      .then((r) => r.json())
      .then((b) => setStore(b.data as StoreData))
      .catch(() => toast.error("Could not load your store for the demo."));
  }, []);

  const premium = isPremium(preset);
  // Premium themes show their own demo brand, products and photos.
  const base = useMemo(() => (store && isPremium(preset) ? premiumDemoStore(preset, store) : store), [store, preset]);
  const doc = useMemo(
    () => {
      if (!base) return null;
      if (!premium) return fillDemoImages(defaultDoc({ title: base.title, theme: preset }), storePhotos(base));
      const d = defaultDoc({ title: base.title, theme: preset });
      // Sample contact details so the footer shows filled in.
      d.store = { ...d.store, address: "12 Sample Street, Your City", hours: "Mon–Sat, 10am–6pm", email: "hello@example.com" };
      return d;
    },
    [base, preset, premium],
  );
  // Shown as buyers see it (no editor hints), with tracking off.
  const shown = useMemo<StoreData | null>(
    () => (base ? { ...base, content: { ...base.content, prefs: { ...base.content.prefs, ga4: '', meta_pixel: '' } } } : null),
    [base],
  );

  const add = async () => {
    setAdding(true);
    try {
      const res = await fetch("/api/site/themes", { method: "POST", cache: "no-store", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "create", preset }) });
      const b = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(b?.error ?? `Request failed (${res.status})`);
      toast.success(`${THEME_INFO[preset].name} added to your library`);
      router.push(`/site-editor?theme=${b.id}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
      setAdding(false);
    }
  };

  const info = THEME_INFO[preset];
  const btn = "flex size-9 items-center justify-center rounded-lg text-[#2a2238] hover:bg-[#f4f0f9]";
  return (
    <div className="flex h-dvh flex-col bg-[#f4f0f9] text-[#140f22]">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-[#ebe5f3] bg-white px-2 py-1.5">
        <div className="flex items-center gap-2">
          <Link href="/store/themes" aria-label="Back to themes" className={btn}><ArrowLeft className="size-4" /></Link>
          <div className="flex flex-col leading-tight">
            <span className="text-[13px] font-semibold">{info.name} <span className="rounded-md bg-[#ebe7fd] px-1.5 py-0.5 text-[11px] font-semibold text-[#5b3df0]">{premium ? "Premium demo" : "Demo"}</span></span>
            <span className="text-[11px] text-[#6b6280]">{info.industry} · {premium ? "sample store, products and prices" : "shown with your products and photos"}</span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1.5 text-[12px] text-[#6b6280]">
            Theme
            <select value={preset} onChange={(e) => router.replace(`/theme-demo?t=${e.target.value}`)} className="h-9 rounded-lg border border-[#ddd5ea] bg-white px-2 text-[13px] text-[#140f22]">
              {THEMES.map((t) => <option key={t} value={t}>{THEME_INFO[t].name}</option>)}
            </select>
          </label>
          <label className="flex items-center gap-1.5 text-[12px] text-[#6b6280]">
            Page
            <select value={page} onChange={(e) => setPage(e.target.value as TemplateId)} className="h-9 rounded-lg border border-[#ddd5ea] bg-white px-2 text-[13px] text-[#140f22]">
              {PAGES.map((p) => <option key={p} value={p}>{TEMPLATE_LABELS[p]}</option>)}
            </select>
          </label>
        </div>
        <div className="flex items-center gap-1">
          <button type="button" aria-label={phone ? "Desktop view" : "Phone view"} onClick={() => setPhone(!phone)} className={btn}>{phone ? <Monitor className="size-4" /> : <Smartphone className="size-4" />}</button>
          <button type="button" onClick={add} disabled={adding || !store} className="ml-1 flex min-h-9 items-center gap-1.5 rounded-lg bg-[#140f22] px-4 text-[13px] font-semibold text-white disabled:opacity-50">
            {adding && <Loader2 className="size-4 animate-spin" />} Add to library
          </button>
        </div>
      </header>
      <main className="isolate min-h-0 flex-1 overflow-y-auto px-3 pb-3">
        {!shown || !doc ? (
          <div className="flex h-full items-center justify-center"><Loader2 className="size-6 animate-spin text-[#6b6280]" /></div>
        ) : (
          <div
            className={phone ? "mx-auto max-w-[390px] overflow-hidden rounded-[28px] border-[8px] border-[#140f22] bg-white" : "mx-auto max-w-full bg-white shadow-[0_1px_4px_rgba(0,0,0,.12)]"}
            // A demo: links and forms do nothing; use the Page menu above.
            onClickCapture={(e) => { if ((e.target as HTMLElement).closest("a")) e.preventDefault(); }}
            onSubmitCapture={(e) => e.preventDefault()}
          >
            <Storefront
              data={shown}
              doc={doc}
              template={page}
              base=""
              product={page === "product" ? shown.products[0] : undefined}
              collection="all"
            />
          </div>
        )}
      </main>
    </div>
  );
}

export default function ThemeDemoPage() {
  return (
    <Suspense>
      <Demo />
    </Suspense>
  );
}
