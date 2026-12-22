"use client";

// Online Store → SEO & GEO: how the store shows up in Google, Bing and AI assistants.

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Bot, CheckCircle2, Circle, Copy, ExternalLink, Globe2, Loader2, MapPin, Plus, Search, Sparkles, Trash2, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import Link from "next/link";
import { Switch } from "@/components/ui/switch";
import type { StoreContent } from "@/lib/site/content";
import { BUSINESS_TYPES, seoChecks, seoScore, type SeoGeo } from "@/lib/site/seo";
import { AI_SEARCH_BOTS, AI_TRAINING_BOTS } from "@/lib/site/ai-scrapers";
import { SeoAutofillButton } from "./seo-autofill-button";

interface Audit { products: number; withDesc: number; withImg: number; posts: number; domain: string | null; enabled?: boolean; storeUrl: string | null }
type Tab = "health" | "search" | "ai" | "local";

const input = "h-10 w-full rounded-xl border bg-white px-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#4f46e5]/40";
const card = "rounded-3xl border bg-white p-5 shadow-[0_1px_2px_rgba(20,15,34,.04),0_12px_32px_-16px_rgba(20,15,34,.12)]";

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="flex items-baseline justify-between gap-2 text-sm font-medium">{label}{hint && <span className="text-xs font-normal text-[#6b6280]">{hint}</span>}</span>
      {children}
    </label>
  );
}

function Toggle({ on, set, title, text }: { on: boolean; set: (v: boolean) => void; title: string; text: string }) {
  return (
    <div className="flex items-start gap-4 rounded-2xl border p-4">
      <div className="flex-1"><p className="text-sm font-semibold">{title}</p><p className="mt-0.5 text-xs text-[#6b6280]">{text}</p></div>
      <Switch checked={on} onCheckedChange={set} aria-label={title} />
    </div>
  );
}

function Chips({ value, set, placeholder, max }: { value: string[]; set: (v: string[]) => void; placeholder: string; max: number }) {
  const [t, setT] = useState("");
  const add = () => {
    const parts = t.split(",").map((x) => x.trim()).filter(Boolean);
    if (parts.length) set([...new Set([...value, ...parts])].slice(0, max));
    setT("");
  };
  return (
    <div className="flex flex-wrap items-center gap-1.5 rounded-xl border bg-white p-1.5">
      {value.map((v) => (
        <span key={v} className="flex items-center gap-1 rounded-full bg-[#f1edff] px-2.5 py-1 text-xs text-[#4b32c8]">
          {v}<button type="button" aria-label={`Remove ${v}`} onClick={() => set(value.filter((x) => x !== v))} className="opacity-60 hover:opacity-100">×</button>
        </span>
      ))}
      <input value={t} onChange={(e) => setT(e.target.value)} onBlur={add} onKeyDown={(e) => { if (e.key === "Enter" || e.key === ",") { e.preventDefault(); add(); } }}
        placeholder={value.length >= max ? "" : placeholder} disabled={value.length >= max} className="h-8 min-w-32 flex-1 bg-transparent px-1.5 text-sm outline-none" />
    </div>
  );
}

function CopyLink({ url, label }: { url: string; label: string }) {
  return (
    <div className="flex items-center gap-2 rounded-xl border bg-[#faf9fd] px-3 py-2 text-sm">
      <span className="w-20 shrink-0 text-xs font-medium text-[#6b6280]">{label}</span>
      <span className="min-w-0 flex-1 truncate font-mono text-xs">{url}</span>
      <button type="button" aria-label={`Copy ${label}`} onClick={() => void navigator.clipboard?.writeText(url).then(() => toast.success("Copied"))} className="rounded-lg p-1.5 hover:bg-white"><Copy className="size-3.5" /></button>
      <a href={url} target="_blank" rel="noopener noreferrer" aria-label={`Open ${label}`} className="rounded-lg p-1.5 hover:bg-white"><ExternalLink className="size-3.5" /></a>
    </div>
  );
}

