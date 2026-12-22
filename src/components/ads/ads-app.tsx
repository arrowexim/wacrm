"use client";

import { useAuth } from "@/hooks/use-auth";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CheckCircle2, ImagePlus, Loader2, Pause, Play, Plus, RefreshCw, Rocket, Search, Sparkles, Trash2, Upload, Wand2, X,
} from "lucide-react";
import { toast } from "sonner";
import { uploadAccountMedia } from "@/lib/storage/upload-media";

type Net = "meta" | "google" | "apple";
type Goal = "traffic" | "whatsapp" | "app_installs";
interface Media { url: string; type: "image" | "video" }
interface Campaign {
  id: string; network: Net; name: string; goal: Goal; promote: string | null; daily_budget: number; currency: string | null;
  countries: string[]; age_min: number; headline: string | null; primary_text: string | null; description: string | null;
  keywords: string[]; media: Media[]; link_url: string | null; app_store_url: string | null;
  status: "draft" | "paused" | "active" | "error" | "ended"; external: Record<string, string>;
  stats: { spend?: number; impressions?: number; clicks?: number; ctr?: number; cpc?: number; results?: number; review?: string };
  stats_at: string | null; last_error: string | null; created_at: string;
}
interface Account { network: Net; name: string | null; currency: string | null; status: string; external_id?: string; page_id?: string; instagram_id?: string | null; last_error?: string | null }

const NETS: Record<Net, { label: string; cls: string; dot: string }> = {
  meta: { label: "Meta (Facebook + Instagram)", cls: "bg-[#1877F2]/10 text-[#1877F2]", dot: "bg-[#1877F2]" },
  google: { label: "Google Search", cls: "bg-emerald-500/10 text-emerald-700", dot: "bg-gradient-to-tr from-blue-500 via-red-500 to-yellow-400" },
  apple: { label: "Apple App Store", cls: "bg-neutral-900/10 text-neutral-900 dark:text-white", dot: "bg-neutral-900 dark:bg-white" },
};
const GOALS: Record<Goal, string> = { whatsapp: "WhatsApp chats", traffic: "Website visits", app_installs: "App installs" };
const SETS: Record<string, string[]> = {
  "USA + Canada": ["US", "CA"],
  "UK + Europe": ["GB", "IE", "FR", "DE", "NL", "BE", "IT", "ES", "PT", "SE", "DK", "AT", "CH", "NO", "PL"],
  "Africa": ["NG", "GH", "ZA"],
  "Middle East": ["AE", "SA", "QA", "KW", "BH", "OM"],
  "Worldwide": ["US", "GB", "CA", "AU", "AE", "SG", "IN", "ZA", "NG", "DE", "FR", "NL"],
  "India": ["IN"],
};
const STATUS: Record<Campaign["status"], { label: string; cls: string }> = {
  draft: { label: "Draft", cls: "bg-muted text-muted-foreground" },
  paused: { label: "Ready · paused", cls: "bg-amber-500/10 text-amber-700" },
  active: { label: "Running", cls: "bg-emerald-500/10 text-emerald-700" },
  error: { label: "Problem", cls: "bg-red-500/10 text-red-600" },
  ended: { label: "Ended", cls: "bg-muted text-muted-foreground" },
};

const HAIR = "ARROW EXIM — 100% raw Indian temple hair, bought directly at Tamil Nadu temples and made in our Chennai factory. Exporting since 2011 to 30+ countries. Wholesale for salons, brands and resellers: bundles, closures, frontals, wigs, tape-ins, K-tips. Single donor, no chemicals, cuticles aligned. MOQ 1 piece, volume discounts from 10 pieces, private label packing, ships worldwide by DHL/FedEx.";
const CRM = "An all-in-one CRM for small businesses: WhatsApp inbox with AI auto-replies, leads and follow-ups, quotations and invoices, stock, broadcasts, email campaigns and social media posting — in one app, on web and Android.";

// Plan budgets are written in rupees and shown in the ad account's or workspace's currency.
interface Plan { title: string; sub: string; c: Partial<Campaign> & { network: Net } }
/** Ready-made plans any business can start from. */
const STARTER_PLANS: Plan[] = [
  { title: "WhatsApp chats · your country", sub: "Meta · WhatsApp chats",
    c: { network: "meta", goal: "whatsapp", name: "WhatsApp chats", promote: "", daily_budget: 150, countries: ["IN"], age_min: 21 } },
  { title: "Website visits · worldwide", sub: "Meta · website visits",
    c: { network: "meta", goal: "traffic", name: "Website visits", promote: "", daily_budget: 100, countries: SETS["Worldwide"], age_min: 21 } },
  { title: "Google search · your products", sub: "Google · search",
    c: { network: "google", goal: "traffic", name: "Google search", promote: "", daily_budget: 100, countries: ["IN"] } },
];

