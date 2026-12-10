"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Loader2, MessageSquareReply, Sparkles, Star, Trash2 } from "lucide-react";

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, { ...init, headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) } });
  const j = (await r.json().catch(() => ({}))) as T & { error?: string };
  if (!r.ok) throw new Error(j.error ?? "Request failed");
  return j;
}

interface Review { name: string; reviewer: string; photo: string | null; stars: number; comment: string; createTime: string; reply: { comment: string; updateTime: string } | null }
interface Hours { day: string; open: string; close: string }
interface Info { title: string; phone: string | null; website: string | null; description: string | null; category: string | null; address: string | null; hours: Hours[] }
interface Insights { from: string; to: string; totals: Record<string, number>; daily: { day: string; views: number }[] }

const DAYS = ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"];
const LABEL: Record<string, string> = {
  views_search: "Views on Search", views_maps: "Views on Maps", calls: "Calls", website: "Website clicks", directions: "Directions", messages: "Chats",
};

function NotReady({ error }: { error: string }) {
  return (
    <div className="rounded-2xl border border-dashed p-6 text-sm">
      <p className="font-medium">Google Business isn’t ready yet</p>
      <p className="mt-1 text-muted-foreground">{error}</p>
      <p className="mt-2 text-xs text-muted-foreground">
        Reviews, profile editing and performance all use Google’s Business Profile API. Google must approve your API access request first
        (support.google.com/business/contact/api_default). Once approved, everything here fills in automatically.
      </p>
    </div>
  );
}

function Stars({ n }: { n: number }) {
  return <span className="flex">{[1, 2, 3, 4, 5].map((i) => <Star key={i} className={`size-3.5 ${i <= n ? "fill-amber-400 text-amber-400" : "text-muted-foreground/40"}`} />)}</span>;
}

function InsightsCard() {
  const [days, setDays] = useState(30);
  const [d, setD] = useState<{ ready: boolean; error?: string; insights?: Insights } | null>(null);
  useEffect(() => { setD(null); void api<{ ready: boolean; error?: string; insights?: Insights }>(`/api/social/google/manage?part=insights&days=${days}`).then(setD).catch((e) => setD({ ready: false, error: e.message })); }, [days]);
  if (!d) return <Loader2 className="size-5 animate-spin" />;
  if (!d.ready || !d.insights) return d.error ? <NotReady error={d.error} /> : null;
  const max = Math.max(1, ...d.insights.daily.map((x) => x.views));
  return (
    <section className="flex flex-col gap-3 rounded-2xl border bg-card p-4">
      <div className="flex items-center gap-2">
        <h2 className="font-semibold">Performance</h2>
        <span className="text-xs text-muted-foreground">{d.insights.from} → {d.insights.to}</span>
        <div className="ml-auto flex gap-1">{[7, 30, 90].map((n) => (
          <button key={n} type="button" onClick={() => setDays(n)} className={`rounded-full px-2.5 py-0.5 text-xs ${days === n ? "bg-primary text-primary-foreground" : "border"}`}>{n}d</button>
        ))}</div>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {Object.entries(LABEL).map(([k, l]) => (
          <div key={k} className="rounded-xl bg-muted/50 p-3"><p className="text-xs text-muted-foreground">{l}</p><p className="text-xl font-semibold">{(d.insights!.totals[k] ?? 0).toLocaleString()}</p></div>
        ))}
      </div>
      {d.insights.daily.length > 0 && (
        <div className="flex h-24 items-end gap-0.5" aria-label="Daily profile views">
          {d.insights.daily.map((x) => <div key={x.day} title={`${x.day}: ${x.views} views`} className="flex-1 rounded-t bg-primary/70" style={{ height: `${Math.max(2, (x.views / max) * 100)}%` }} />)}
        </div>
      )}
    </section>
  );
}

