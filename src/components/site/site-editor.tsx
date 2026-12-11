"use client";

// Website editor: pick a theme, fill in the business's own details, turn
// sections on/off and reorder them, with a live preview. Save writes the
// settings to the catalogue link; the public page shows them at once.

import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Eye, Loader2, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { ACCENTS, DEFAULT_SITE, SECTION_LABELS, THEMES, THEME_INFO, cleanSite, themeTokens, type SiteConfig } from "@/lib/site/config";
import type { StoreData } from "@/lib/site/data";
import { Storefront } from "./storefront";

const fieldCls = "h-10 w-full rounded-xl border bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring";
const areaCls = "w-full rounded-xl border bg-background p-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring";

async function call(url: string, method = "GET", body?: unknown) {
  const res = await fetch(url, { method, headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
  const b = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(b?.error ?? `Request failed (${res.status})`);
  return b;
}

export function SiteEditor() {
  const [site, setSite] = useState<SiteConfig | null>(null);
  const [saved, setSaved] = useState<string>("");
  const [store, setStore] = useState<StoreData | null>(null);
  const [link, setLink] = useState<{ token: string; enabled: boolean } | null>(null);
  const [ready, setReady] = useState(true);
  const [busy, setBusy] = useState(false);
  const [showPreview, setShowPreview] = useState(false);

  const load = useCallback(async () => {
    try {
      const [c, p] = await Promise.all([call("/api/catalogue"), call("/api/catalogue/preview")]);
      const s = cleanSite(c.link?.site ?? DEFAULT_SITE);
      setSite(s);
      setSaved(JSON.stringify(s));
      setLink(c.link ? { token: c.link.token, enabled: c.link.enabled } : null);
      setReady(c.siteReady !== false);
      setStore(p.data);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const previewData = useMemo(() => (store && site ? { ...store, site } : null), [store, site]);
  if (!site || !store) return <Loader2 className="mx-auto size-5 animate-spin text-muted-foreground" />;

  const dirty = JSON.stringify(site) !== saved;
  const set = <K extends keyof SiteConfig>(k: K, v: SiteConfig[K]) => setSite({ ...site, [k]: v });
  const move = (i: number, d: -1 | 1) => {
    const s = [...site.sections];
    const j = i + d;
    if (j < 0 || j >= s.length) return;
    [s[i], s[j]] = [s[j], s[i]];
    set("sections", s);
  };
  const save = async () => {
    setBusy(true);
    try {
      if (!link) await call("/api/catalogue", "POST");
      await call("/api/catalogue", "PATCH", { site });
      toast.success("Website saved");
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  const url = link && typeof window !== "undefined" ? `${window.location.origin}/c/${link.token}` : "";
  const text = (k: "headline" | "tagline" | "email" | "address" | "hours" | "instagram" | "sinceYear" | "countries" | "heroImage", label: string, ph: string) => (
    <label className="text-xs">
      {label}
      <input value={site[k]} onChange={(e) => set(k, e.target.value)} placeholder={ph} className={fieldCls} />
    </label>
  );

  const panel = (
    <div className="flex flex-col gap-4 text-sm">
      {!ready && (
        <p className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs">
          Website settings need a one-time database update (migration 101). Until it runs you can try themes here, but Save won&apos;t work.
        </p>
      )}

      <section className="space-y-2">
        <h3 className="font-semibold">Theme</h3>
        <div className="grid gap-2 sm:grid-cols-3">
          {THEMES.map((id) => {
            const info = THEME_INFO[id];
            const tk = themeTokens(id, site.accent);
            return (
              <button key={id} type="button" onClick={() => set("theme", id)} className={cn("flex flex-col overflow-hidden rounded-xl border text-left", site.theme === id && "ring-2 ring-primary")}>
                <div className="flex h-14 items-end p-2" style={{ background: id === "wholesale" ? tk.surface : tk.gradient }}>
                  <span className="rounded-md px-1.5 text-[10px] font-semibold" style={{ background: tk.bg, color: tk.text, fontFamily: tk.heading }}>Aa</span>
                </div>
                <div className="p-2">
                  <div className="text-xs font-semibold">{info.name}</div>
                  <div className="text-[11px] text-muted-foreground">{info.description}</div>
                </div>
              </button>
            );
          })}
        </div>
        <div className="flex items-center gap-2" role="group" aria-label="Accent colour">
          <span className="text-xs text-muted-foreground">Accent</span>
          {ACCENTS.map((a) => (
            <button key={a} type="button" aria-label={a} onClick={() => set("accent", a)} className={cn("size-8 rounded-full border-2", site.accent === a ? "border-foreground" : "border-transparent")} style={{ background: themeTokens("wholesale", a).accent }} />
          ))}
        </div>
      </section>

      <section className="space-y-2">
        <h3 className="font-semibold">Your details</h3>
        {text("headline", "Headline", "e.g. Raw Indian temple hair, factory direct")}
        {text("tagline", "Tagline", "e.g. Shipped to 30+ countries from Chennai since 2011")}
        {text("heroImage", "Cover photo link (https://…)", "Paste an image link from your website")}
        <div className="grid grid-cols-2 gap-2">
          {text("sinceYear", "In business since", "2011")}
          {text("countries", "Countries served", "30+")}
        </div>
        <label className="text-xs">
          About us
          <textarea rows={3} value={site.about} onChange={(e) => set("about", e.target.value)} className={areaCls} />
        </label>
        <label className="text-xs">
          Shipping & payment
          <textarea rows={3} value={site.shipping} onChange={(e) => set("shipping", e.target.value)} placeholder="e.g. DHL/FedEx 4–7 days. Pay by PayPal, card or bank transfer." className={areaCls} />
        </label>
        {text("email", "Email", "sales@…")}
        {text("address", "Address", "")}
        <div className="grid grid-cols-2 gap-2">
          {text("hours", "Opening hours", "Mon–Sat 9am–7pm IST")}
          {text("instagram", "Instagram", "@yourshop")}
        </div>
        <p className="text-[11px] text-muted-foreground">Title, note and WhatsApp number come from the Catalogue link tab.</p>
      </section>

      <section className="space-y-2">
        <h3 className="font-semibold">Sections</h3>
        <ul className="divide-y rounded-xl border">
          {site.sections.map((s, i) => (
            <li key={s.id} className="flex items-center gap-2 p-2">
              <input type="checkbox" checked={s.on} aria-label={`Show ${SECTION_LABELS[s.id].name}`} onChange={(e) => set("sections", site.sections.map((x) => (x.id === s.id ? { ...x, on: e.target.checked } : x)))} className="size-5" />
              <div className="min-w-0 flex-1">
                <div className="text-sm font-medium">{SECTION_LABELS[s.id].name}</div>
                <div className="truncate text-[11px] text-muted-foreground">{SECTION_LABELS[s.id].hint}</div>
              </div>
              <button type="button" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)} className="flex size-9 items-center justify-center rounded-lg border disabled:opacity-30">
                <ArrowUp className="size-4" />
              </button>
              <button type="button" aria-label="Move down" disabled={i === site.sections.length - 1} onClick={() => move(i, 1)} className="flex size-9 items-center justify-center rounded-lg border disabled:opacity-30">
                <ArrowDown className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section className="space-y-2">
        <h3 className="font-semibold">FAQ</h3>
        {site.faq.map((f, i) => (
          <div key={i} className="space-y-1 rounded-xl border p-2">
            <div className="flex gap-2">
              <input value={f.q} onChange={(e) => set("faq", site.faq.map((x, j) => (j === i ? { ...x, q: e.target.value } : x)))} placeholder="Question" className={fieldCls} />
              <button type="button" aria-label="Remove question" onClick={() => set("faq", site.faq.filter((_, j) => j !== i))} className="flex size-10 flex-none items-center justify-center rounded-xl border">
                <Trash2 className="size-4" />
              </button>
            </div>
            <textarea rows={2} value={f.a} onChange={(e) => set("faq", site.faq.map((x, j) => (j === i ? { ...x, a: e.target.value } : x)))} placeholder="Answer" className={areaCls} />
          </div>
        ))}
        {site.faq.length < 12 && (
          <button type="button" onClick={() => set("faq", [...site.faq, { q: "", a: "" }])} className="flex h-9 items-center justify-center gap-1 rounded-xl border text-xs font-semibold">
            <Plus className="size-3.5" /> Add a question
          </button>
        )}
        <p className="text-[11px] text-muted-foreground">Questions without an answer aren&apos;t saved.</p>
      </section>
    </div>
  );

  return (
    <div className="flex flex-col gap-3">
      <div className="sticky top-0 z-10 flex flex-wrap items-center gap-2 rounded-2xl border bg-card p-2">
        <button disabled={busy || !dirty} onClick={save} className="h-10 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-50">
          {busy ? "Saving…" : dirty ? "Save" : "Saved"}
        </button>
        <button type="button" onClick={() => setShowPreview((v) => !v)} className="flex h-10 items-center gap-1 rounded-xl border px-3 text-sm lg:hidden">
          <Eye className="size-4" /> {showPreview ? "Edit" : "Preview"}
        </button>
        {link?.enabled && url && (
          <a href={url} target="_blank" rel="noopener noreferrer" className="text-xs text-primary underline">Open live site</a>
        )}
        {link && !link.enabled && <span className="text-xs text-muted-foreground">The site is off. Turn it on in the Catalogue link tab.</span>}
      </div>
      <div className="grid gap-4 lg:grid-cols-[minmax(320px,420px)_1fr]">
        <div className={cn(showPreview && "hidden lg:block")}>{panel}</div>
        <div className={cn("overflow-hidden rounded-2xl border", !showPreview && "hidden lg:block")}>
          <div className="max-h-[80vh] overflow-y-auto">{previewData && <Storefront data={previewData} preview />}</div>
        </div>
      </div>
    </div>
  );
}