/** The OrchidBird owner's own plans (ARROW EXIM): shown only to platform admins. */
const OWNER_PLANS: Plan[] = [
  { title: "Hair wholesale · USA + Canada", sub: "Meta · WhatsApp chats",
    c: { network: "meta", goal: "whatsapp", name: "Hair wholesale · USA + Canada", promote: HAIR, daily_budget: 150, countries: SETS["USA + Canada"], age_min: 21 } },
  { title: "Hair wholesale · UK + Europe", sub: "Meta · WhatsApp chats",
    c: { network: "meta", goal: "whatsapp", name: "Hair wholesale · UK + Europe", promote: HAIR, daily_budget: 100, countries: SETS["UK + Europe"], age_min: 21 } },
  { title: "CRM for small businesses · Worldwide", sub: "Meta · website visits",
    c: { network: "meta", goal: "traffic", name: "CRM · Worldwide", promote: CRM, daily_budget: 75, countries: SETS["Worldwide"], age_min: 23, link_url: "https://orchidbird.com/signup" } },
  { title: "Hair wholesale · Google search", sub: "Google · USA, Canada, UK",
    c: { network: "google", goal: "traffic", name: "Hair wholesale · Google search", promote: HAIR, daily_budget: 100, countries: ["US", "CA", "GB"], link_url: "https://arrowexim.com" } },
  { title: "ARROW EXIM app · App Store", sub: "Apple · app installs",
    c: { network: "apple", goal: "app_installs", name: "ARROW EXIM app · App Store search", promote: `${HAIR} The ARROW EXIM app lets buyers browse stock, see prices and order on WhatsApp.`, daily_budget: 75, countries: ["US", "GB", "CA"] } },
];

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, { ...init, headers: { "content-type": "application/json", ...(init?.headers ?? {}) } });
  const j = (await r.json().catch(() => ({}))) as T & { error?: string };
  if (!r.ok) throw new Error(j.error ?? "Something went wrong");
  return j;
}
const money = (n: number | undefined, cur: string) => {
  try {
    return new Intl.NumberFormat(undefined, { style: "currency", currency: cur, minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(n ?? 0);
  } catch {
    return `${cur} ${(n ?? 0).toLocaleString()}`;
  }
};
/** A rupee budget in another currency, rounded to a clean number. Undefined when the rate is not known. */
const budgetIn = (inr: number, cur: string, inrPer: Record<string, number | null>): number | undefined => {
  if (cur === "INR") return inr;
  const per = inrPer[cur];
  return per ? Math.max(1, Number((inr / per).toPrecision(2))) : undefined;
};

/* ---------------------------------------------------------------- editor */

type Draft = Partial<Campaign> & { network: Net; app_id?: string };
const EMPTY: Draft = { network: "meta", goal: "whatsapp", name: "", promote: "", countries: [], age_min: 21, keywords: [], media: [] };

function Editor({ start, metaCurrency, homeCurrency, onSaved, onCancel }: { start: Draft; metaCurrency: string | null; homeCurrency: string; onSaved: () => void; onCancel: () => void }) {
  const [d, setD] = useState<Draft>(start);
  const [busy, setBusy] = useState<string | null>(null);
  const [picker, setPicker] = useState(false);
  const [products, setProducts] = useState<{ id: string; name: string; image_url: string }[] | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const set = (p: Partial<Draft>) => setD((v) => ({ ...v, ...p }));
  const currency = d.network === "meta" ? metaCurrency ?? homeCurrency : homeCurrency;

  const ai = async () => {
    if (!d.promote?.trim()) { toast.error("Say what the ad promotes first"); return; }
    setBusy("ai");
    try {
      const j = await api<{ headline: string; primary_text: string; description: string; keywords: string[] }>("/api/ads/copy", {
        method: "POST", body: JSON.stringify({ promote: d.promote, goal: d.goal, network: d.network, countries: d.countries }),
      });
      set({ headline: j.headline, primary_text: j.primary_text, description: j.description, keywords: j.keywords });
    } catch (e) { toast.error(e instanceof Error ? e.message : "AI failed"); } finally { setBusy(null); }
  };
  const upload = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy("upload");
    try {
      const f = files[0];
      const { publicUrl } = await uploadAccountMedia("chat-media", f);
      set({ media: [{ url: publicUrl, type: f.type.startsWith("video") ? "video" : "image" }] });
    } catch (e) { toast.error(e instanceof Error ? e.message : "Upload failed"); } finally { setBusy(null); if (fileRef.current) fileRef.current.value = ""; }
  };
  const openPicker = async () => {
    setPicker(true);
    if (!products) { try { setProducts((await api<{ products: { id: string; name: string; image_url: string }[] }>("/api/social/products")).products); } catch { setProducts([]); } }
  };
  const save = async () => {
    if (!(Number(d.daily_budget) > 0)) { toast.error(`Enter a daily budget in ${currency}`); return; }
    setBusy("save");
    try {
      if (d.id) await api(`/api/ads/campaigns/${d.id}`, { method: "PATCH", body: JSON.stringify({ ...d, currency }) });
      else await api("/api/ads/campaigns", { method: "POST", body: JSON.stringify({ ...d, currency }) });
      toast.success("Saved as a draft");
      onSaved();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Could not save"); } finally { setBusy(null); }
  };
  const toggleSet = (codes: string[]) => {
    const all = codes.every((c) => d.countries?.includes(c));
    set({ countries: all ? (d.countries ?? []).filter((c) => !codes.includes(c)) : [...new Set([...(d.countries ?? []), ...codes])] });
  };
  const input = "mt-1 h-10 w-full rounded-xl border bg-background px-3 text-sm";

  return (
    <div className="flex flex-col gap-4 rounded-3xl border bg-card p-5 shadow-sm">
      <div className="flex items-center gap-2">
        <h2 className="text-lg font-semibold">{d.id ? "Edit draft" : "New campaign"}</h2>
        <button type="button" onClick={onCancel} className="ml-auto rounded-lg p-1 text-muted-foreground hover:bg-muted" aria-label="Close"><X className="size-4" /></button>
      </div>

      <div className="flex flex-wrap gap-2">
        {(Object.keys(NETS) as Net[]).map((n) => (
          <button key={n} type="button" disabled={!!d.id} onClick={() => set({ network: n, goal: n === "apple" ? "app_installs" : n === "google" ? "traffic" : d.goal })}
            className={`flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-sm ${d.network === n ? "border-primary bg-primary/5 font-medium" : "opacity-60"}`}>
            <span className={`size-2.5 rounded-full ${NETS[n].dot}`} />{NETS[n].label}
          </button>
        ))}
      </div>

      {d.network === "meta" && (
        <div className="flex flex-wrap gap-2 text-sm">
          <span className="self-center text-muted-foreground">Goal:</span>
          {(Object.keys(GOALS) as Goal[]).map((g) => (
            <button key={g} type="button" onClick={() => set({ goal: g })} className={`rounded-full border px-3 py-1 ${d.goal === g ? "border-primary bg-primary/5 font-medium" : "opacity-60"}`}>{GOALS[g]}</button>
          ))}
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm">Campaign name<input value={d.name ?? ""} onChange={(e) => set({ name: e.target.value })} className={input} /></label>
        <label className="text-sm">Daily budget ({currency})
          <input type="number" min={1} value={d.daily_budget ?? ""} onChange={(e) => set({ daily_budget: Number(e.target.value) })} className={input} />
        </label>
      </div>

      <label className="text-sm">What the ad promotes
        <textarea value={d.promote ?? ""} onChange={(e) => set({ promote: e.target.value })} rows={3} className="mt-1 w-full rounded-xl border bg-background p-2 text-sm" />
      </label>

      {d.network !== "apple" && (
        <div className="text-sm">
          <p>Countries <span className="text-muted-foreground">({(d.countries ?? []).join(", ") || "none"})</span></p>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {Object.entries(SETS).map(([label, codes]) => {
              const on = codes.every((c) => d.countries?.includes(c));
              return <button key={label} type="button" onClick={() => toggleSet(codes)} className={`rounded-full border px-2.5 py-1 text-xs ${on ? "border-primary bg-primary/5 font-medium" : ""}`}>{label}</button>;
            })}
          </div>
        </div>
      )}

      <div className="rounded-2xl border bg-gradient-to-br from-amber-500/5 to-orange-500/5 p-3">
        <div className="flex items-center gap-2">
          <p className="flex items-center gap-1.5 text-sm font-medium"><Sparkles className="size-4 text-amber-600" /> Ad text</p>
          <button type="button" onClick={() => void ai()} disabled={busy === "ai"} className="ml-auto flex items-center gap-1.5 rounded-xl bg-amber-500 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-60">
            {busy === "ai" ? <Loader2 className="size-3.5 animate-spin" /> : <Wand2 className="size-3.5" />} Write with AI
          </button>
        </div>
        <div className="mt-2 grid gap-2">
          <input value={d.headline ?? ""} onChange={(e) => set({ headline: e.target.value })} placeholder="Headline" className="h-10 rounded-xl border bg-background px-3 text-sm" />
          <textarea value={d.primary_text ?? ""} onChange={(e) => set({ primary_text: e.target.value })} rows={4} placeholder="Ad text" className="rounded-xl border bg-background p-2 text-sm" />
          <input value={d.description ?? ""} onChange={(e) => set({ description: e.target.value })} placeholder="Short description" className="h-10 rounded-xl border bg-background px-3 text-sm" />
          {d.network !== "meta" && (
            <textarea value={(d.keywords ?? []).join(", ")} onChange={(e) => set({ keywords: e.target.value.split(",").map((k) => k.trim()).filter(Boolean) })} rows={2}
              placeholder="Search keywords, separated by commas" className="rounded-xl border bg-background p-2 text-sm" />
          )}
        </div>
      </div>

      {d.network === "meta" && (
        <div className="flex flex-wrap items-center gap-3">
          <div className="size-24 overflow-hidden rounded-2xl border bg-muted">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {d.media?.[0] ? <img src={d.media[0].url} alt="" className="size-full object-cover" /> : <div className="flex size-full items-center justify-center text-muted-foreground"><ImagePlus className="size-6" /></div>}
          </div>
          <div className="flex flex-col gap-1.5">
            <button type="button" onClick={() => fileRef.current?.click()} className="flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-sm">
              {busy === "upload" ? <Loader2 className="size-4 animate-spin" /> : <Upload className="size-4" />} Upload image
            </button>
            <button type="button" onClick={() => void openPicker()} className="flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-sm"><Search className="size-4" /> Product photo</button>
            <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => void upload(e.target.files)} />
          </div>
          <p className="text-xs text-muted-foreground">Square 1080×1080 works best on Facebook and Instagram.</p>
        </div>
      )}
      {picker && (
        <div className="grid max-h-64 grid-cols-4 gap-2 overflow-y-auto rounded-2xl border p-2 sm:grid-cols-6">
          {products === null && <Loader2 className="size-5 animate-spin" />}
          {products?.map((p) => (
            <button key={p.id} type="button" title={p.name} onClick={() => { set({ media: [{ url: p.image_url, type: "image" }] }); setPicker(false); }} className="aspect-square overflow-hidden rounded-xl border">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.image_url} alt={p.name} className="size-full object-cover" />
            </button>
          ))}
        </div>
      )}

      {(d.goal === "traffic" || d.network === "google") && (
        <label className="text-sm">Website link<input value={d.link_url ?? ""} onChange={(e) => set({ link_url: e.target.value })} placeholder="https://" className={input} /></label>
      )}
      {(d.goal === "app_installs" || d.network === "apple") && (
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm">{d.network === "apple" ? "App Store link" : "Play Store / App Store link"}
            <input value={d.app_store_url ?? ""} onChange={(e) => set({ app_store_url: e.target.value })} placeholder="https://" className={input} />
          </label>
          {d.network === "meta" && (
            <label className="text-sm">The app’s Meta app ID
              <input value={d.app_id ?? d.external?.app_id ?? ""} onChange={(e) => set({ app_id: e.target.value })} inputMode="numeric" className={input} />
            </label>
          )}
        </div>
      )}
      {d.goal === "whatsapp" && d.network === "meta" && (
        <p className="text-xs text-muted-foreground">Chats open on the WhatsApp number linked to your Facebook Page and land in the CRM inbox.</p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => void save()} disabled={busy === "save"} className="flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-60">
          {busy === "save" ? <Loader2 className="size-4 animate-spin" /> : <CheckCircle2 className="size-4" />} Save draft
        </button>
        <p className="text-xs text-muted-foreground">Drafts cost nothing. You create it on the network, then press Start when you’re ready.</p>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- campaign card */

function CampaignCard({ c, onChanged, onEdit }: { c: Campaign; onChanged: () => void; onEdit: (c: Campaign) => void }) {
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    try { await fn(); toast.success(ok); onChanged(); } catch (e) { toast.error(e instanceof Error ? e.message : "Failed"); } finally { setBusy(false); }
  };
  const create = () => run(() => api(`/api/ads/campaigns/${c.id}/launch`, { method: "POST" }), "Created on Meta — paused, nothing is spending yet");
  const start = () => {
    if (!window.confirm(`Start "${c.name}"?\n\nIt will spend up to ${money(c.daily_budget, c.currency ?? "INR")} a day on ${NETS[c.network].label} until you pause it.`)) return;
    void run(() => api(`/api/ads/campaigns/${c.id}`, { method: "PATCH", body: JSON.stringify({ action: "start" }) }), "Running — Meta reviews new ads first (usually under a day)");
  };
  const pause = () => run(() => api(`/api/ads/campaigns/${c.id}`, { method: "PATCH", body: JSON.stringify({ action: "pause" }) }), "Paused");
  const remove = () => {
    if (!window.confirm(c.status === "draft" ? "Delete this draft?" : "Remove this campaign from the CRM? A running campaign is paused on Meta first; it stays in your Meta Ads Manager.")) return;
    void run(() => api(`/api/ads/campaigns/${c.id}`, { method: "DELETE" }), "Removed");
  };
  const s = c.stats ?? {};
  return (
    <div className="flex flex-col gap-3 rounded-2xl border bg-card p-4 shadow-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className={`size-2.5 rounded-full ${NETS[c.network].dot}`} />
        <p className="font-medium">{c.name}</p>
        <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATUS[c.status].cls}`}>{STATUS[c.status].label}</span>
        {s.review && c.status !== "draft" && <span className="text-xs text-muted-foreground">Meta: {s.review.toLowerCase().replace(/_/g, " ")}</span>}
        <span className="ml-auto text-sm font-semibold">{money(c.daily_budget, c.currency ?? "INR")}<span className="text-xs font-normal text-muted-foreground">/day</span></span>
      </div>
      <p className="text-xs text-muted-foreground">
        {NETS[c.network].label} · {GOALS[c.goal]}{c.countries.length ? ` · ${c.countries.slice(0, 6).join(", ")}${c.countries.length > 6 ? ` +${c.countries.length - 6}` : ""}` : ""}
      </p>
      {c.headline && <p className="line-clamp-2 text-sm"><b>{c.headline}</b> — {c.primary_text}</p>}
      {c.status !== "draft" && (
        <div className="grid grid-cols-4 gap-2 text-center">
          {[["Spent", money(s.spend, c.currency ?? "INR")], ["Seen", (s.impressions ?? 0).toLocaleString()], ["Clicks", (s.clicks ?? 0).toLocaleString()], [c.goal === "whatsapp" ? "Chats" : c.goal === "app_installs" ? "Installs" : "Results", (s.results ?? 0).toLocaleString()]].map(([l, v]) => (
            <div key={l} className="rounded-xl bg-muted/50 px-2 py-1.5"><p className="text-sm font-semibold">{v}</p><p className="text-[11px] text-muted-foreground">{l}</p></div>
          ))}
        </div>
      )}
      {c.last_error && <p className="text-xs text-red-600">{c.last_error}</p>}
      {c.status === "draft" && c.network !== "meta" && (
        <p className="text-xs text-amber-700">{c.network === "google" ? "Google Ads" : "Apple Ads"} isn’t connected to the CRM yet — this plan is ready for when it is.</p>
      )}
      <div className="flex flex-wrap gap-2">
        {c.status === "draft" && c.network === "meta" && (
          <button type="button" disabled={busy} onClick={() => void create()} className="flex items-center gap-1.5 rounded-xl bg-[#1877F2] px-3 py-1.5 text-sm font-medium text-white disabled:opacity-60">
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Rocket className="size-4" />} Create on Meta (paused)
          </button>
        )}
        {c.status === "paused" && (
          <button type="button" disabled={busy} onClick={start} className="flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-60"><Play className="size-4" /> Start</button>
        )}
        {c.status === "active" && (
          <button type="button" disabled={busy} onClick={() => void pause()} className="flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-sm"><Pause className="size-4" /> Pause</button>
        )}
        {c.status === "draft" && <button type="button" onClick={() => onEdit(c)} className="rounded-xl border px-3 py-1.5 text-sm">Edit</button>}
        <button type="button" onClick={remove} aria-label="Remove" className="ml-auto rounded-xl px-2 py-1.5 text-muted-foreground hover:text-red-600"><Trash2 className="size-4" /></button>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- accounts */

function MetaConnect({ account, onChanged }: { account: Account | undefined; onChanged: () => void }) {
  const [token, setToken] = useState("");
  const [opts, setOpts] = useState<{ adAccounts: { id: string; name: string; currency: string }[]; pages: { id: string; name: string; instagram_username: string | null }[] } | null>(null);
  const [act, setAct] = useState("");
  const [page, setPage] = useState("");
  const [busy, setBusy] = useState(false);
  const check = async () => {
    setBusy(true);
    try {
      const j = await api<NonNullable<typeof opts>>("/api/ads/accounts", { method: "POST", body: JSON.stringify({ network: "meta", token }) });
      setOpts(j); setAct(j.adAccounts[0]?.id ?? ""); setPage(j.pages[0]?.id ?? "");
      if (!j.adAccounts.length) toast.error("This token can’t see any ad account — assign one to the system user");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Failed"); } finally { setBusy(false); }
  };
  const save = async () => {
    setBusy(true);
    try {
      await api("/api/ads/accounts", { method: "POST", body: JSON.stringify({ network: "meta", token, act, page_id: page }) });
      setToken(""); setOpts(null); toast.success("Meta ad account connected"); onChanged();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Failed"); } finally { setBusy(false); }
  };
  const disconnect = async () => {
    if (!window.confirm("Disconnect the Meta ad account? Campaigns keep running in Meta until you pause them there.")) return;
    try { await api("/api/ads/accounts?network=meta", { method: "DELETE" }); onChanged(); } catch (e) { toast.error(e instanceof Error ? e.message : "Failed"); }
  };
  return (
    <section className="flex flex-col gap-3 rounded-2xl border bg-card p-4">
      <div className="flex items-center gap-2">
        <span className={`size-3 rounded-full ${NETS.meta.dot}`} />
        <h2 className="font-semibold">Meta ads</h2>
        {account ? <span className="ml-auto rounded-full bg-emerald-500/10 px-2 py-0.5 text-xs font-medium text-emerald-700">Connected · {account.name} ({account.currency})</span>
          : <span className="ml-auto rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">Not connected</span>}
      </div>
      {account ? (
        <button type="button" onClick={() => void disconnect()} className="self-start rounded-xl px-3 py-1.5 text-sm text-red-600 hover:bg-red-500/10">Disconnect</button>
      ) : (
        <>
          <ol className="flex list-decimal flex-col gap-1 pl-4 text-sm text-muted-foreground">
            <li>Open <b>business.facebook.com → Settings → Users → System users</b> and add one (role: Admin).</li>
            <li><b>Assign assets</b>: your ad account (Manage campaigns) and your Facebook Page.</li>
            <li><b>Generate token</b> for the app <b>CRM Bot</b> with <i>ads_management, ads_read, business_management, pages_show_list, pages_read_engagement, pages_manage_ads</i>. Never expires.</li>
            <li>Paste it below yourself and click Check.</li>
          </ol>
          <div className="flex gap-2">
            <input value={token} onChange={(e) => setToken(e.target.value)} type="password" autoComplete="off" placeholder="System user access token" className="h-10 min-w-0 flex-1 rounded-xl border bg-background px-3 text-sm" />
            <button type="button" onClick={() => void check()} disabled={busy || token.length < 30} className="rounded-xl border px-3 text-sm disabled:opacity-50">{busy && !opts ? <Loader2 className="size-4 animate-spin" /> : "Check"}</button>
          </div>
          {opts && (
            <div className="grid gap-2 sm:grid-cols-2">
              <label className="text-sm">Ad account
                <select value={act} onChange={(e) => setAct(e.target.value)} className="mt-1 h-10 w-full rounded-xl border bg-background px-2 text-sm">
                  {opts.adAccounts.map((a) => <option key={a.id} value={a.id}>{a.name} · {a.currency}</option>)}
                </select>
              </label>
              <label className="text-sm">Facebook Page the ads run from
                <select value={page} onChange={(e) => setPage(e.target.value)} className="mt-1 h-10 w-full rounded-xl border bg-background px-2 text-sm">
                  {opts.pages.map((p) => <option key={p.id} value={p.id}>{p.name}{p.instagram_username ? ` · @${p.instagram_username}` : ""}</option>)}
                </select>
              </label>
              <button type="button" onClick={() => void save()} disabled={busy || !act || !page} className="rounded-xl bg-primary px-3 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50 sm:col-span-2">Connect</button>
            </div>
          )}
        </>
      )}
    </section>
  );
}

function SoonCard({ net, steps }: { net: Net; steps: string[] }) {
  return (
    <section className="flex flex-col gap-2 rounded-2xl border bg-card p-4">
      <div className="flex items-center gap-2">
        <span className={`size-3 rounded-full ${NETS[net].dot}`} />
        <h2 className="font-semibold">{net === "google" ? "Google Ads" : "Apple Ads"}</h2>
        <span className="ml-auto rounded-full border border-dashed px-2 py-0.5 text-xs text-muted-foreground">Connection next</span>
      </div>
      <p className="text-sm text-muted-foreground">You can plan campaigns now; they stay as drafts. To run them from the CRM, the account needs:</p>
      <ul className="list-disc pl-4 text-sm text-muted-foreground">{steps.map((s) => <li key={s}>{s}</li>)}</ul>
    </section>
  );
}

/* ---------------------------------------------------------------- app */

export function AdsApp() {
  const [owner, setOwner] = useState(false);
  useEffect(() => {
    void fetch("/api/billing").then((r) => (r.ok ? r.json() : null)).then((d) => setOwner(!!d?.platformAdmin)).catch(() => {});
  }, []);
  const [tab, setTab] = useState<"campaigns" | "plans" | "accounts">("campaigns");
  const [campaigns, setCampaigns] = useState<Campaign[] | null>(null);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const { defaultCurrency } = useAuth();
  const [inrPer, setInrPer] = useState<Record<string, number | null>>({});
  const [editing, setEditing] = useState<Draft | null>(null);
  const [syncing, setSyncing] = useState(false);

  const load = useCallback(async () => {
    try {
      const j = await api<{ campaigns: Campaign[]; accounts: Account[]; inr_per?: Record<string, number | null> }>("/api/ads/campaigns");
      setCampaigns(j.campaigns); setAccounts(j.accounts); setInrPer(j.inr_per ?? {});
    } catch { setCampaigns([]); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const meta = accounts.find((a) => a.network === "meta");
  const totals = useMemo(() => {
    const list = campaigns ?? [];
    const sum = (k: "spend" | "clicks" | "results") => list.reduce((n, c) => n + Number(c.stats?.[k] ?? 0), 0);
    return {
      running: list.filter((c) => c.status === "active").length,
      daily: list.filter((c) => c.status === "active").reduce((n, c) => n + Number(c.daily_budget), 0),
      spend: sum("spend"), clicks: sum("clicks"), results: sum("results"),
    };
  }, [campaigns]);

  const sync = async () => {
    setSyncing(true);
    try { await api("/api/ads/sync", { method: "POST" }); await load(); } catch (e) { toast.error(e instanceof Error ? e.message : "Failed"); } finally { setSyncing(false); }
  };
  // A draft saved in another currency opens with an empty budget: 150 rupees must not turn into 150 dollars.
  /** Meta budgets are in the ad account's currency once it is connected; the rest in the workspace's. */
  const currencyOf = (n: Net) => (n === "meta" ? meta?.currency ?? defaultCurrency : defaultCurrency);
  // Without a connected account, running ads keep the currency they were saved in.
  const totalsCurrency = meta?.currency ?? campaigns?.find((c) => c.status === "active" && c.currency)?.currency ?? defaultCurrency;
  const pickPlan = (p: Plan) => {
    setEditing({ ...EMPTY, ...p.c, daily_budget: budgetIn(p.c.daily_budget ?? 100, currencyOf(p.c.network), inrPer) });
    setTab("campaigns");
  };
  const TABS = [["campaigns", "Campaigns"], ["plans", "Ready plans"], ["accounts", "Ad accounts"]] as const;

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-5 p-4 sm:p-6">
      <div className="relative overflow-hidden rounded-3xl border bg-card/70 p-5 shadow-sm backdrop-blur sm:p-6">
        <div className="pointer-events-none absolute -right-16 -top-20 size-72 rounded-full bg-amber-300/35 blur-3xl dark:bg-amber-500/15" /><div className="pointer-events-none absolute -bottom-28 left-1/3 size-56 rounded-full bg-orange-200/40 blur-3xl dark:bg-orange-500/10" />
        <div className="relative flex flex-wrap items-end gap-4">
          <div>
            <p className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.14em] text-amber-600"><Rocket className="size-4" /> Ads</p>
            <h1 className="mt-2 text-2xl font-extrabold tracking-tight sm:text-3xl">Reach new <span className="bg-gradient-to-r from-orange-500 to-pink-600 bg-clip-text text-transparent">buyers</span></h1>
            <p className="mt-1 text-sm text-muted-foreground">{meta ? `Meta: ${meta.name}` : "Connect your Meta ad account in Ad accounts"}</p>
          </div>
          <div className="ml-auto grid grid-cols-4 gap-2 text-center">
            {[["Running", String(totals.running)], ["Per day", money(totals.daily, totalsCurrency)], ["Spent", money(totals.spend, totalsCurrency)], ["Results", totals.results.toLocaleString()]].map(([l, v]) => (
              <div key={l} className="rounded-2xl border bg-card px-3 py-2 shadow-sm"><p className="text-lg font-bold">{v}</p><p className="text-[11px] text-muted-foreground">{l}</p></div>
            ))}
          </div>
        </div>
      </div>

      <div className="flex gap-1 overflow-x-auto rounded-2xl border bg-card p-1">
        {TABS.map(([id, label]) => (
          <button key={id} type="button" onClick={() => setTab(id)}
            className={`flex-1 whitespace-nowrap rounded-xl px-3 py-2 text-sm transition ${tab === id ? "bg-primary font-medium text-primary-foreground shadow" : "text-muted-foreground hover:bg-muted"}`}>{label}</button>
        ))}
      </div>

      {tab === "campaigns" && (
        <div className="flex flex-col gap-3">
          {editing ? (
            <Editor key={editing.id ?? editing.name ?? "new"} start={editing} metaCurrency={meta?.currency ?? null} homeCurrency={defaultCurrency} onCancel={() => setEditing(null)} onSaved={() => { setEditing(null); void load(); }} />
          ) : (
            <div className="flex gap-2">
              <button type="button" onClick={() => setEditing({ ...EMPTY, daily_budget: budgetIn(100, currencyOf(EMPTY.network), inrPer) })} className="flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-sm font-medium text-primary-foreground"><Plus className="size-4" /> New campaign</button>
              <button type="button" onClick={() => setTab("plans")} className="rounded-xl border px-4 py-2 text-sm">Use a ready plan</button>
              <button type="button" onClick={() => void sync()} disabled={syncing} className="ml-auto flex items-center gap-1.5 rounded-xl border px-3 py-2 text-sm">
                <RefreshCw className={`size-4 ${syncing ? "animate-spin" : ""}`} /> Refresh results
              </button>
            </div>
          )}
          {campaigns === null && <Loader2 className="size-5 animate-spin" />}
          {campaigns?.length === 0 && !editing && (
            <p className="rounded-2xl border bg-card p-6 text-center text-sm text-muted-foreground">No campaigns yet. Start from a ready plan — it fills everything in.</p>
          )}
          <div className="grid gap-3 lg:grid-cols-2">
            {campaigns?.map((c) => <CampaignCard key={c.id} c={c} onChanged={() => void load()} onEdit={(x) => setEditing({ ...x, app_id: x.external?.app_id, daily_budget: (x.currency ?? "INR") === currencyOf(x.network) ? x.daily_budget : undefined })} />)}
          </div>
        </div>
      )}

      {tab === "plans" && (
        <div className="flex flex-col gap-3">
          <p className="text-sm text-muted-foreground">Each plan has a starting budget you can change, and everything starts paused. Pick one to open it ready to edit, then write the text with AI and save.</p>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {(owner ? [...OWNER_PLANS, ...STARTER_PLANS] : STARTER_PLANS).map((p) => (
              <button key={p.title} type="button" onClick={() => pickPlan(p)} className="flex flex-col gap-1 rounded-2xl border bg-card p-4 text-left shadow-sm transition hover:border-primary">
                <span className={`self-start rounded-full px-2 py-0.5 text-[11px] font-medium ${NETS[p.c.network].cls}`}>{NETS[p.c.network].label}</span>
                <p className="font-medium">{p.title}</p>
                <p className="text-xs text-muted-foreground">{p.sub}{budgetIn(p.c.daily_budget ?? 0, currencyOf(p.c.network), inrPer) !== undefined && ` · ${money(budgetIn(p.c.daily_budget ?? 0, currencyOf(p.c.network), inrPer), currencyOf(p.c.network))}/day`}</p>
              </button>
            ))}
          </div>
        </div>
      )}

      {tab === "accounts" && (
        <div className="grid gap-4 lg:grid-cols-2">
          <MetaConnect account={meta} onChanged={() => void load()} />
          <div className="flex flex-col gap-4">
            <SoonCard net="google" steps={["A Google Ads account with billing", "A Google Ads API developer token (Tools → API Center — Google approves it)", "Sign in with Google to give the CRM access"]} />
            <SoonCard net="apple" steps={["An Apple Ads account (ads.apple.com) with billing", "Your app live on the App Store", "An API user and key (Account Settings → API)"]} />
          </div>
        </div>
      )}
    </div>
  );
}