function ReviewItem({ r, onChanged }: { r: Review; onChanged: (r: Review) => void }) {
  const [text, setText] = useState(r.reply?.comment ?? "");
  const [open, setOpen] = useState(!r.reply);
  const [busy, setBusy] = useState<"" | "ai" | "save" | "del">("");
  const ai = async () => {
    setBusy("ai");
    try { const j = await api<{ text: string }>("/api/social/google/manage", { method: "POST", body: JSON.stringify({ action: "ai_reply", reviewer: r.reviewer, stars: r.stars, comment: r.comment }) }); setText(j.text); }
    catch (e) { toast.error(e instanceof Error ? e.message : "AI failed"); } finally { setBusy(""); }
  };
  const save = async () => {
    setBusy("save");
    try { const j = await api<{ reply: Review["reply"] }>("/api/social/google/manage", { method: "POST", body: JSON.stringify({ action: "reply", review: r.name, comment: text }) }); onChanged({ ...r, reply: j.reply }); setOpen(false); toast.success("Reply posted on Google"); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Could not reply"); } finally { setBusy(""); }
  };
  const del = async () => {
    if (!window.confirm("Delete your reply to this review on Google?")) return;
    setBusy("del");
    try { await api("/api/social/google/manage", { method: "POST", body: JSON.stringify({ action: "delete_reply", review: r.name }) }); onChanged({ ...r, reply: null }); setText(""); setOpen(true); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Could not delete"); } finally { setBusy(""); }
  };
  return (
    <li className="flex flex-col gap-2 rounded-xl border p-3 text-sm">
      <div className="flex items-center gap-2">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {r.photo ? <img src={r.photo} alt="" className="size-7 rounded-full" /> : <span className="flex size-7 items-center justify-center rounded-full bg-muted text-xs">{r.reviewer[0]}</span>}
        <b>{r.reviewer}</b><Stars n={r.stars} />
        <span className="ml-auto text-xs text-muted-foreground">{new Date(r.createTime).toLocaleDateString()}</span>
      </div>
      {r.comment ? <p className="whitespace-pre-wrap">{r.comment}</p> : <p className="text-xs text-muted-foreground">Rating only, no text.</p>}
      {r.reply && !open && (
        <div className="rounded-lg bg-muted/50 p-2.5">
          <p className="text-xs font-medium">Your reply</p>
          <p className="whitespace-pre-wrap">{r.reply.comment}</p>
          <div className="mt-1 flex gap-2 text-xs">
            <button type="button" onClick={() => setOpen(true)} className="underline">Edit</button>
            <button type="button" onClick={() => void del()} disabled={!!busy} className="flex items-center gap-1 text-red-600"><Trash2 className="size-3" />Delete</button>
          </div>
        </div>
      )}
      {open && (
        <div className="flex flex-col gap-2">
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} maxLength={4000} placeholder="Write a reply… (shown publicly on Google)" className="rounded-xl border bg-background p-2" />
          <div className="flex gap-2">
            <button type="button" onClick={() => void ai()} disabled={!!busy} className="flex items-center gap-1 rounded-xl border px-3 py-1.5 text-xs">{busy === "ai" ? <Loader2 className="size-3 animate-spin" /> : <Sparkles className="size-3" />}Write with AI</button>
            <button type="button" onClick={() => void save()} disabled={!!busy || !text.trim()} className="flex items-center gap-1 rounded-xl bg-primary px-3 py-1.5 text-xs text-primary-foreground disabled:opacity-50">{busy === "save" ? <Loader2 className="size-3 animate-spin" /> : <MessageSquareReply className="size-3" />}Post reply</button>
            {r.reply && <button type="button" onClick={() => { setOpen(false); setText(r.reply?.comment ?? ""); }} className="text-xs text-muted-foreground">Cancel</button>}
          </div>
        </div>
      )}
    </li>
  );
}

function ReviewsCard() {
  const [d, setD] = useState<{ ready: boolean; error?: string; average?: number | null; total?: number; next?: string | null; reviews?: Review[] } | null>(null);
  const [filter, setFilter] = useState<"all" | "unanswered" | "low">("all");
  const [more, setMore] = useState(false);
  const load = useCallback(async () => {
    try { setD(await api("/api/social/google/manage?part=reviews")); } catch (e) { setD({ ready: false, error: e instanceof Error ? e.message : "Failed" }); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  if (!d) return <Loader2 className="size-5 animate-spin" />;
  if (!d.ready || !d.reviews) return d.error ? <NotReady error={d.error} /> : null;
  const loadMore = async () => {
    if (!d.next) return;
    setMore(true);
    try { const j = await api<{ reviews: Review[]; next: string | null }>(`/api/social/google/manage?part=reviews&page=${encodeURIComponent(d.next)}`); setD({ ...d, reviews: [...d.reviews!, ...j.reviews], next: j.next }); }
    finally { setMore(false); }
  };
  const list = d.reviews.filter((r) => (filter === "unanswered" ? !r.reply : filter === "low" ? r.stars <= 3 : true));
  const unanswered = d.reviews.filter((r) => !r.reply).length;
  return (
    <section className="flex flex-col gap-3 rounded-2xl border bg-card p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="font-semibold">Reviews</h2>
        {d.average != null && <span className="flex items-center gap-1 text-sm"><b>{d.average.toFixed(1)}</b><Stars n={Math.round(d.average)} /><span className="text-muted-foreground">({d.total})</span></span>}
        <div className="ml-auto flex gap-1">
          {(["all", "unanswered", "low"] as const).map((f) => (
            <button key={f} type="button" onClick={() => setFilter(f)} className={`rounded-full px-2.5 py-0.5 text-xs ${filter === f ? "bg-primary text-primary-foreground" : "border"}`}>
              {f === "all" ? "All" : f === "unanswered" ? `Needs reply (${unanswered})` : "1–3 stars"}
            </button>
          ))}
        </div>
      </div>
      {list.length ? (
        <ul className="flex flex-col gap-2">{list.map((r) => <ReviewItem key={r.name} r={r} onChanged={(nr) => setD((x) => (x ? { ...x, reviews: x.reviews!.map((y) => (y.name === nr.name ? nr : y)) } : x))} />)}</ul>
      ) : <p className="text-sm text-muted-foreground">No reviews here.</p>}
      {d.next && <button type="button" onClick={() => void loadMore()} disabled={more} className="self-center rounded-xl border px-3 py-1.5 text-sm">{more ? <Loader2 className="size-4 animate-spin" /> : "Load more"}</button>}
    </section>
  );
}

function InfoCard() {
  const [d, setD] = useState<{ ready: boolean; error?: string; info?: Info } | null>(null);
  const [f, setF] = useState<{ phone: string; website: string; description: string; hours: Hours[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    try {
      const j = await api<{ ready: boolean; error?: string; info?: Info }>("/api/social/google/manage?part=info");
      setD(j);
      if (j.info) setF({ phone: j.info.phone ?? "", website: j.info.website ?? "", description: j.info.description ?? "", hours: j.info.hours });
    } catch (e) { setD({ ready: false, error: e instanceof Error ? e.message : "Failed" }); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  if (!d) return <Loader2 className="size-5 animate-spin" />;
  if (!d.ready || !d.info || !f) return d.error ? <NotReady error={d.error} /> : null;
  const setDay = (day: string, open: string | null, close?: string) => setF((x) => {
    if (!x) return x;
    const rest = x.hours.filter((h) => h.day !== day);
    return { ...x, hours: open === null ? rest : [...rest, { day, open, close: close ?? "18:00" }] };
  });
  const save = async () => {
    if (!window.confirm("Update your Google Business Profile? Changes show publicly on Google Search and Maps (Google may review them first).")) return;
    setBusy(true);
    try { await api("/api/social/google/manage", { method: "POST", body: JSON.stringify({ action: "info", ...f }) }); toast.success("Sent to Google"); await load(); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Google did not accept that"); } finally { setBusy(false); }
  };
  return (
    <section className="flex flex-col gap-3 rounded-2xl border bg-card p-4 text-sm">
      <div><h2 className="font-semibold">{d.info.title}</h2><p className="text-xs text-muted-foreground">{[d.info.category, d.info.address].filter(Boolean).join(" · ")}</p></div>
      <label>Phone<input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} className="mt-1 h-9 w-full rounded-xl border bg-background px-2" /></label>
      <label>Website<input value={f.website} onChange={(e) => setF({ ...f, website: e.target.value })} placeholder="https://" className="mt-1 h-9 w-full rounded-xl border bg-background px-2" /></label>
      <label>Description <span className="text-xs text-muted-foreground">({f.description.length}/750)</span>
        <textarea value={f.description} maxLength={750} rows={4} onChange={(e) => setF({ ...f, description: e.target.value })} className="mt-1 w-full rounded-xl border bg-background p-2" />
      </label>
      <div className="flex flex-col gap-1">
        <p>Opening hours</p>
        {DAYS.map((day) => {
          const h = f.hours.find((x) => x.day === day);
          return (
            <div key={day} className="flex items-center gap-2">
              <span className="w-24 text-xs capitalize">{day.toLowerCase()}</span>
              <label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={!!h} onChange={(e) => setDay(day, e.target.checked ? "09:00" : null)} />Open</label>
              {h && <>
                <input type="time" value={h.open} onChange={(e) => setDay(day, e.target.value, h.close)} className="h-8 rounded-lg border bg-background px-1 text-xs" />
                <span>–</span>
                <input type="time" value={h.close === "24:00" ? "23:59" : h.close} onChange={(e) => setDay(day, h.open, e.target.value)} className="h-8 rounded-lg border bg-background px-1 text-xs" />
              </>}
            </div>
          );
        })}
      </div>
      <button type="button" onClick={() => void save()} disabled={busy} className="self-start rounded-xl bg-primary px-4 py-2 text-sm text-primary-foreground disabled:opacity-50">{busy ? <Loader2 className="size-4 animate-spin" /> : "Save to Google"}</button>
    </section>
  );
}

export function GoogleTab() {
  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_380px]">
      <div className="flex flex-col gap-5"><InsightsCard /><ReviewsCard /></div>
      <div className="flex flex-col gap-5"><InfoCard /></div>
    </div>
  );
}