export function StoreSeo() {
  const [content, setContent] = useState<StoreContent | null>(null);
  const [saved, setSaved] = useState("");
  const [audit, setAudit] = useState<Audit | null>(null);
  const [tab, setTab] = useState<Tab>("health");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    void fetch("/api/site/content").then((r) => r.json()).then((d) => {
      if (d.content) { setContent(d.content); setSaved(JSON.stringify(d.content)); } else setErr(d.error || "Could not load the store.");
    }).catch(() => setErr("Could not load the store."));
    void fetch("/api/site/seo").then((r) => (r.ok ? r.json() : null)).then(setAudit).catch(() => {});
  }, []);

  const dirty = !!content && JSON.stringify(content) !== saved;
  const seo = content?.seo;
  const prefs = content?.prefs;
  const setSeo = (patch: Partial<SeoGeo>) => setContent((c) => (c ? { ...c, seo: { ...c.seo, ...patch } } : c));
  const setBiz = (patch: Partial<SeoGeo["business"]>) => setContent((c) => (c ? { ...c, seo: { ...c.seo, business: { ...c.seo.business, ...patch } } } : c));
  const setPrefs = (patch: Partial<StoreContent["prefs"]>) => setContent((c) => (c ? { ...c, prefs: { ...c.prefs, ...patch } } : c));

  const checks = useMemo(() => (content && audit ? seoChecks({
    title: content.prefs.title, description: content.prefs.description, shareImage: content.prefs.share_image, googleVerify: content.prefs.google_verify,
    seo: content.seo, ownDomain: !!audit.domain, products: audit.products, withDesc: audit.withDesc, withImg: audit.withImg, posts: audit.posts,
  }) : []), [content, audit]);
  const score = seoScore(checks);

  async function save() {
    if (!content) return;
    setBusy(true);
    const r = await fetch("/api/site/content", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ content }) });
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { toast.error(d.error || "Could not save"); return; }
    setContent(d.content);
    setSaved(JSON.stringify(d.content));
    toast.success("SEO & GEO saved");
  }

  if (err) return <p className="text-sm text-red-700">{err}</p>;
  if (!content || !seo || !prefs) return <Loader2 className="size-5 animate-spin" />;

  const url = audit?.storeUrl ?? "";
  const host = url.replace(/^https?:\/\//, "").split("/")[0];
  const ring = score >= 80 ? "#16a34a" : score >= 50 ? "#d97706" : "#dc2626";
  const passed = checks.filter((c) => c.ok).length;
  const TABS: { id: Tab; label: string; icon: typeof Search }[] = [
    { id: "health", label: "Health check", icon: CheckCircle2 },
    { id: "search", label: "Search engines", icon: Search },
    { id: "ai", label: "AI search (GEO)", icon: Bot },
    { id: "local", label: "Local & geo", icon: MapPin },
  ];

  return (
    <div className="flex flex-col gap-5 pb-24">
      <div className="relative overflow-hidden rounded-3xl bg-[#140f22] p-6 text-white shadow-[0_30px_80px_-30px_rgba(109,76,255,.55)]">
        <div className="pointer-events-none absolute -right-20 -top-24 size-72 rounded-full bg-[#4f46e5]/40 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-28 left-1/4 size-64 rounded-full bg-[#7c3aed]/20 blur-3xl" />
        <div className="relative flex flex-wrap items-center gap-6">
          <div className="relative grid size-28 shrink-0 place-items-center rounded-full" style={{ background: `conic-gradient(${ring} ${score * 3.6}deg, rgba(255,255,255,.1) 0)` }}>
            <div className="grid size-[92px] place-items-center rounded-full bg-[#140f22] text-center">
              <div><p className="font-display text-4xl leading-none">{audit ? score : "–"}</p><p className="text-[10px] uppercase tracking-wider text-white/60">SEO score</p></div>
            </div>
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs uppercase tracking-[0.2em] text-white/60">SEO &amp; GEO</p>
            <h1 className="mt-1 font-display text-4xl leading-tight">Be found on Google and in AI answers</h1>
            <p className="mt-1 text-sm text-white/70">{audit ? `${passed} of ${checks.length} checks passed.` : "Checking your store…"} Search engines, ChatGPT, Claude, Perplexity and Gemini read the same signals.</p>
          </div>
          <div className="flex flex-col items-stretch gap-2">
            <SeoAutofillButton content={content} onFill={setContent} dark />
            {url && (
              <a href={url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 rounded-2xl border border-white/15 bg-white/[0.06] px-4 py-3 text-sm hover:bg-white/10">
                <Globe2 className="size-4" /> {host} <ExternalLink className="size-3.5 opacity-60" />
              </a>
            )}
          </div>
        </div>
      </div>

      {audit && !audit.domain && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <TriangleAlert className="size-4 shrink-0" />
          <span className="flex-1">Your store runs on the OrchidBird link, which search engines don&apos;t index. Connect your own domain so Google and AI assistants can list it.</span>
          <Link href="/store/domains" className="rounded-xl bg-amber-900 px-3 py-2 text-xs font-semibold text-white">Connect a domain</Link>
        </div>
      )}

      <div className="flex gap-1 overflow-x-auto rounded-2xl border bg-white p-1 shadow-sm">
        {TABS.map((t) => (
          <button key={t.id} type="button" onClick={() => setTab(t.id)} aria-pressed={tab === t.id}
            className={`flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-2 text-sm transition ${tab === t.id ? "bg-[#140f22] font-medium text-white" : "text-[#6b6280] hover:bg-[#f4f2fa]"}`}>
            <t.icon className="size-4" />{t.label}
          </button>
        ))}
      </div>

      {tab === "health" && (
        <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
          <div className={card}>
            <h2 className="mb-3 font-semibold">Checklist</h2>
            {!audit ? <Loader2 className="size-5 animate-spin" /> : (
              <ul className="divide-y">
                {[...checks].sort((a, b) => Number(a.ok) - Number(b.ok)).map((c) => (
                  <li key={c.id} className="flex items-start gap-3 py-3">
                    {c.ok ? <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-emerald-600" /> : c.warn ? <TriangleAlert className="mt-0.5 size-5 shrink-0 text-amber-500" /> : <Circle className="mt-0.5 size-5 shrink-0 text-red-500" />}
                    <div className="min-w-0 flex-1"><p className="text-sm font-medium">{c.label}</p>{!c.ok && <p className="text-xs text-[#6b6280]">{c.tip}</p>}</div>
                    {!c.ok && c.href && <Link href={c.href} className="shrink-0 text-xs font-medium text-[#4f46e5] underline">Fix</Link>}
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="flex flex-col gap-4">
            <div className={card}>
              <h2 className="mb-3 font-semibold">Files for search engines and AI</h2>
              {url ? (
                <div className="flex flex-col gap-2">
                  <CopyLink label="Sitemap" url={`${url}/sitemap.xml`} />
                  <CopyLink label="Robots" url={`${url}/robots.txt`} />
                  {seo.llms && <CopyLink label="llms.txt" url={`${url}/llms.txt`} />}
                </div>
              ) : <p className="text-sm text-[#6b6280]">Turn on your store link first.</p>}
              <p className="mt-3 text-xs text-[#6b6280]">Submit the sitemap in Google Search Console and Bing Webmaster Tools. These update by themselves when you add products, pages or posts.</p>
            </div>
            <div className={card}>
              <h2 className="mb-2 font-semibold">SEO vs GEO</h2>
              <p className="text-xs leading-relaxed text-[#6b6280]"><b className="text-[#140f22]">SEO</b> gets your pages ranked in Google and Bing. <b className="text-[#140f22]">GEO</b> (generative engine optimisation) gets your store named in answers from ChatGPT, Claude, Perplexity and Google&apos;s AI Overviews. Both reward clear facts, structured data and real answers to buyers&apos; questions.</p>
            </div>
          </div>
        </div>
      )}

      {tab === "search" && (
        <div className="grid gap-4 lg:grid-cols-[1fr_380px]">
          <div className="flex flex-col gap-4">
            <div className={`${card} flex flex-col gap-4`}>
              <h2 className="font-semibold">Home page listing</h2>
              <Field label="Title" hint={`${prefs.title.length}/60`}><input className={input} maxLength={70} value={prefs.title} onChange={(e) => setPrefs({ title: e.target.value })} placeholder="Main keyword – Brand name" /></Field>
              <Field label="Meta description" hint={`${prefs.description.length}/160`}><textarea className={`${input} h-24 py-2`} maxLength={320} value={prefs.description} onChange={(e) => setPrefs({ description: e.target.value })} placeholder="What you sell, who for, and why buy from you." /></Field>
              <Field label="Focus keywords" hint="Up to 15, press Enter after each"><Chips value={seo.keywords} set={(v) => setSeo({ keywords: v })} placeholder="e.g. handmade leather bags" max={15} /></Field>
              <Field label="Social share image (https link)"><input className={input} value={prefs.share_image} onChange={(e) => setPrefs({ share_image: e.target.value.trim() })} placeholder="https://… 1200×630 image" /></Field>
            </div>
            <div className={`${card} flex flex-col gap-3`}>
              <h2 className="font-semibold">Indexing</h2>
              <Toggle on={seo.index} set={(v) => setSeo({ index: v })} title="Let search engines find the store" text="On your own domain only. The OrchidBird link always stays out of search." />
              <Toggle on={seo.structured} set={(v) => setSeo({ structured: v })} title="Structured data (schema.org)" text="Adds business, product price and FAQ data so Google can show rich results." />
            </div>
            <div className={`${card} flex flex-col gap-4`}>
              <h2 className="font-semibold">Webmaster verification</h2>
              <p className="-mt-2 text-xs text-[#6b6280]">Paste only the code from the content=&quot;…&quot; part of each HTML tag.</p>
              <Field label="Google Search Console"><input className={`${input} font-mono`} value={prefs.google_verify} onChange={(e) => setPrefs({ google_verify: e.target.value.trim() })} /></Field>
              <Field label="Bing Webmaster Tools" hint="Also feeds ChatGPT search and Copilot"><input className={`${input} font-mono`} value={seo.bing_verify} onChange={(e) => setSeo({ bing_verify: e.target.value.trim() })} /></Field>
              <Field label="Pinterest"><input className={`${input} font-mono`} value={seo.pinterest_verify} onChange={(e) => setSeo({ pinterest_verify: e.target.value.trim() })} /></Field>
            </div>
          </div>
          <div className="flex flex-col gap-4 lg:sticky lg:top-4 lg:self-start">
            <div className={card}>
              <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-[#6b6280]">Google preview</p>
              <div className="rounded-2xl border p-4">
                <p className="truncate text-xs text-[#4d5156]">{host || "yourstore.com"}</p>
                <p className="mt-1 line-clamp-1 text-lg leading-snug text-[#1a0dab]">{prefs.title || "Your store title"}</p>
                <p className="mt-1 line-clamp-2 text-sm text-[#4d5156]">{prefs.description || "Your meta description shows here."}</p>
              </div>
            </div>
            <div className={card}>
              <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-[#6b6280]">Share preview</p>
              <div className="overflow-hidden rounded-2xl border">
                <div className="aspect-[1.91/1] bg-[#f4f2fa] bg-cover bg-center" style={prefs.share_image ? { backgroundImage: `url("${prefs.share_image.replace(/"/g, "")}")` } : undefined} />
                <div className="bg-[#f0f2f5] p-3"><p className="text-[11px] uppercase text-[#65676b]">{host || "yourstore.com"}</p><p className="line-clamp-1 font-semibold">{prefs.title || "Your store title"}</p><p className="line-clamp-1 text-sm text-[#65676b]">{prefs.description}</p></div>
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === "ai" && (
        <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
          <div className="flex flex-col gap-4">
            <div className={`${card} flex flex-col gap-3`}>
              <h2 className="flex items-center gap-2 font-semibold"><Sparkles className="size-4 text-[#4f46e5]" /> AI visibility</h2>
              <Toggle on={seo.ai_crawlers} set={(v) => setSeo({ ai_crawlers: v })} title="Let AI assistants read the store" text="Lets ChatGPT search, Claude and Perplexity look up your pages to answer shoppers. Crawlers that copy sites to train AI (GPTBot, CCBot, Bytespider and others) are always blocked." />
              <Toggle on={seo.llms} set={(v) => setSeo({ llms: v })} title="Publish llms.txt" text="A plain summary of your business, products and FAQs that AI tools can read in one go." />
            </div>
            <div className={`${card} flex flex-col gap-3`}>
              <Field label="AI summary" hint={`${seo.ai_summary.length}/800`}>
                <textarea className={`${input} h-32 py-2`} maxLength={800} value={seo.ai_summary} onChange={(e) => setSeo({ ai_summary: e.target.value })}
                  placeholder="Who you are, what you sell, where you are, who you sell to and what makes you different. Use facts, not slogans." />
              </Field>
              <p className="text-xs text-[#6b6280]">Used in llms.txt and your structured data. AI answers quote clear, specific facts such as founding year, location, product range and shipping countries.</p>
            </div>
            <div className={card}>
              <div className="mb-3 flex items-center justify-between">
                <h2 className="font-semibold">FAQs</h2>
                <button type="button" disabled={seo.faqs.length >= 15} onClick={() => setSeo({ faqs: [...seo.faqs, { q: "", a: "" }] })} className="flex items-center gap-1 rounded-xl bg-[#140f22] px-3 py-1.5 text-xs font-medium text-white disabled:opacity-40"><Plus className="size-3.5" /> Add question</button>
              </div>
              {seo.faqs.length === 0 && <p className="text-sm text-[#6b6280]">Add the questions buyers ask most, such as shipping times, minimum order or payment methods. They show in Google results and AI answers.</p>}
              <div className="flex flex-col gap-3">
                {seo.faqs.map((f, i) => (
                  <div key={i} className="flex flex-col gap-2 rounded-2xl border p-3">
                    <div className="flex gap-2">
                      <input className={input} value={f.q} maxLength={200} placeholder="Question" aria-label={`Question ${i + 1}`} onChange={(e) => setSeo({ faqs: seo.faqs.map((x, j) => (j === i ? { ...x, q: e.target.value } : x)) })} />
                      <button type="button" aria-label="Remove question" onClick={() => setSeo({ faqs: seo.faqs.filter((_, j) => j !== i) })} className="rounded-xl border px-3 text-[#6b6280] hover:text-red-600"><Trash2 className="size-4" /></button>
                    </div>
                    <textarea className={`${input} h-20 py-2`} value={f.a} maxLength={1000} placeholder="Answer" aria-label={`Answer ${i + 1}`} onChange={(e) => setSeo({ faqs: seo.faqs.map((x, j) => (j === i ? { ...x, a: e.target.value } : x)) })} />
                  </div>
                ))}
              </div>
              {seo.faqs.some((f) => !f.q.trim() || !f.a.trim()) && <p className="mt-2 text-xs text-amber-700">Questions without both a question and an answer are not saved.</p>}
            </div>
          </div>
          <div className={`${card} lg:sticky lg:top-4 lg:self-start`}>
            <h2 className="mb-3 font-semibold">AI crawlers</h2>
            <p className="mb-1.5 text-xs font-medium text-[#6b6280]">AI search (answers shoppers)</p>
            <ul className="flex flex-col gap-1.5 text-sm">
              {AI_SEARCH_BOTS.map((b) => (
                <li key={b} className="flex items-center justify-between"><span className="font-mono text-xs">{b}</span>
                  <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${seo.ai_crawlers && seo.index ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"}`}>{seo.ai_crawlers && seo.index ? "Allowed" : "Blocked"}</span>
                </li>
              ))}
            </ul>
            <p className="mb-1.5 mt-4 text-xs font-medium text-[#6b6280]">AI training and scrapers (copy sites)</p>
            <ul className="flex flex-col gap-1.5 text-sm">
              {AI_TRAINING_BOTS.slice(0, 8).map((b) => (
                <li key={b} className="flex items-center justify-between"><span className="font-mono text-xs">{b}</span>
                  <span className="rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-medium text-red-700">Always blocked</span>
                </li>
              ))}
            </ul>
            <p className="mt-1 text-xs text-[#6b6280]">and {AI_TRAINING_BOTS.length - 8} more.</p>
            <p className="mt-3 text-xs text-[#6b6280]">AI search applies on your own domain through robots.txt; blocking it keeps your store out of AI answers. Training crawlers are refused on every store page, even if they ignore robots.txt.</p>
          </div>
        </div>
      )}

      {tab === "local" && (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className={`${card} flex flex-col gap-4`}>
            <h2 className="font-semibold">Business</h2>
            <div className="flex flex-wrap gap-1.5">
              {BUSINESS_TYPES.map((t) => (
                <button key={t} type="button" onClick={() => setBiz({ type: t })} aria-pressed={seo.business.type === t}
                  className={`rounded-full border px-3.5 py-1.5 text-sm ${seo.business.type === t ? "border-[#140f22] bg-[#140f22] text-white" : "hover:bg-[#f4f2fa]"}`}>{t}</button>
              ))}
            </div>
            <Field label="Legal / registered name"><input className={input} value={seo.business.legal_name} onChange={(e) => setBiz({ legal_name: e.target.value })} /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Founded (year)"><input className={input} inputMode="numeric" maxLength={4} value={seo.business.founded} onChange={(e) => setBiz({ founded: e.target.value.replace(/\D/g, "") })} placeholder="2015" /></Field>
              <Field label="Price range"><input className={input} maxLength={10} value={seo.business.price_range} onChange={(e) => setBiz({ price_range: e.target.value })} placeholder="$$" /></Field>
              <Field label="Phone"><input className={input} value={seo.business.phone} onChange={(e) => setBiz({ phone: e.target.value })} placeholder="+91 …" /></Field>
              <Field label="Email"><input className={input} type="email" value={seo.business.email} onChange={(e) => setBiz({ email: e.target.value })} /></Field>
            </div>
            <Field label="Opening hours" hint="schema.org format"><input className={input} value={seo.business.hours} onChange={(e) => setBiz({ hours: e.target.value })} placeholder="Mo-Sa 10:00-18:00" /></Field>
            <Field label="Countries and cities you serve" hint="Press Enter after each"><Chips value={seo.areas} set={(v) => setSeo({ areas: v })} placeholder="e.g. United States, UK, Nigeria" max={30} /></Field>
          </div>
          <div className={`${card} flex flex-col gap-4`}>
            <h2 className="font-semibold">Location</h2>
            <Field label="Street address"><input className={input} value={seo.business.street} onChange={(e) => setBiz({ street: e.target.value })} /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="City"><input className={input} value={seo.business.city} onChange={(e) => setBiz({ city: e.target.value })} /></Field>
              <Field label="State / region"><input className={input} value={seo.business.region} onChange={(e) => setBiz({ region: e.target.value })} /></Field>
              <Field label="Postcode"><input className={input} value={seo.business.postcode} onChange={(e) => setBiz({ postcode: e.target.value })} /></Field>
              <Field label="Country code" hint="2 letters"><input className={`${input} uppercase`} maxLength={2} value={seo.business.country} onChange={(e) => setBiz({ country: e.target.value.toUpperCase().replace(/[^A-Z]/g, "") })} placeholder="IN" /></Field>
              <Field label="Latitude"><input className={input} inputMode="decimal" value={seo.business.lat} onChange={(e) => setBiz({ lat: e.target.value })} placeholder="12.9716" /></Field>
              <Field label="Longitude"><input className={input} inputMode="decimal" value={seo.business.lng} onChange={(e) => setBiz({ lng: e.target.value })} placeholder="80.2209" /></Field>
            </div>
            {[seo.business.street, seo.business.city, seo.business.country].some(Boolean) && (
              <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([seo.business.street, seo.business.city, seo.business.region, seo.business.country].filter(Boolean).join(", "))}`} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1.5 self-start text-sm text-[#4f46e5] underline">
                <MapPin className="size-4" /> Find it on Google Maps (right-click the pin to copy the coordinates)
              </a>
            )}
            <p className="text-xs text-[#6b6280]">Adds geo tags and a business address to your structured data. Keep it the same as your Google Business Profile.</p>
          </div>
        </div>
      )}

      {dirty && (
        <div className="fixed inset-x-0 bottom-4 z-40 mx-auto flex w-[min(640px,calc(100%-2rem))] items-center gap-3 rounded-2xl bg-[#140f22] px-4 py-3 text-white shadow-2xl">
          <span className="flex-1 text-sm">Unsaved SEO &amp; GEO changes</span>
          <button type="button" onClick={() => setContent(JSON.parse(saved))} className="rounded-xl px-3 py-2 text-sm text-white/70 hover:text-white">Discard</button>
          <button type="button" onClick={() => void save()} disabled={busy} className="flex items-center gap-1.5 rounded-xl bg-white px-4 py-2 text-sm font-semibold text-[#140f22] disabled:opacity-60">{busy && <Loader2 className="size-4 animate-spin" />} Save</button>
        </div>
      )}
    </div>
  );
}
