"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  CalendarDays, CheckCircle2, ChevronLeft, ChevronRight, Clock, ExternalLink, Image as ImageIcon, Link2, Loader2, Megaphone, PenLine, Send,
  Settings2, Sparkles, Star, Trash2, Upload, Video, X, XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { GoogleTab } from "./google-tab";
import { Switch } from "@/components/ui/switch";
import { uploadAccountMedia } from "@/lib/storage/upload-media";
import { SocialPagesCard } from "@/components/sales/social-pages-card";

type Network = "facebook" | "instagram" | "threads" | "linkedin" | "pinterest" | "google" | "tiktok" | "youtube";
interface GoogleInfo { location: string | null }
interface TiktokInfo { name: string | null; mode: string }
interface YoutubeInfo { channel: string | null }
interface YoutubeChoice { privacy?: "public" | "unlisted" | "private"; made_for_kids?: boolean; title?: string }
interface TiktokChoice {
  mode?: "inbox" | "direct"; privacy?: string; allow_comment?: boolean; allow_duet?: boolean; allow_stitch?: boolean;
  commercial?: boolean; brand_organic?: boolean; brand_content?: boolean;
}
interface TiktokCreator {
  connected: boolean; mode?: "inbox" | "direct"; nickname?: string | null; username?: string | null; avatar?: string | null;
  privacy_options?: string[]; comment_disabled?: boolean; duet_disabled?: boolean; stitch_disabled?: boolean;
  max_video_post_duration_sec?: number | null; error?: string;
}
interface PinterestInfo { username: string | null; board: string | null }
interface LinkedinInfo { name: string | null }
interface ThreadsInfo { username: string | null }
interface Media { url: string; type: "image" | "video" }
interface Result { id?: string; url?: string; error?: string; pending?: string }
interface Post {
  id: string; caption: string; media: Media[]; networks: Network[];
  status: "draft" | "scheduled" | "publishing" | "published" | "partial" | "failed";
  scheduled_at: string | null; published_at: string | null; results: Partial<Record<Network, Result>>;
  source: "manual" | "auto"; created_at: string; options?: { tiktok?: TiktokChoice; youtube?: YoutubeChoice } | null;
}
interface Page { id: string; page_name: string | null; instagram_username: string | null; status: string }

const NET: Record<Network, { label: string; dot: string; chip: string }> = {
  facebook: { label: "Facebook", dot: "bg-[#1877F2]", chip: "bg-[#1877F2]/10 text-[#1877F2]" },
  instagram: { label: "Instagram", dot: "bg-gradient-to-tr from-amber-400 via-pink-500 to-purple-600", chip: "bg-pink-500/10 text-pink-600" },
  google: { label: "Google Business", dot: "bg-gradient-to-tr from-[#4285F4] via-[#34A853] to-[#FBBC05]", chip: "bg-[#4285F4]/10 text-[#1A73E8]" },
  youtube: { label: "YouTube", dot: "bg-red-600", chip: "bg-red-500/10 text-red-600" },
  tiktok: { label: "TikTok", dot: "bg-gradient-to-tr from-cyan-400 to-rose-500", chip: "bg-cyan-500/10 text-cyan-600" },
  pinterest: { label: "Pinterest", dot: "bg-[#E60023]", chip: "bg-[#E60023]/10 text-[#E60023]" },
  linkedin: { label: "LinkedIn", dot: "bg-[#0A66C2]", chip: "bg-[#0A66C2]/10 text-[#0A66C2]" },
  threads: { label: "Threads", dot: "bg-neutral-900 dark:bg-white", chip: "bg-neutral-900/10 text-neutral-900 dark:bg-white/10 dark:text-white" },
};
const SOON: string[] = [];
const STATUS: Record<Post["status"], { label: string; cls: string }> = {
  draft: { label: "Draft", cls: "bg-muted text-muted-foreground" },
  scheduled: { label: "Scheduled", cls: "bg-sky-500/10 text-sky-600" },
  publishing: { label: "Publishing", cls: "bg-amber-500/10 text-amber-600" },
  published: { label: "Published", cls: "bg-emerald-500/10 text-emerald-600" },
  partial: { label: "Partly posted", cls: "bg-orange-500/10 text-orange-600" },
  failed: { label: "Failed", cls: "bg-red-500/10 text-red-600" },
};

const when = (p: Post) => new Date(p.published_at ?? p.scheduled_at ?? p.created_at);
const fmt = (d: Date) => d.toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const localInput = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, { ...init, headers: { "content-type": "application/json", ...(init?.headers ?? {}) } });
  const j = (await r.json().catch(() => ({}))) as T & { error?: string };
  if (!r.ok) throw new Error(j.error ?? "Something went wrong");
  return j;
}

/* ---------------------------------------------------------------- composer */

function Composer({ pages, threads, linkedin, pinterest, google, tiktok, youtube, onDone, editing, clear }: { pages: Page[]; threads: ThreadsInfo | null; linkedin: LinkedinInfo | null; pinterest: PinterestInfo | null; google: GoogleInfo | null; tiktok: TiktokInfo | null; youtube: YoutubeInfo | null; onDone: () => void; editing: Post | null; clear: () => void }) {
  const [caption, setCaption] = useState("");
  const [media, setMedia] = useState<Media[]>([]);
  const [networks, setNetworks] = useState<Network[]>(["facebook", "instagram"]);
  const [mode, setMode] = useState<"now" | "schedule" | "draft">("now");
  const [at, setAt] = useState(() => localInput(new Date(Date.now() + 3600_000)));
  const [topic, setTopic] = useState("");
  const [productId, setProductId] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [picker, setPicker] = useState(false);
  const [tk, setTk] = useState<TiktokChoice>({});
  const [yt, setYt] = useState<YoutubeChoice>({});
  const [tkCreator, setTkCreator] = useState<TiktokCreator | null>(null);
  const [videoSec, setVideoSec] = useState<number | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!editing) return;
    setCaption(editing.caption);
    setMedia(editing.media);
    setNetworks(editing.networks);
    setTk(editing.options?.tiktok ?? {});
    setYt(editing.options?.youtube ?? {});
    setMode(editing.scheduled_at && new Date(editing.scheduled_at) > new Date() ? "schedule" : "draft");
    if (editing.scheduled_at) setAt(localInput(new Date(editing.scheduled_at)));
  }, [editing]);

  const reset = () => {
    setCaption(""); setMedia([]); setTopic(""); setProductId(null); setMode("now"); setTk({}); setYt({}); clear();
  };

  const problems = useMemo(() => {
    const out: string[] = [];
    if (!networks.length) out.push("Pick a network");
    if (networks.includes("instagram") && !media.length) out.push("Instagram needs a photo or video");
    if (networks.includes("instagram") && caption.length > 2200) out.push("Instagram caption is over 2,200 characters");
    if (networks.includes("instagram") && (caption.match(/#/g) ?? []).length > 30) out.push("Instagram allows 30 hashtags at most");
    if (networks.includes("threads") && media.length > 20) out.push("Threads allows 20 photos or videos at most");
    if (networks.includes("threads") && !threads) out.push("Connect Threads in Settings first");
    if (networks.includes("linkedin") && !linkedin) out.push("Connect LinkedIn in Settings first");
    if (networks.includes("google") && !google) out.push("Connect Google Business in Settings first");
    if (networks.includes("google") && google && !google.location) out.push("Pick your Google Business location in Settings");
    if (networks.includes("pinterest") && !pinterest) out.push("Connect Pinterest in Settings first");
    if (networks.includes("pinterest") && pinterest && !pinterest.board) out.push("Pick a Pinterest board in Settings");
    if (networks.includes("pinterest") && !media.some((m) => m.type === "image")) out.push("Pinterest needs a photo");
    if (networks.includes("linkedin") && media.some((m) => m.type === "video")) out.push("LinkedIn takes photos only for now");
    if (networks.includes("tiktok") && !tiktok) out.push("Connect TikTok in Settings first");
    if (networks.includes("tiktok") && !media.length) out.push("TikTok needs a video or photos");
    if (networks.includes("tiktok") && tiktok) {
      const direct = (tk.mode ?? tkCreator?.mode ?? "inbox") === "direct";
      if (direct && !tk.privacy) out.push("Choose who can see the TikTok post");
      if (direct && tk.commercial && !tk.brand_organic && !tk.brand_content) out.push("You need to indicate if your content promotes yourself, a third party, or both.");
      if (direct && tk.brand_content && tk.privacy === "SELF_ONLY") out.push("Branded content visibility cannot be set to private.");
      const max = tkCreator?.max_video_post_duration_sec;
      if (max && videoSec && videoSec > max) out.push(`This TikTok account can post videos up to ${max} seconds`);
      if (tkCreator?.error) out.push(`TikTok: ${tkCreator.error}`);
    }
    if (networks.includes("youtube") && !youtube) out.push("Connect YouTube in Settings first");
    if (networks.includes("youtube") && !media.some((m) => m.type === "video")) out.push("YouTube needs a video");
    if (networks.includes("youtube") && yt.made_for_kids === undefined) out.push("YouTube: choose whether the video is made for kids");
    return out;
  }, [networks, media, caption, threads, linkedin, pinterest, google, tiktok, tk, tkCreator, videoSec, youtube, yt]);

  const ai = async (action: "write" | "improve" | "shorter" | "hashtags" = "write", pid: string | null = productId, t: string = topic) => {
    if (action === "write" && !t.trim() && !pid && !caption.trim()) { toast.error("Type what the post is about, write a few words, or pick a product photo"); return; }
    if (action !== "write" && !caption.trim()) { toast.error("Write or generate a caption first"); return; }
    setBusy(`ai-${action}`);
    try {
      const j = await api<{ caption: string }>("/api/social/caption", {
        method: "POST",
        body: JSON.stringify({ topic: t, product_id: pid, draft: caption, action }),
      });
      setCaption(j.caption);
    } catch (e) { toast.error(e instanceof Error ? e.message : "AI failed"); } finally { setBusy(null); }
  };

  const upload = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy("upload");
    try {
      for (const f of Array.from(files).slice(0, 10 - media.length)) {
        const type = f.type.startsWith("video") ? "video" : "image";
        if (f.size > 16 * 1024 * 1024) { toast.error(`${f.name} is over 16 MB`); continue; }
        const { publicUrl } = await uploadAccountMedia("chat-media", f);
        setMedia((m) => [...m, { url: publicUrl, type }]);
      }
    } catch (e) { toast.error(e instanceof Error ? e.message : "Upload failed"); } finally { setBusy(null); if (fileRef.current) fileRef.current.value = ""; }
  };

  const addUrl = () => {
    const url = window.prompt("Paste a link to a photo or video (https://…)");
    if (!url || !/^https:\/\//.test(url)) return;
    setMedia((m) => [...m, { url, type: /\.(mp4|mov|m4v)(\?|$)/i.test(url) ? "video" : "image" }]);
  };

  const tkMode = tk.mode ?? tkCreator?.mode ?? "inbox";
  const save = async () => {
    setBusy("save");
    try {
      if (editing) {
        await api(`/api/social/posts/${editing.id}`, {
          method: "PATCH",
          body: JSON.stringify({ caption, media, networks, options: { tiktok: { mode: tkMode, ...tk }, youtube: yt }, scheduled_at: new Date(at).toISOString(), status: mode === "draft" ? "draft" : "scheduled" }),
        });
        if (mode === "now") await api(`/api/social/posts/${editing.id}/publish`, { method: "POST" });
        toast.success(mode === "now" ? "Posted" : "Saved");
      } else {
        const j = await api<{ post: Post }>("/api/social/posts", {
          method: "POST",
          body: JSON.stringify({ caption, media, networks, options: { tiktok: { mode: tkMode, ...tk }, youtube: yt }, when: mode, scheduled_at: new Date(at).toISOString(), product_id: productId }),
        });
        const s = j.post.status;
        if (s === "published") toast.success("Posted 🎉");
        else if (s === "publishing") toast.success(networks.includes("tiktok") ? "Sent — TikTok can take a few minutes to process it; the status shows in Posts" : "Meta is processing the video — it will go live in a few minutes");
        else if (s === "scheduled") toast.success(`Scheduled for ${fmt(new Date(at))}`);
        else if (s === "draft") toast.success("Draft saved");
        else toast.error("Some networks failed — see Posts");
      }
      reset();
      onDone();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Could not save"); } finally { setBusy(null); }
  };

  const connected = pages.length > 0;
  const ig = pages[0]?.instagram_username;

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_360px]">
      <div className="flex flex-col gap-4 rounded-3xl border bg-card p-5 shadow-sm">
        {editing && (
          <div className="flex items-center gap-2 rounded-xl bg-primary/10 px-3 py-2 text-sm text-primary">
            <PenLine className="size-4" /> Editing a {STATUS[editing.status].label.toLowerCase()} post
            <button type="button" onClick={reset} className="ml-auto text-xs underline">New post instead</button>
          </div>
        )}

        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Post to</p>
          <div className="flex flex-wrap gap-2">
            {(Object.keys(NET) as Network[]).map((n) => {
              const on = networks.includes(n);
              return (
                <button key={n} type="button" onClick={() => setNetworks((v) => (on ? v.filter((x) => x !== n) : [...v, n]))}
                  className={`flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-sm transition ${on ? "border-primary bg-primary/5 font-medium" : "opacity-60 hover:opacity-100"}`}>
                  <span className={`size-2.5 rounded-full ${NET[n].dot}`} />{NET[n].label}
                  {n === "instagram" && ig && <span className="text-xs text-muted-foreground">@{ig}</span>}
                  {n === "google" && (google?.location ? <span className="text-xs text-muted-foreground">{google.location}</span> : !google && <span className="text-xs text-amber-600">connect</span>)}
                  {n === "pinterest" && (pinterest?.board ? <span className="text-xs text-muted-foreground">{pinterest.board}</span> : !pinterest && <span className="text-xs text-amber-600">connect</span>)}
                  {n === "linkedin" && (linkedin?.name ? <span className="text-xs text-muted-foreground">{linkedin.name}</span> : !linkedin && <span className="text-xs text-amber-600">connect</span>)}
                  {n === "threads" && (threads?.username ? <span className="text-xs text-muted-foreground">@{threads.username}</span> : !threads && <span className="text-xs text-amber-600">connect</span>)}
                </button>
              );
            })}
            {SOON.map((s) => (
              <span key={s} title="Coming next — needs that network's app approval" className="flex items-center gap-1.5 rounded-full border border-dashed px-3 py-1.5 text-xs text-muted-foreground">
                {s} · soon
              </span>
            ))}
          </div>
          {!connected && <p className="mt-2 text-xs text-amber-600">Connect your Facebook Page in the Settings tab to publish.</p>}
          {networks.includes("threads") && caption.length > 500 && (
            <p className="mt-2 text-xs text-muted-foreground">Threads takes 500 characters: it gets a shorter version without the hashtag block.</p>
          )}
        </div>

        <div className="rounded-2xl border bg-gradient-to-br from-primary/5 to-fuchsia-500/5 p-3">
          <p className="mb-2 flex items-center gap-1.5 text-sm font-medium"><Sparkles className="size-4 text-primary" /> Write with AI</p>
          <div className="flex gap-2">
            <input value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="What's the post about? e.g. New curly bundles in stock, 20% off this week"
              className="h-10 min-w-0 flex-1 rounded-xl border bg-background px-3 text-sm" />
            <button type="button" onClick={() => void ai()} disabled={!!busy}
              className="flex h-10 items-center gap-1.5 rounded-xl bg-primary px-4 text-sm font-medium text-primary-foreground disabled:opacity-60">
              {busy === "ai-write" ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />} Write
            </button>
          </div>
          <p className="mt-1.5 text-xs text-muted-foreground">Adds a hook, details, your call to action and hashtags. Pick a product photo below and AI uses its details too.</p>
        </div>

        <div>
          <textarea value={caption} onChange={(e) => setCaption(e.target.value)} rows={8} placeholder="Caption… (or type a few words and press Write — AI turns them into a full caption)"
            className="w-full resize-y rounded-2xl border bg-background p-3 text-sm leading-relaxed" />
          <div className="mt-1 flex justify-between text-xs text-muted-foreground">
            <span className="flex flex-wrap items-center gap-1.5">
              {([["improve", "Improve"], ["shorter", "Shorter"], ["hashtags", "Better hashtags"]] as const).map(([a, label]) => (
                <button key={a} type="button" onClick={() => void ai(a)} disabled={!!busy || !caption.trim()}
                  className="flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium text-primary hover:bg-primary/5 disabled:opacity-40">
                  {busy === `ai-${a}` ? <Loader2 className="size-3 animate-spin" /> : <Sparkles className="size-3" />}{label}
                </button>
              ))}
              <span>{(caption.match(/#/g) ?? []).length} hashtags</span>
            </span>
            <span className={caption.length > 2200 ? "text-red-600" : ""}>{caption.length.toLocaleString()} / 2,200</span>
          </div>
        </div>

        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Photos & video ({media.length}/10)</p>
          <div className="flex flex-wrap gap-2">
            {media.map((m, i) => (
              <div key={m.url + i} className="group relative size-24 overflow-hidden rounded-xl border bg-muted">
                {m.type === "video" ? (
                  <div className="flex size-full items-center justify-center"><Video className="size-6 text-muted-foreground" /></div>
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={m.url} alt="" className="size-full object-cover" />
                )}
                <button type="button" aria-label="Remove" onClick={() => setMedia((v) => v.filter((_, j) => j !== i))}
                  className="absolute right-1 top-1 rounded-full bg-black/60 p-1 text-white opacity-0 transition group-hover:opacity-100">
                  <X className="size-3" />
                </button>
              </div>
            ))}
            {media.length < 10 && (
              <>
                <button type="button" onClick={() => fileRef.current?.click()} disabled={busy === "upload"}
                  className="flex size-24 flex-col items-center justify-center gap-1 rounded-xl border border-dashed text-xs text-muted-foreground hover:bg-muted">
                  {busy === "upload" ? <Loader2 className="size-5 animate-spin" /> : <Upload className="size-5" />} Upload
                </button>
                <button type="button" onClick={() => setPicker(true)}
                  className="flex size-24 flex-col items-center justify-center gap-1 rounded-xl border border-dashed text-xs text-muted-foreground hover:bg-muted">
                  <ImageIcon className="size-5" /> Product photo
                </button>
                <button type="button" onClick={addUrl}
                  className="flex size-24 flex-col items-center justify-center gap-1 rounded-xl border border-dashed text-xs text-muted-foreground hover:bg-muted">
                  <Link2 className="size-5" /> From link
                </button>
              </>
            )}
            <input ref={fileRef} type="file" accept="image/jpeg,image/png,video/mp4,video/quicktime" multiple hidden onChange={(e) => void upload(e.target.files)} />
          </div>
          <p className="mt-1.5 text-xs text-muted-foreground">JPG/PNG photos or MP4 video up to 16 MB. 2–10 photos make a carousel.</p>
        </div>

        {networks.includes("youtube") && youtube && <YoutubePanel choice={yt} setChoice={setYt} channel={youtube.channel} caption={caption} />}

        {networks.includes("tiktok") && tiktok && (
          <TiktokPanel choice={tk} setChoice={setTk} creator={tkCreator} setCreator={setTkCreator} media={media} onVideoSec={setVideoSec} />
        )}

        <div className="flex flex-wrap items-center gap-2 border-t pt-4">
          {(["now", "schedule", "draft"] as const).map((m) => (
            <button key={m} type="button" onClick={() => setMode(m)}
              className={`rounded-full px-3.5 py-1.5 text-sm ${mode === m ? "bg-foreground text-background" : "bg-muted"}`}>
              {m === "now" ? "Post now" : m === "schedule" ? "Schedule" : "Save draft"}
            </button>
          ))}
          {mode === "schedule" && (
            <input type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} className="h-9 rounded-xl border bg-background px-2 text-sm" />
          )}
          <button type="button" onClick={() => void save()} title={mode !== "draft" && problems.length ? problems[0] : undefined} disabled={!!busy || (mode !== "draft" && (problems.length > 0 || (!connected && networks.some((n) => n !== "threads"))))}
            className="ml-auto flex h-10 items-center gap-2 rounded-xl bg-gradient-to-r from-primary to-fuchsia-600 px-5 text-sm font-semibold text-white shadow disabled:opacity-50">
            {busy === "save" ? <Loader2 className="size-4 animate-spin" /> : mode === "schedule" ? <Clock className="size-4" /> : mode === "draft" ? <PenLine className="size-4" /> : <Send className="size-4" />}
            {mode === "now" ? "Publish" : mode === "schedule" ? "Schedule" : "Save draft"}
          </button>
        </div>
        {mode !== "draft" && problems.length > 0 && <p className="-mt-2 text-xs text-amber-600">{problems.join(" · ")}</p>}
      </div>

      <Preview caption={caption} media={media} name={pages[0]?.instagram_username ?? pages[0]?.page_name ?? "your_business"} />

      {picker && (
        <ProductPicker
          onClose={() => setPicker(false)}
          onPick={(p) => {
            setMedia((m) => [...m, { url: p.image_url, type: "image" }]);
            setProductId(p.id);
            if (!topic) setTopic(p.name);
            setPicker(false);
            if (!caption.trim()) void ai("write", p.id, topic || p.name);
          }}
        />
      )}
    </div>
  );
}

function Preview({ caption, media, name }: { caption: string; media: Media[]; name: string }) {
  const first = media[0];
  return (
    <div className="lg:sticky lg:top-4 lg:self-start">
      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Preview</p>
      <div className="overflow-hidden rounded-3xl border bg-card shadow-sm">
        <div className="flex items-center gap-2 px-3 py-2.5">
          <span className="size-8 rounded-full bg-gradient-to-tr from-amber-400 via-pink-500 to-purple-600 p-[2px]"><span className="block size-full rounded-full bg-card" /></span>
          <span className="text-sm font-semibold">{name}</span>
        </div>
        <div className="relative aspect-square bg-muted">
          {first ? (
            first.type === "video" ? (
              <video src={first.url} className="size-full object-cover" muted playsInline />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={first.url} alt="" className="size-full object-cover" />
            )
          ) : (
            <div className="flex size-full flex-col items-center justify-center gap-2 text-muted-foreground"><ImageIcon className="size-8" /><span className="text-xs">Your photo appears here</span></div>
          )}
          {media.length > 1 && <span className="absolute right-2 top-2 rounded-full bg-black/60 px-2 py-0.5 text-xs text-white">1/{media.length}</span>}
        </div>
        <div className="max-h-60 overflow-y-auto px-3 py-3 text-sm">
          <span className="font-semibold">{name} </span>
          <span className="whitespace-pre-wrap">{caption || <span className="text-muted-foreground">Your caption…</span>}</span>
        </div>
      </div>
    </div>
  );
}

function ProductPicker({ onClose, onPick }: { onClose: () => void; onPick: (p: { id: string; name: string; image_url: string }) => void }) {
  const [q, setQ] = useState("");
  const [items, setItems] = useState<{ id: string; name: string; image_url: string }[] | null>(null);
  useEffect(() => {
    const t = setTimeout(() => {
      void api<{ products: { id: string; name: string; image_url: string }[] }>(`/api/social/products?q=${encodeURIComponent(q)}`)
        .then((j) => setItems(j.products))
        .catch(() => setItems([]));
    }, 250);
    return () => clearTimeout(t);
  }, [q]);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-6" onClick={onClose}>
      <div className="flex max-h-[85vh] w-full max-w-2xl flex-col rounded-t-3xl bg-card p-4 sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-center gap-2">
          <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search products…" className="h-10 flex-1 rounded-xl border bg-background px-3 text-sm" />
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-2 hover:bg-muted"><X className="size-4" /></button>
        </div>
        <div className="grid grid-cols-3 gap-2 overflow-y-auto sm:grid-cols-4">
          {items === null && <Loader2 className="size-5 animate-spin text-muted-foreground" />}
          {items?.length === 0 && <p className="col-span-full text-sm text-muted-foreground">No products with photos found.</p>}
          {items?.map((p) => (
            <button key={p.id} type="button" onClick={() => onPick(p)} className="overflow-hidden rounded-xl border text-left hover:ring-2 hover:ring-primary">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.image_url} alt="" className="aspect-square w-full object-cover" />
              <p className="line-clamp-2 p-1.5 text-xs">{p.name}</p>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- calendar */

function Calendar({ posts, onOpen }: { posts: Post[]; onOpen: (p: Post) => void }) {
  const [month, setMonth] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const days = useMemo(() => {
    const start = new Date(month);
    start.setDate(1 - ((start.getDay() + 6) % 7));
    return Array.from({ length: 42 }, (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i));
  }, [month]);
  const byDay = useMemo(() => {
    const m = new Map<string, Post[]>();
    for (const p of posts) {
      const k = when(p).toDateString();
      m.set(k, [...(m.get(k) ?? []), p]);
    }
    return m;
  }, [posts]);
  const today = new Date().toDateString();
  return (
    <div className="rounded-3xl border bg-card p-4 shadow-sm">
      <div className="mb-3 flex items-center gap-2">
        <h3 className="text-lg font-semibold">{month.toLocaleString(undefined, { month: "long", year: "numeric" })}</h3>
        <div className="ml-auto flex gap-1">
          <button type="button" aria-label="Previous month" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))} className="rounded-lg border p-1.5 hover:bg-muted"><ChevronLeft className="size-4" /></button>
          <button type="button" onClick={() => { const d = new Date(); setMonth(new Date(d.getFullYear(), d.getMonth(), 1)); }} className="rounded-lg border px-2.5 text-sm hover:bg-muted">Today</button>
          <button type="button" aria-label="Next month" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))} className="rounded-lg border p-1.5 hover:bg-muted"><ChevronRight className="size-4" /></button>
        </div>
      </div>
      <div className="grid grid-cols-7 gap-px overflow-hidden rounded-2xl border bg-border text-xs">
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <div key={d} className="bg-muted/60 px-2 py-1.5 font-medium text-muted-foreground">{d}</div>)}
        {days.map((d) => {
          const list = byDay.get(d.toDateString()) ?? [];
          const other = d.getMonth() !== month.getMonth();
          return (
            <div key={d.toISOString()} className={`min-h-24 bg-card p-1.5 ${other ? "opacity-40" : ""}`}>
              <span className={`inline-flex size-6 items-center justify-center rounded-full ${d.toDateString() === today ? "bg-primary font-semibold text-primary-foreground" : ""}`}>{d.getDate()}</span>
              <div className="mt-1 flex flex-col gap-1">
                {list.slice(0, 3).map((p) => (
                  <button key={p.id} type="button" onClick={() => onOpen(p)} className={`flex items-center gap-1 truncate rounded-md px-1.5 py-0.5 text-left ${STATUS[p.status].cls}`}>
                    {p.media[0]?.type === "image" && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={p.media[0].url} alt="" className="size-4 shrink-0 rounded object-cover" />
                    )}
                    <span className="truncate">{when(p).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })} {p.caption.slice(0, 30)}</span>
                  </button>
                ))}
                {list.length > 3 && <span className="px-1 text-muted-foreground">+{list.length - 3} more</span>}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- posts */

function PostCard({ p, onChanged, onEdit }: { p: Post; onChanged: () => void; onEdit: (p: Post) => void }) {
  const [busy, setBusy] = useState(false);
  const publish = async () => {
    setBusy(true);
    try { await api(`/api/social/posts/${p.id}/publish`, { method: "POST" }); toast.success("Posted"); } catch (e) { toast.error(e instanceof Error ? e.message : "Failed"); } finally { setBusy(false); onChanged(); }
  };
  const remove = async () => {
    if (!window.confirm("Remove this post from the CRM? Nothing is deleted on Facebook or Instagram.")) return;
    try { await api(`/api/social/posts/${p.id}`, { method: "DELETE" }); onChanged(); } catch (e) { toast.error(e instanceof Error ? e.message : "Failed"); }
  };
  const editable = ["draft", "scheduled", "failed"].includes(p.status);
  return (
    <div className="flex gap-3 rounded-2xl border bg-card p-3 shadow-sm">
      <div className="size-20 shrink-0 overflow-hidden rounded-xl bg-muted">
        {p.media[0]?.type === "image" ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={p.media[0].url} alt="" className="size-full object-cover" />
        ) : (
          <div className="flex size-full items-center justify-center">{p.media[0] ? <Video className="size-5" /> : <Megaphone className="size-5 text-muted-foreground" />}</div>
        )}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className={`rounded-full px-2 py-0.5 font-medium ${STATUS[p.status].cls}`}>{STATUS[p.status].label}</span>
          {p.source === "auto" && <span className="rounded-full bg-violet-500/10 px-2 py-0.5 text-violet-600">Auto</span>}
          <span className="text-muted-foreground">{fmt(when(p))}</span>
        </div>
        <p className="mt-1 line-clamp-2 text-sm">{p.caption || <span className="text-muted-foreground">No caption</span>}</p>
        <div className="mt-1.5 flex flex-wrap gap-1.5 text-xs">
          {p.networks.map((n) => {
            const r = p.results?.[n];
            return (
              <span key={n} className={`flex items-center gap-1 rounded-full px-2 py-0.5 ${NET[n].chip}`} title={r?.error}>
                {r?.id ? <CheckCircle2 className="size-3" /> : r?.error ? <XCircle className="size-3" /> : <Clock className="size-3" />}
                {NET[n].label}
                {r?.url && <a href={r.url} target="_blank" rel="noreferrer" className="underline"><ExternalLink className="size-3" /></a>}
              </span>
            );
          })}
        </div>
        {p.networks.some((n) => p.results?.[n]?.error) && (
          <p className="mt-1 text-xs text-red-600">{p.networks.map((n) => p.results?.[n]?.error && `${NET[n].label}: ${p.results?.[n]?.error}`).filter(Boolean).join(" · ")}</p>
        )}
      </div>
      <div className="flex flex-col gap-1">
        {editable && (
          <>
            <button type="button" onClick={() => void publish()} disabled={busy} className="flex items-center gap-1 rounded-lg bg-primary px-2.5 py-1 text-xs font-medium text-primary-foreground disabled:opacity-60">
              {busy ? <Loader2 className="size-3 animate-spin" /> : <Send className="size-3" />} Post now
            </button>
            <button type="button" onClick={() => onEdit(p)} className="rounded-lg border px-2.5 py-1 text-xs">Edit</button>
            <button type="button" onClick={() => void remove()} aria-label="Remove" className="flex justify-center rounded-lg px-2.5 py-1 text-xs text-muted-foreground hover:text-red-600"><Trash2 className="size-3.5" /></button>
          </>
        )}
      </div>
    </div>
  );
}

/** With a shared app on the server, the developer-app steps are optional and folded away. */
function OwnApp({ shared, children }: { shared: boolean; children: ReactNode }) {
  if (!shared) return <>{children}</>;
  return (
    <details className="rounded-xl border border-dashed p-3 text-sm">
      <summary className="cursor-pointer text-xs text-muted-foreground">Use your own developer app instead (optional)</summary>
      <div className="mt-3 flex flex-col gap-3">{children}</div>
    </details>
  );
}

/* ---------------------------------------------------------------- threads */

interface ThreadsStatus { shared_app?: boolean;
  app_id: string; has_secret: boolean; username: string | null; status: "not_connected" | "connected" | "error";
  token_expires_at: string | null; last_error: string | null; redirect_uri: string; meta_callback_url: string;
}

function CopyRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="text-xs">
      <p className="text-muted-foreground">{label}</p>
      <div className="mt-0.5 flex items-center gap-1.5">
        <code className="min-w-0 flex-1 truncate rounded-lg bg-muted px-2 py-1">{value}</code>
        <button type="button" onClick={() => { void navigator.clipboard.writeText(value); toast.success("Copied"); }} className="rounded-lg border px-2 py-1">Copy</button>
      </div>
    </div>
  );
}

function ThreadsCard() {
  const [st, setSt] = useState<ThreadsStatus | null>(null);
  const [appId, setAppId] = useState("");
  const [secret, setSecret] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    try { const j = await api<ThreadsStatus>("/api/social/threads"); setSt(j); setAppId(j.app_id); } catch { setSt(null); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  const saveApp = async () => {
    setBusy(true);
    try {
      await api("/api/social/threads", { method: "PATCH", body: JSON.stringify({ app_id: appId, ...(secret.trim() ? { app_secret: secret } : {}) }) });
      setSecret(""); toast.success("Saved"); await load();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Could not save"); } finally { setBusy(false); }
  };
  const disconnect = async () => {
    if (!window.confirm("Disconnect Threads? Scheduled posts for Threads will fail until you connect again.")) return;
    try { await api("/api/social/threads", { method: "DELETE" }); await load(); } catch (e) { toast.error(e instanceof Error ? e.message : "Failed"); }
  };
  if (!st) return null;
  const own = !!st.app_id && st.has_secret;
  const ready = own || !!st.shared_app;
  return (
    <section className="flex flex-col gap-3 rounded-2xl border bg-card p-4">
      <div className="flex items-center gap-2">
        <span className="flex size-8 items-center justify-center rounded-full bg-neutral-900 text-base font-bold text-white dark:bg-white dark:text-neutral-900">@</span>
        <h2 className="font-semibold">Threads</h2>
        {st.status === "connected" ? (
          <span className="ml-auto rounded-full bg-emerald-500/10 px-2 py-0.5 text-xs font-medium text-emerald-600">Connected{st.username ? ` · @${st.username}` : ""}</span>
        ) : (
          <span className="ml-auto rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">{st.status === "error" ? "Needs reconnecting" : "Not connected"}</span>
        )}
      </div>
      {st.status === "connected" ? (
        <>
          <p className="text-sm text-muted-foreground">
            Posts can go to Threads too. The sign-in renews itself automatically{st.token_expires_at ? ` (next by ${new Date(st.token_expires_at).toLocaleDateString()})` : ""}.
          </p>
          <div className="flex gap-2">
            <a href="/api/social/threads/connect" className="rounded-xl border px-3 py-1.5 text-sm">Reconnect</a>
            <button type="button" onClick={() => void disconnect()} className="rounded-xl px-3 py-1.5 text-sm text-red-600 hover:bg-red-500/10">Disconnect</button>
          </div>
        </>
      ) : (
        <>
          {st.last_error && <p className="text-xs text-red-600">{st.last_error}</p>}
          {st.shared_app && !own && (
            <a href="/api/social/threads/connect" className="self-start rounded-xl bg-neutral-900 text-white dark:bg-white dark:text-neutral-900 px-4 py-2 text-sm font-medium">Connect Threads</a>
          )}
          <OwnApp shared={!!st.shared_app && !own}>
                    <ol className="flex list-decimal flex-col gap-1.5 pl-4 text-sm text-muted-foreground">
            <li>In your Meta app open <b>Use cases → Access the Threads API → Settings</b>. Add the three links below (Redirect callback, Uninstall callback, Delete callback) and save.</li>
            <li>Under <b>App roles → Roles</b>, add your Threads account as a <b>Threads Tester</b>, then accept it in the Threads app: Settings → Account → Website permissions → Invites.</li>
            <li>Copy the <b>Threads app ID</b> and <b>Threads app secret</b> from App settings → Basic and paste them here.</li>
            <li>Click <b>Connect Threads</b> and approve.</li>
          </ol>
          <div className="flex flex-col gap-2 rounded-xl bg-muted/40 p-2.5">
            <CopyRow label="Redirect callback URL" value={st.redirect_uri} />
            <CopyRow label="Uninstall callback URL" value={st.meta_callback_url} />
            <CopyRow label="Delete callback URL" value={st.meta_callback_url} />
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="text-sm">Threads app ID
              <input value={appId} onChange={(e) => setAppId(e.target.value)} inputMode="numeric" placeholder="e.g. 1037…" className="mt-1 h-10 w-full rounded-xl border bg-background px-3 text-sm" />
            </label>
            <label className="text-sm">Threads app secret
              <input value={secret} onChange={(e) => setSecret(e.target.value)} type="password" autoComplete="off" placeholder={st.has_secret ? "Saved — paste to replace" : "Paste the secret"} className="mt-1 h-10 w-full rounded-xl border bg-background px-3 text-sm" />
            </label>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => void saveApp()} disabled={busy || !appId.trim()} className="rounded-xl border px-3 py-1.5 text-sm disabled:opacity-50">
              {busy ? <Loader2 className="size-4 animate-spin" /> : "Save"}
            </button>
            <a href={ready ? "/api/social/threads/connect" : undefined} aria-disabled={!ready}
              className={`rounded-xl bg-neutral-900 px-3 py-1.5 text-sm font-medium text-white dark:bg-white dark:text-neutral-900 ${ready ? "" : "pointer-events-none opacity-40"}`}>
              Connect Threads
            </a>
          </div>
          </OwnApp>
        </>
      )}
    </section>
  );
}

/* ---------------------------------------------------------------- linkedin */

interface LinkedinStatus { shared_app?: boolean;
  client_id: string; has_secret: boolean; member_name: string | null; org_urn: string | null; org_name: string | null;
  post_as: "member" | "organization"; can_post_as_org: boolean; status: "not_connected" | "connected" | "error";
  token_expires_at: string | null; last_error: string | null; redirect_uri: string;
}

function LinkedinCard() {
  const [st, setSt] = useState<LinkedinStatus | null>(null);
  const [clientId, setClientId] = useState("");
  const [secret, setSecret] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    try { const j = await api<LinkedinStatus>("/api/social/linkedin"); setSt(j); setClientId(j.client_id); } catch { setSt(null); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  const patch = async (body: Record<string, unknown>, ok = "Saved") => {
    setBusy(true);
    try { await api("/api/social/linkedin", { method: "PATCH", body: JSON.stringify(body) }); setSecret(""); toast.success(ok); await load(); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Could not save"); } finally { setBusy(false); }
  };
  const disconnect = async () => {
    if (!window.confirm("Disconnect LinkedIn? Scheduled LinkedIn posts will fail until you connect again.")) return;
    try { await api("/api/social/linkedin", { method: "DELETE" }); await load(); } catch (e) { toast.error(e instanceof Error ? e.message : "Failed"); }
  };
  if (!st) return null;
  const own = !!st.client_id && st.has_secret;
  const ready = own || !!st.shared_app;
  const who = st.post_as === "organization" && st.org_name ? st.org_name : st.member_name;
  return (
    <section className="flex flex-col gap-3 rounded-2xl border bg-card p-4">
      <div className="flex items-center gap-2">
        <span className="flex size-8 items-center justify-center rounded-lg bg-[#0A66C2] text-sm font-bold text-white">in</span>
        <h2 className="font-semibold">LinkedIn</h2>
        {st.status === "connected" ? (
          <span className="ml-auto rounded-full bg-emerald-500/10 px-2 py-0.5 text-xs font-medium text-emerald-600">Connected · {who}</span>
        ) : (
          <span className="ml-auto rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">{st.status === "error" ? "Needs reconnecting" : "Not connected"}</span>
        )}
      </div>
      {st.last_error && <p className="text-xs text-red-600">{st.last_error}</p>}
      {st.status === "connected" ? (
        <>
          {st.org_name && (
            <div className="flex flex-wrap gap-2 text-sm">
              <span className="self-center text-muted-foreground">Post as:</span>
              {([["organization", st.org_name], ["member", st.member_name ?? "Me"]] as const).map(([v, label]) => (
                <button key={v} type="button" disabled={busy} onClick={() => void patch({ post_as: v }, "Updated")}
                  className={`rounded-full border px-3 py-1 ${st.post_as === v ? "border-primary bg-primary/5 font-medium" : "opacity-60"}`}>{label}</button>
              ))}
            </div>
          )}
          {!st.can_post_as_org && (
            <p className="text-xs text-muted-foreground">Posting as your personal profile. To post as the company Page, add the <b>Community Management API</b> product to your LinkedIn app (LinkedIn reviews it), then click Reconnect as company.</p>
          )}
          <p className="text-xs text-muted-foreground">LinkedIn sign-ins last 60 days{st.token_expires_at ? ` (this one until ${new Date(st.token_expires_at).toLocaleDateString()})` : ""}; you get an alert a week before.</p>
          <div className="flex flex-wrap gap-2">
            <a href="/api/social/linkedin/connect" className="rounded-xl border px-3 py-1.5 text-sm">Reconnect</a>
            <a href="/api/social/linkedin/connect?org=1" className="rounded-xl border px-3 py-1.5 text-sm">Reconnect as company</a>
            <button type="button" onClick={() => void disconnect()} className="rounded-xl px-3 py-1.5 text-sm text-red-600 hover:bg-red-500/10">Disconnect</button>
          </div>
        </>
      ) : (
        <>
          {st.shared_app && !own && (
            <a href="/api/social/linkedin/connect" className="self-start rounded-xl bg-[#0A66C2] text-white px-4 py-2 text-sm font-medium">Connect LinkedIn</a>
          )}
          <OwnApp shared={!!st.shared_app && !own}>
          <ol className="flex list-decimal flex-col gap-1.5 pl-4 text-sm text-muted-foreground">
            <li>At <b>linkedin.com/developers/apps</b> click <b>Create app</b>: name it, link your company Page, add a logo, accept the terms. Then on the Page, verify the app (Settings → Verify).</li>
            <li>In the app’s <b>Products</b> tab request <b>Share on LinkedIn</b> and <b>Sign In with LinkedIn using OpenID Connect</b> (instant). For company Page posts also request <b>Community Management API</b>.</li>
            <li>In the <b>Auth</b> tab add this redirect URL, then copy the <b>Client ID</b> and <b>Primary Client Secret</b>.</li>
            <li>Paste them here, Save, then Connect LinkedIn.</li>
          </ol>
          <CopyRow label="Authorized redirect URL" value={st.redirect_uri} />
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="text-sm">Client ID
              <input value={clientId} onChange={(e) => setClientId(e.target.value)} autoComplete="off" className="mt-1 h-10 w-full rounded-xl border bg-background px-3 text-sm" />
            </label>
            <label className="text-sm">Client Secret
              <input value={secret} onChange={(e) => setSecret(e.target.value)} type="password" autoComplete="off" placeholder={st.has_secret ? "Saved — paste to replace" : "Paste the secret"} className="mt-1 h-10 w-full rounded-xl border bg-background px-3 text-sm" />
            </label>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => void patch({ client_id: clientId, ...(secret.trim() ? { client_secret: secret } : {}) })} disabled={busy || !clientId.trim()}
              className="rounded-xl border px-3 py-1.5 text-sm disabled:opacity-50">{busy ? <Loader2 className="size-4 animate-spin" /> : "Save"}</button>
            <a href={ready ? "/api/social/linkedin/connect" : undefined} aria-disabled={!ready}
              className={`rounded-xl bg-[#0A66C2] px-3 py-1.5 text-sm font-medium text-white ${ready ? "" : "pointer-events-none opacity-40"}`}>Connect LinkedIn</a>
            <a href={ready ? "/api/social/linkedin/connect?org=1" : undefined} aria-disabled={!ready}
              className={`rounded-xl border px-3 py-1.5 text-sm ${ready ? "" : "pointer-events-none opacity-40"}`}>Connect as company Page</a>
          </div>
          </OwnApp>
        </>
      )}
    </section>
  );
}

/* ---------------------------------------------------------------- pinterest */

interface PinterestStatus { shared_app?: boolean;
  app_id: string; has_secret: boolean; username: string | null; board_id: string | null; board_name: string | null; default_link: string;
  status: "not_connected" | "connected" | "error"; token_expires_at: string | null; last_error: string | null;
  boards: { id: string; name: string }[]; redirect_uri: string;
}

function PinterestCard() {
  const [st, setSt] = useState<PinterestStatus | null>(null);
  const [appId, setAppId] = useState("");
  const [secret, setSecret] = useState("");
  const [newBoard, setNewBoard] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    try { const j = await api<PinterestStatus>("/api/social/pinterest"); setSt(j); setAppId(j.app_id); } catch { setSt(null); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  const patch = async (body: Record<string, unknown>, ok = "Saved") => {
    setBusy(true);
    try { await api("/api/social/pinterest", { method: "PATCH", body: JSON.stringify(body) }); setSecret(""); setNewBoard(""); toast.success(ok); await load(); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Could not save"); } finally { setBusy(false); }
  };
  const disconnect = async () => {
    if (!window.confirm("Disconnect Pinterest? Scheduled Pins will fail until you connect again.")) return;
    try { await api("/api/social/pinterest", { method: "DELETE" }); await load(); } catch (e) { toast.error(e instanceof Error ? e.message : "Failed"); }
  };
  if (!st) return null;
  const own = !!st.app_id && st.has_secret;
  const ready = own || !!st.shared_app;
  return (
    <section className="flex flex-col gap-3 rounded-2xl border bg-card p-4">
      <div className="flex items-center gap-2">
        <span className="flex size-8 items-center justify-center rounded-full bg-[#E60023] text-sm font-bold text-white">P</span>
        <h2 className="font-semibold">Pinterest</h2>
        {st.status === "connected" ? (
          <span className="ml-auto rounded-full bg-emerald-500/10 px-2 py-0.5 text-xs font-medium text-emerald-600">Connected · {st.username}</span>
        ) : (
          <span className="ml-auto rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">{st.status === "error" ? "Needs reconnecting" : "Not connected"}</span>
        )}
      </div>
      {st.last_error && <p className="text-xs text-red-600">{st.last_error}</p>}
      {st.status === "connected" ? (
        <>
          <label className="text-sm">Board new Pins go to
            <select value={st.board_id ?? ""} disabled={busy} onChange={(e) => void patch({ board_id: e.target.value }, "Board saved")}
              className="mt-1 h-10 w-full rounded-xl border bg-background px-2 text-sm">
              <option value="" disabled>Pick a board</option>
              {st.boards.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </label>
          <div className="flex gap-2">
            <input value={newBoard} onChange={(e) => setNewBoard(e.target.value)} placeholder="Or make a new board, e.g. Raw Indian Hair Wholesale"
              className="h-10 min-w-0 flex-1 rounded-xl border bg-background px-3 text-sm" />
            <button type="button" disabled={busy || !newBoard.trim()} onClick={() => void patch({ new_board: newBoard }, "Board created")} className="rounded-xl border px-3 text-sm disabled:opacity-50">Create</button>
          </div>
          <label className="text-sm">Link on every Pin (when the caption has none)
            <input defaultValue={st.default_link} placeholder="https://arrowexim.com" onBlur={(e) => e.target.value !== st.default_link && void patch({ default_link: e.target.value })}
              className="mt-1 h-10 w-full rounded-xl border bg-background px-3 text-sm" />
          </label>
          <p className="text-xs text-muted-foreground">Pins need a photo. The caption’s first line becomes the Pin title. 2–5 photos make a carousel Pin.</p>
          <div className="flex gap-2">
            <a href="/api/social/pinterest/connect" className="rounded-xl border px-3 py-1.5 text-sm">Reconnect</a>
            <button type="button" onClick={() => void disconnect()} className="rounded-xl px-3 py-1.5 text-sm text-red-600 hover:bg-red-500/10">Disconnect</button>
          </div>
        </>
      ) : (
        <>
          {st.shared_app && !own && (
            <a href="/api/social/pinterest/connect" className="self-start rounded-xl bg-[#E60023] text-white px-4 py-2 text-sm font-medium">Connect Pinterest</a>
          )}
          <OwnApp shared={!!st.shared_app && !own}>
          <ol className="flex list-decimal flex-col gap-1.5 pl-4 text-sm text-muted-foreground">
            <li>Use a <b>Pinterest business account</b> (free: Settings → Account management → Convert to business).</li>
            <li>At <b>developers.pinterest.com/apps</b> click <b>Connect app</b>, fill in the form and wait for approval (usually a day). New apps start with Trial access; ask for <b>Standard access</b> so Pins are public.</li>
            <li>In the app, add this redirect URI, then copy the <b>App ID</b> and <b>App secret key</b>.</li>
            <li>Paste them here, Save, then Connect Pinterest.</li>
          </ol>
          <CopyRow label="Redirect URI" value={st.redirect_uri} />
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="text-sm">App ID
              <input value={appId} onChange={(e) => setAppId(e.target.value)} inputMode="numeric" className="mt-1 h-10 w-full rounded-xl border bg-background px-3 text-sm" />
            </label>
            <label className="text-sm">App secret key
              <input value={secret} onChange={(e) => setSecret(e.target.value)} type="password" autoComplete="off" placeholder={st.has_secret ? "Saved — paste to replace" : "Paste the secret key"} className="mt-1 h-10 w-full rounded-xl border bg-background px-3 text-sm" />
            </label>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => void patch({ app_id: appId, ...(secret.trim() ? { app_secret: secret } : {}) })} disabled={busy || !appId.trim()}
              className="rounded-xl border px-3 py-1.5 text-sm disabled:opacity-50">{busy ? <Loader2 className="size-4 animate-spin" /> : "Save"}</button>
            <a href={ready ? "/api/social/pinterest/connect" : undefined} aria-disabled={!ready}
              className={`rounded-xl bg-[#E60023] px-3 py-1.5 text-sm font-medium text-white ${ready ? "" : "pointer-events-none opacity-40"}`}>Connect Pinterest</a>
          </div>
          </OwnApp>
        </>
      )}
    </section>
  );
}

/* ---------------------------------------------------------------- youtube post options */

function YoutubePanel({ choice, setChoice, channel, caption }: {
  choice: YoutubeChoice; setChoice: (f: (c: YoutubeChoice) => YoutubeChoice) => void; channel: string | null; caption: string;
}) {
  const set = (p: Partial<YoutubeChoice>) => setChoice((c) => ({ ...c, ...p }));
  const auto = ((caption.split("\n").find((l) => l.trim()) ?? "").replace(/#\S+/g, "").trim() || "New video").slice(0, 100);
  return (
    <div className="flex flex-col gap-3 rounded-2xl border p-3 text-sm">
      <div className="flex items-center gap-2">
        <span className="flex size-7 items-center justify-center rounded-lg bg-red-600 text-xs font-bold text-white">▶</span>
        <p className="font-medium">YouTube</p>
        {channel && <span className="ml-auto text-xs text-muted-foreground">Uploading to <b className="text-foreground">{channel}</b></span>}
      </div>
      <label className="flex flex-col gap-1">Title
        <input value={choice.title ?? ""} maxLength={100} onChange={(e) => set({ title: e.target.value })} placeholder={auto} className="h-9 rounded-xl border bg-background px-2" />
      </label>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="flex flex-col gap-1">Visibility
          <select value={choice.privacy ?? ""} onChange={(e) => set({ privacy: (e.target.value || undefined) as YoutubeChoice["privacy"] })} className="h-9 rounded-xl border bg-background px-2">
            <option value="">Default from Settings</option>
            <option value="public">Public</option>
            <option value="unlisted">Unlisted</option>
            <option value="private">Private</option>
          </select>
        </label>
        <label className="flex flex-col gap-1">Audience
          <select value={choice.made_for_kids === undefined ? "" : choice.made_for_kids ? "yes" : "no"} onChange={(e) => set({ made_for_kids: e.target.value === "" ? undefined : e.target.value === "yes" })} className="h-9 rounded-xl border bg-background px-2">
            <option value="" disabled>Choose…</option>
            <option value="no">No, it’s not made for kids</option>
            <option value="yes">Yes, it’s made for kids</option>
          </select>
        </label>
      </div>
      <p className="text-xs text-muted-foreground">The caption becomes the description and its hashtags become tags. Vertical videos under 3 minutes show as Shorts. By uploading you agree to YouTube’s <a className="underline" href="https://www.youtube.com/t/terms" target="_blank" rel="noreferrer">Terms of Service</a>.</p>
    </div>
  );
}

/* ---------------------------------------------------------------- youtube */

interface YoutubeStatus {
  client_id: string; has_secret: boolean; has_key: boolean; key_from: "own" | "google" | "shared" | null;
  email: string | null; channel: string | null; channel_id: string | null; privacy: "public" | "unlisted" | "private";
  status: "not_connected" | "connected" | "error"; last_error: string | null; redirect_uri: string;
}

function YoutubeCard() {
  const [st, setSt] = useState<YoutubeStatus | null>(null);
  const [id, setId] = useState("");
  const [secret, setSecret] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    try { const j = await api<YoutubeStatus>("/api/social/youtube"); setSt(j); setId(j.client_id); } catch { setSt(null); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  const patch = async (body: Record<string, unknown>) => {
    setBusy(true);
    try { await api("/api/social/youtube", { method: "PATCH", body: JSON.stringify(body) }); setSecret(""); toast.success("Saved"); await load(); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Could not save"); } finally { setBusy(false); }
  };
  const disconnect = async () => {
    if (!window.confirm("Disconnect YouTube? Scheduled YouTube posts will fail until you connect again.")) return;
    try { await api("/api/social/youtube", { method: "DELETE" }); await load(); } catch (e) { toast.error(e instanceof Error ? e.message : "Failed"); }
  };
  if (!st) return null;
  return (
    <section className="flex flex-col gap-3 rounded-2xl border bg-card p-4">
      <div className="flex items-center gap-2">
        <span className="flex size-8 items-center justify-center rounded-lg bg-red-600 text-sm font-bold text-white">▶</span>
        <h2 className="font-semibold">YouTube</h2>
        {st.status === "connected" ? (
          <span className="ml-auto rounded-full bg-emerald-500/10 px-2 py-0.5 text-xs font-medium text-emerald-600">Connected{st.channel ? ` · ${st.channel}` : ""}</span>
        ) : (
          <span className="ml-auto rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">{st.status === "error" ? "Needs reconnecting" : "Not connected"}</span>
        )}
      </div>
      {st.last_error && <p className="text-xs text-red-600">{st.last_error}</p>}
      {st.status === "connected" ? (
        <>
          <label className="text-sm">Default visibility for new videos
            <select value={st.privacy} disabled={busy} onChange={(e) => void patch({ privacy: e.target.value })} className="mt-1 h-10 w-full rounded-xl border bg-background px-2 text-sm">
              <option value="public">Public</option>
              <option value="unlisted">Unlisted</option>
              <option value="private">Private</option>
            </select>
          </label>
          <p className="text-xs text-muted-foreground">Posts with a video go to your channel{st.email ? ` (signed in as ${st.email})` : ""}. Until YouTube audits this app, YouTube keeps uploads private — you can make each one public in YouTube Studio.</p>
          <div className="flex gap-2">
            <a href="/api/social/youtube/connect" className="rounded-xl border px-3 py-1.5 text-sm">Reconnect</a>
            <button type="button" onClick={() => void disconnect()} className="rounded-xl px-3 py-1.5 text-sm text-red-600 hover:bg-red-500/10">Disconnect</button>
          </div>
        </>
      ) : (
        <>
          {st.has_key && st.key_from !== "own" && (
            <>
              <p className="text-sm text-muted-foreground">{st.key_from === "google" ? "Uses the same Google login key as Google Business." : "Uses Orchidra’s Google app."} Sign in with the Google account that owns your YouTube channel.</p>
              <a href="/api/social/youtube/connect" className="self-start rounded-xl bg-red-600 px-4 py-2 text-sm font-medium text-white">Connect YouTube</a>
            </>
          )}
          <OwnApp shared={st.has_key && st.key_from !== "own"}>
            <ol className="flex list-decimal flex-col gap-1.5 pl-4 text-sm text-muted-foreground">
              <li>In <b>console.cloud.google.com</b> enable the <b>YouTube Data API v3</b> and add the scope <b>youtube.upload</b> to your sign-in screen.</li>
              <li>Open your OAuth client (Web application) and add this <b>redirect URI</b>.</li>
              <li>Paste the Client ID and secret here (or leave empty to reuse the Google Business key), Save, then Connect.</li>
            </ol>
            <CopyRow label="Redirect URI" value={st.redirect_uri} />
            <div className="grid gap-2 sm:grid-cols-2">
              <label className="text-sm">Client ID
                <input value={id} onChange={(e) => setId(e.target.value)} className="mt-1 h-10 w-full rounded-xl border bg-background px-3 text-sm" />
              </label>
              <label className="text-sm">Client secret
                <input value={secret} onChange={(e) => setSecret(e.target.value)} type="password" autoComplete="off" placeholder={st.has_secret ? "Saved — paste to replace" : "Paste the secret"} className="mt-1 h-10 w-full rounded-xl border bg-background px-3 text-sm" />
              </label>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => void patch({ client_id: id, ...(secret.trim() ? { client_secret: secret } : {}) })} disabled={busy || !id.trim()}
                className="rounded-xl border px-3 py-1.5 text-sm disabled:opacity-50">{busy ? <Loader2 className="size-4 animate-spin" /> : "Save"}</button>
              <a href={st.has_key ? "/api/social/youtube/connect" : undefined} aria-disabled={!st.has_key}
                className={`rounded-xl bg-red-600 px-3 py-1.5 text-sm font-medium text-white ${st.has_key ? "" : "pointer-events-none opacity-40"}`}>Connect YouTube</a>
            </div>
          </OwnApp>
        </>
      )}
    </section>
  );
}

/* ---------------------------------------------------------------- tiktok post options */

const MUSIC_URL = "https://www.tiktok.com/legal/page/global/music-usage-confirmation/en";
const BRANDED_URL = "https://www.tiktok.com/legal/page/global/bc-policy/en";

function TiktokPanel({ choice, setChoice, creator, setCreator, media, onVideoSec }: {
  choice: TiktokChoice; setChoice: (f: (c: TiktokChoice) => TiktokChoice) => void;
  creator: TiktokCreator | null; setCreator: (c: TiktokCreator | null) => void;
  media: Media[]; onVideoSec: (s: number | null) => void;
}) {
  useEffect(() => {
    // TikTok asks for fresh creator info every time this shows.
    let live = true;
    void api<TiktokCreator>("/api/social/tiktok/creator").then((j) => { if (live) setCreator(j); }).catch((e) => { if (live) setCreator({ connected: true, error: e instanceof Error ? e.message : "TikTok is not available" }); });
    return () => { live = false; };
  }, [setCreator]);
  const video = media.find((m) => m.type === "video");
  useEffect(() => {
    if (!video) { onVideoSec(null); return; }
    const v = document.createElement("video");
    v.preload = "metadata";
    v.onloadedmetadata = () => onVideoSec(Number.isFinite(v.duration) ? v.duration : null);
    v.src = video.url;
  }, [video, onVideoSec]);
  const set = (p: Partial<TiktokChoice>) => setChoice((c) => ({ ...c, ...p }));
  const mode = choice.mode ?? creator?.mode ?? "inbox";
  const photo = !video;
  const c = creator;
  const label = choice.brand_content ? "Paid partnership" : choice.brand_organic ? "Promotional content" : null;
  return (
    <div className="flex flex-col gap-3 rounded-2xl border p-3 text-sm">
      <div className="flex items-center gap-2">
        <span className="flex size-7 items-center justify-center rounded-full bg-black text-xs font-bold text-white">♪</span>
        <p className="font-medium">TikTok</p>
        {c?.nickname || c?.username ? (
          <span className="ml-auto flex items-center gap-1.5 text-xs text-muted-foreground">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {c.avatar && <img src={c.avatar} alt="" className="size-5 rounded-full" />}
            Posting to <b className="text-foreground">{c.nickname ?? c.username}</b>{c.username && c.nickname ? ` @${c.username}` : ""}
          </span>
        ) : !c ? <Loader2 className="ml-auto size-4 animate-spin text-muted-foreground" /> : null}
      </div>
      {c?.error && <p className="text-xs text-red-600">{c.error}</p>}
      <div className="flex flex-wrap gap-2">
        {(["inbox", "direct"] as const).map((m) => (
          <button key={m} type="button" onClick={() => set({ mode: m })}
            className={`rounded-full border px-3 py-1 text-xs ${mode === m ? "border-primary bg-primary/5 font-medium" : "opacity-70"}`}>
            {m === "inbox" ? "Send to my TikTok inbox" : "Post directly"}
          </button>
        ))}
      </div>
      {mode === "inbox" ? (
        <p className="text-xs text-muted-foreground">It arrives in your TikTok app’s inbox; open it there, edit and post.</p>
      ) : (
        <>
          <label className="flex flex-col gap-1">Who can see this video
            <select value={choice.privacy ?? ""} onChange={(e) => set({ privacy: e.target.value || undefined })} className="h-9 rounded-xl border bg-background px-2">
              <option value="" disabled>Choose…</option>
              {(c?.privacy_options ?? []).map((p) => {
                const blocked = p === "SELF_ONLY" && !!choice.brand_content;
                return <option key={p} value={p} disabled={blocked} title={blocked ? "Branded content visibility cannot be set to private." : undefined}>{AUDIENCE[p] ?? p}</option>;
              })}
            </select>
          </label>
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            {([["allow_comment", "Allow comment", c?.comment_disabled], ...(photo ? [] : [["allow_duet", "Allow Duet", c?.duet_disabled], ["allow_stitch", "Allow Stitch", c?.stitch_disabled]])] as [keyof TiktokChoice, string, boolean | undefined][]).map(([k, l, off]) => (
              <label key={k} className={`flex items-center gap-1.5 ${off ? "opacity-40" : ""}`} title={off ? "Turned off in your TikTok settings" : undefined}>
                <input type="checkbox" disabled={!!off} checked={!off && !!choice[k]} onChange={(e) => set({ [k]: e.target.checked })} />{l}
              </label>
            ))}
          </div>
          <div className="flex flex-col gap-1.5 rounded-xl bg-muted/50 p-2.5">
            <label className="flex items-center justify-between gap-2">
              <span><b>Disclose video content</b><br /><span className="text-xs text-muted-foreground">Turn on if this promotes yourself, a brand, product or service.</span></span>
              <Switch checked={!!choice.commercial} onCheckedChange={(v) => set({ commercial: v, ...(v ? {} : { brand_organic: false, brand_content: false }) })} />
            </label>
            {choice.commercial && (
              <>
                <label className="flex items-start gap-2"><input type="checkbox" className="mt-1" checked={!!choice.brand_organic} onChange={(e) => set({ brand_organic: e.target.checked })} />
                  <span><b>Your brand</b><br /><span className="text-xs text-muted-foreground">You are promoting yourself or your own business.</span></span></label>
                <label className="flex items-start gap-2"><input type="checkbox" className="mt-1" checked={!!choice.brand_content} disabled={choice.privacy === "SELF_ONLY"}
                    onChange={(e) => set({ brand_content: e.target.checked })} title={choice.privacy === "SELF_ONLY" ? "Branded content visibility cannot be set to private." : undefined} />
                  <span><b>Branded content</b><br /><span className="text-xs text-muted-foreground">You are promoting another brand or a third party.</span></span></label>
                {label && <p className="text-xs text-muted-foreground">Your {photo ? "photo" : "video"} will be labeled as ‘{label}’</p>}
              </>
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            {choice.brand_content
              ? <>By posting, you agree to TikTok’s <a className="underline" href={BRANDED_URL} target="_blank" rel="noreferrer">Branded Content Policy</a> and <a className="underline" href={MUSIC_URL} target="_blank" rel="noreferrer">Music Usage Confirmation</a>.</>
              : <>By posting, you agree to TikTok’s <a className="underline" href={MUSIC_URL} target="_blank" rel="noreferrer">Music Usage Confirmation</a>.</>}
            {" "}After you publish, TikTok can take a few minutes to process it before it shows on your profile.
          </p>
        </>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- tiktok */

interface TiktokStatus { shared_app?: boolean;
  client_key: string; has_secret: boolean; name: string | null; username: string | null; post_mode: "inbox" | "direct";
  privacy_level: string | null; privacy_options: string[]; verify_file: string;
  status: "not_connected" | "connected" | "error"; last_error: string | null; redirect_uri: string; media_prefix: string; site_prefix: string;
}
const AUDIENCE: Record<string, string> = {
  PUBLIC_TO_EVERYONE: "Everyone", MUTUAL_FOLLOW_FRIENDS: "Friends", FOLLOWER_OF_CREATOR: "Followers", SELF_ONLY: "Only me",
};

function TiktokCard() {
  const [st, setSt] = useState<TiktokStatus | null>(null);
  const [key, setKey] = useState("");
  const [secret, setSecret] = useState("");
  const [vFile, setVFile] = useState("");
  const [vText, setVText] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    try { const j = await api<TiktokStatus>("/api/social/tiktok"); setSt(j); setKey(j.client_key); setVFile(j.verify_file); } catch { setSt(null); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  const patch = async (body: Record<string, unknown>, ok = "Saved") => {
    setBusy(true);
    try { await api("/api/social/tiktok", { method: "PATCH", body: JSON.stringify(body) }); setSecret(""); setVText(""); toast.success(ok); await load(); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Could not save"); } finally { setBusy(false); }
  };
  const disconnect = async () => {
    if (!window.confirm("Disconnect TikTok? Scheduled TikTok posts will fail until you connect again.")) return;
    try { await api("/api/social/tiktok", { method: "DELETE" }); await load(); } catch (e) { toast.error(e instanceof Error ? e.message : "Failed"); }
  };
  if (!st) return null;
  const own = !!st.client_key && st.has_secret;
  const ready = own || !!st.shared_app;
  return (
    <section className="flex flex-col gap-3 rounded-2xl border bg-card p-4">
      <div className="flex items-center gap-2">
        <span className="flex size-8 items-center justify-center rounded-full bg-black text-sm font-bold text-white">♪</span>
        <h2 className="font-semibold">TikTok</h2>
        {st.status === "connected" ? (
          <span className="ml-auto rounded-full bg-emerald-500/10 px-2 py-0.5 text-xs font-medium text-emerald-600">Connected · {st.username ? `@${st.username}` : st.name}</span>
        ) : (
          <span className="ml-auto rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">{st.status === "error" ? "Needs reconnecting" : "Not connected"}</span>
        )}
      </div>
      {st.last_error && <p className="text-xs text-red-600">{st.last_error}</p>}
      {st.status === "connected" ? (
        <>
          <div className="flex flex-col gap-1.5 text-sm">
            <span>How posts go to TikTok</span>
            {(["inbox", "direct"] as const).map((m) => (
              <label key={m} className="flex items-start gap-2">
                <input type="radio" name="tiktok-mode" checked={st.post_mode === m} disabled={busy} onChange={() => void patch({ post_mode: m })} className="mt-1" />
                <span>{m === "inbox"
                  ? <><b>Send to my TikTok inbox</b> — open TikTok, add a sound if you like, tap Post. Works right away.</>
                  : <><b>Post directly</b> — goes live by itself; you choose who can see it on each post. Until TikTok reviews the app, this only works for a private TikTok account.</>}</span>
              </label>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">This is the default for new posts; you can change it on each post. TikTok takes one video, or up to 35 photos as a photo post.</p>
          <div className="flex gap-2">
            <a href="/api/social/tiktok/connect" className="rounded-xl border px-3 py-1.5 text-sm">Reconnect</a>
            <button type="button" onClick={() => void disconnect()} className="rounded-xl px-3 py-1.5 text-sm text-red-600 hover:bg-red-500/10">Disconnect</button>
          </div>
        </>
      ) : (
        <>
          {st.shared_app && !own && (
            <a href="/api/social/tiktok/connect" className="self-start rounded-xl bg-black px-4 py-2 text-sm font-medium text-white">Connect TikTok</a>
          )}
          <OwnApp shared={!!st.shared_app && !own}>
          <ol className="flex list-decimal flex-col gap-1.5 pl-4 text-sm text-muted-foreground">
            <li>At <b>developers.tiktok.com</b> → Manage apps → <b>Connect an app</b> (or create one).</li>
            <li>Add the products <b>Login Kit</b> and <b>Content Posting API</b> (turn on Direct Post). Scopes: user.info.basic, video.upload, video.publish.</li>
            <li>In Login Kit add this <b>Redirect URI</b>, then copy the <b>Client key</b> and <b>Client secret</b>.</li>
            <li>Paste them here, Save, then Connect TikTok.</li>
          </ol>
          <CopyRow label="Redirect URI" value={st.redirect_uri} />
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="text-sm">Client key
              <input value={key} onChange={(e) => setKey(e.target.value)} className="mt-1 h-10 w-full rounded-xl border bg-background px-3 text-sm" />
            </label>
            <label className="text-sm">Client secret
              <input value={secret} onChange={(e) => setSecret(e.target.value)} type="password" autoComplete="off" placeholder={st.has_secret ? "Saved — paste to replace" : "Paste the secret"} className="mt-1 h-10 w-full rounded-xl border bg-background px-3 text-sm" />
            </label>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => void patch({ client_key: key, ...(secret.trim() ? { client_secret: secret } : {}) })} disabled={busy || !key.trim()}
              className="rounded-xl border px-3 py-1.5 text-sm disabled:opacity-50">{busy ? <Loader2 className="size-4 animate-spin" /> : "Save"}</button>
            <a href={ready ? "/api/social/tiktok/connect" : undefined} aria-disabled={!ready}
              className={`rounded-xl bg-black px-3 py-1.5 text-sm font-medium text-white ${ready ? "" : "pointer-events-none opacity-40"}`}>Connect TikTok</a>
          </div>
          </OwnApp>
        </>
      )}
      <details className="rounded-xl border p-3 text-sm">
        <summary className="cursor-pointer font-medium">Verify this CRM’s website with TikTok {st.verify_file ? "✓ file saved" : ""}</summary>
        <p className="mt-2 text-muted-foreground">TikTok asks once to check you own this site (needed for the app review and for photo posts).</p>
        <ol className="mt-2 flex list-decimal flex-col gap-1 pl-4 text-muted-foreground">
          <li>In your TikTok developer app open <b>URL properties</b> → Add → <b>URL prefix</b> and enter the link below.</li>
          <li>TikTok gives you a file like <b>tiktokXXXX.txt</b>. Paste its name and the text inside it here, then Save.</li>
          <li>Back in TikTok, click <b>Verify</b>.</li>
        </ol>
        <CopyRow label="URL prefix" value={st.site_prefix} />
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          <input value={vFile} onChange={(e) => setVFile(e.target.value)} placeholder="tiktokXXXX.txt" className="h-10 rounded-xl border bg-background px-3 text-sm" />
          <input value={vText} onChange={(e) => setVText(e.target.value)} placeholder="Text inside the file" className="h-10 rounded-xl border bg-background px-3 text-sm" />
        </div>
        <button type="button" disabled={busy || !vFile.trim() || !vText.trim()} onClick={() => void patch({ verify_file: vFile, verify_content: vText }, "Saved — now click Verify in TikTok")}
          className="mt-2 rounded-xl border px-3 py-1.5 text-sm disabled:opacity-50">Save</button>
      </details>
    </section>
  );
}

/* ---------------------------------------------------------------- google business */

interface GoogleStatus { shared_app?: boolean;
  client_id: string; has_secret: boolean; email: string | null; location_name: string | null; location_title: string | null; default_link: string;
  status: "not_connected" | "connected" | "error"; last_error: string | null; locations: { name: string; title: string }[]; redirect_uri: string;
}

function GoogleCard() {
  const [st, setSt] = useState<GoogleStatus | null>(null);
  const [clientId, setClientId] = useState("");
  const [secret, setSecret] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    try { const j = await api<GoogleStatus>("/api/social/google"); setSt(j); setClientId(j.client_id); } catch { setSt(null); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  const patch = async (body: Record<string, unknown>, ok = "Saved") => {
    setBusy(true);
    try { await api("/api/social/google", { method: "PATCH", body: JSON.stringify(body) }); setSecret(""); toast.success(ok); await load(); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Could not save"); } finally { setBusy(false); }
  };
  const disconnect = async () => {
    if (!window.confirm("Disconnect Google Business? Scheduled Google posts will fail until you connect again.")) return;
    try { await api("/api/social/google", { method: "DELETE" }); await load(); } catch (e) { toast.error(e instanceof Error ? e.message : "Failed"); }
  };
  if (!st) return null;
  const own = !!st.client_id && st.has_secret;
  const ready = own || !!st.shared_app;
  return (
    <section className="flex flex-col gap-3 rounded-2xl border bg-card p-4">
      <div className="flex items-center gap-2">
        <span className="flex size-8 items-center justify-center rounded-full bg-white text-base font-bold text-[#4285F4] ring-1 ring-border">G</span>
        <h2 className="font-semibold">Google Business Profile</h2>
        {st.status === "connected" ? (
          <span className="ml-auto rounded-full bg-emerald-500/10 px-2 py-0.5 text-xs font-medium text-emerald-600">Connected{st.location_title ? ` · ${st.location_title}` : ""}</span>
        ) : (
          <span className="ml-auto rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">{st.status === "error" ? "Needs reconnecting" : "Not connected"}</span>
        )}
      </div>
      {st.last_error && <p className="text-xs text-red-600">{st.last_error}</p>}
      {st.status === "connected" ? (
        <>
          <label className="text-sm">Business location posts go to
            <select value={st.location_name ?? ""} disabled={busy || !st.locations.length} onChange={(e) => void patch({ location_name: e.target.value }, "Location saved")}
              className="mt-1 h-10 w-full rounded-xl border bg-background px-2 text-sm">
              <option value="" disabled>{st.locations.length ? "Pick a location" : "No locations yet (API access pending?)"}</option>
              {st.locations.map((l) => <option key={l.name} value={l.name}>{l.title}</option>)}
            </select>
          </label>
          <label className="text-sm">“Learn more” link (when the caption has none)
            <input defaultValue={st.default_link} placeholder="https://arrowexim.com" onBlur={(e) => e.target.value !== st.default_link && void patch({ default_link: e.target.value })}
              className="mt-1 h-10 w-full rounded-xl border bg-background px-3 text-sm" />
          </label>
          <p className="text-xs text-muted-foreground">Posts show in Google Search and Maps under “Updates”. One photo per post; phone numbers and hashtags are taken out (Google rejects them).{st.email ? ` Signed in as ${st.email}.` : ""}</p>
          <div className="flex gap-2">
            <a href="/api/social/google/connect" className="rounded-xl border px-3 py-1.5 text-sm">Reconnect</a>
            <button type="button" onClick={() => void disconnect()} className="rounded-xl px-3 py-1.5 text-sm text-red-600 hover:bg-red-500/10">Disconnect</button>
          </div>
        </>
      ) : (
        <>
          {st.shared_app && !own && (
            <a href="/api/social/google/connect" className="self-start rounded-xl bg-[#1A73E8] text-white px-4 py-2 text-sm font-medium">Connect Google</a>
          )}
          <OwnApp shared={!!st.shared_app && !own}>
          <ol className="flex list-decimal flex-col gap-1.5 pl-4 text-sm text-muted-foreground">
            <li>At <b>console.cloud.google.com</b> make a project, then enable <b>My Business Account Management API</b>, <b>My Business Business Information API</b> and <b>Google My Business API</b>.</li>
            <li>Ask Google for <b>Business Profile API access</b> (search “GBP API access request form”; approval takes a few days).</li>
            <li>OAuth consent screen: External, add the scope <i>business.manage</i>, publish it (In production). Then Credentials → OAuth client ID → <b>Web application</b> with this redirect URI.</li>
            <li>Paste the Client ID and secret here, Save, then Connect Google.</li>
          </ol>
          <CopyRow label="Authorized redirect URI" value={st.redirect_uri} />
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="text-sm">Client ID
              <input value={clientId} onChange={(e) => setClientId(e.target.value)} autoComplete="off" placeholder="….apps.googleusercontent.com" className="mt-1 h-10 w-full rounded-xl border bg-background px-3 text-sm" />
            </label>
            <label className="text-sm">Client secret
              <input value={secret} onChange={(e) => setSecret(e.target.value)} type="password" autoComplete="off" placeholder={st.has_secret ? "Saved — paste to replace" : "Paste the secret"} className="mt-1 h-10 w-full rounded-xl border bg-background px-3 text-sm" />
            </label>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => void patch({ client_id: clientId, ...(secret.trim() ? { client_secret: secret } : {}) })} disabled={busy || !clientId.trim()}
              className="rounded-xl border px-3 py-1.5 text-sm disabled:opacity-50">{busy ? <Loader2 className="size-4 animate-spin" /> : "Save"}</button>
            <a href={ready ? "/api/social/google/connect" : undefined} aria-disabled={!ready}
              className={`rounded-xl bg-[#1A73E8] px-3 py-1.5 text-sm font-medium text-white ${ready ? "" : "pointer-events-none opacity-40"}`}>Connect Google</a>
          </div>
          </OwnApp>
        </>
      )}
    </section>
  );
}

/* ---------------------------------------------------------------- settings */

interface Settings {
  auto_enabled: boolean; auto_time: string; auto_timezone: string; auto_networks: Network[]; auto_review: boolean;
  brand_voice: string | null; cta: string | null; comment_leads: boolean; comment_reply: string | null;
}

function SettingsTab() {
  const [s, setS] = useState<Settings | null>(null);
  const [defReply, setDefReply] = useState("");
  useEffect(() => {
    void api<{ settings: Settings; defaultCommentReply: string }>("/api/social/settings").then((j) => { setS(j.settings); setDefReply(j.defaultCommentReply); });
  }, []);
  const save = async (patch: Partial<Settings>) => {
    setS((v) => (v ? { ...v, ...patch } : v));
    try { await api("/api/social/settings", { method: "PATCH", body: JSON.stringify(patch) }); toast.success("Saved"); } catch (e) { toast.error(e instanceof Error ? e.message : "Could not save"); }
  };
  if (!s) return <Loader2 className="size-5 animate-spin text-muted-foreground" />;
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <div className="flex flex-col gap-5">
        <SocialPagesCard />
        <ThreadsCard />
        <LinkedinCard />
        <PinterestCard />
        <GoogleCard />
        <TiktokCard />
        <YoutubeCard />
        {SOON.length > 0 && <section className="rounded-2xl border bg-card p-4">
          <h2 className="font-semibold">More networks</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            More networks are on the way.
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">{SOON.map((n) => <span key={n} className="rounded-full border border-dashed px-2.5 py-1 text-xs text-muted-foreground">{n}</span>)}</div>
        </section>}
      </div>
      <div className="flex flex-col gap-5">
        <section className="flex flex-col gap-3 rounded-2xl border bg-card p-4">
          <div className="flex items-center gap-2">
            <h2 className="font-semibold">Auto daily post</h2>
            <Switch className="ml-auto" checked={s.auto_enabled} onCheckedChange={(v: boolean) => void save({ auto_enabled: v })} />
          </div>
          <p className="text-sm text-muted-foreground">Every day AI picks a product photo (not posted in the last 45 days), writes the caption and posts it.</p>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span>Post at</span>
            <input type="time" value={s.auto_time} onChange={(e) => void save({ auto_time: e.target.value })} className="h-9 rounded-xl border bg-background px-2" />
            <select value={s.auto_timezone} onChange={(e) => void save({ auto_timezone: e.target.value })} className="h-9 rounded-xl border bg-background px-2">
              {Array.from(new Set([s.auto_timezone, "Asia/Kolkata", "America/New_York", "America/Chicago", "America/Los_Angeles", "Europe/London", "Africa/Lagos", "Asia/Dubai", "UTC"])).map((z) => <option key={z}>{z}</option>)}
            </select>
          </div>
          <div className="flex gap-2">
            {(Object.keys(NET) as Network[]).map((n) => {
              const on = s.auto_networks.includes(n);
              return (
                <button key={n} type="button" onClick={() => void save({ auto_networks: on ? s.auto_networks.filter((x) => x !== n) : [...s.auto_networks, n] })}
                  className={`flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm ${on ? "border-primary bg-primary/5" : "opacity-60"}`}>
                  <span className={`size-2 rounded-full ${NET[n].dot}`} />{NET[n].label}
                </button>
              );
            })}
          </div>
          <label className="flex items-center gap-2 text-sm">
            <Switch checked={s.auto_review} onCheckedChange={(v: boolean) => void save({ auto_review: v })} />
            Ask me before posting (makes a draft and alerts you)
          </label>
        </section>

        <section className="flex flex-col gap-3 rounded-2xl border bg-card p-4">
          <h2 className="font-semibold">Caption style</h2>
          <label className="text-sm">
            Brand voice
            <textarea defaultValue={s.brand_voice ?? ""} onBlur={(e) => e.target.value !== (s.brand_voice ?? "") && void save({ brand_voice: e.target.value })} rows={2}
              placeholder="e.g. Premium, confident, factory-direct. Talk to salon owners and resellers." className="mt-1 w-full rounded-xl border bg-background p-2 text-sm" />
          </label>
          <label className="text-sm">
            Call to action added to every caption
            <input defaultValue={s.cta ?? ""} onBlur={(e) => e.target.value !== (s.cta ?? "") && void save({ cta: e.target.value })}
              placeholder="e.g. DM us or WhatsApp +91 98841 11108 for the wholesale price list" className="mt-1 h-10 w-full rounded-xl border bg-background px-3 text-sm" />
          </label>
        </section>

        <section className="flex flex-col gap-3 rounded-2xl border bg-card p-4">
          <div className="flex items-center gap-2">
            <h2 className="font-semibold">Comments to leads</h2>
            <Switch className="ml-auto" checked={s.comment_leads} onCheckedChange={(v: boolean) => void save({ comment_leads: v })} />
          </div>
          <p className="text-sm text-muted-foreground">When someone comments &quot;price?&quot;, &quot;wholesale&quot;, &quot;how much&quot; and similar, they become a lead, you get an alert, and they get this private reply:</p>
          <textarea defaultValue={s.comment_reply ?? ""} placeholder={defReply} onBlur={(e) => e.target.value !== (s.comment_reply ?? "") && void save({ comment_reply: e.target.value })} rows={3}
            className="w-full rounded-xl border bg-background p-2 text-sm" />
        </section>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- app */

export function SocialApp() {
  const [tab, setTab] = useState<"create" | "calendar" | "posts" | "google" | "settings">("create");
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const th = q.get("threads");
    const li = q.get("linkedin");
    const pi = q.get("pinterest");
    const go = q.get("google");
    const tk = q.get("tiktok");
    const yq = q.get("youtube");
    if (yq === "connected") toast.success("YouTube connected 🎉");
    if (yq === "error") toast.error(q.get("reason") ?? "Could not connect YouTube");
    if (q.get("tab") === "google") setTab("google");
    else if (q.get("tab") === "settings" || th || li || pi || go || tk || yq) setTab("settings");
    if (tk === "connected") toast.success("TikTok connected 🎉");
    if (tk === "error") toast.error(q.get("reason") ?? "Could not connect TikTok");
    if (go === "connected") toast.success("Google Business connected 🎉");
    if (go === "error") toast.error(q.get("reason") ?? "Could not connect Google Business");
    if (pi === "connected") toast.success("Pinterest connected 🎉");
    if (pi === "error") toast.error(q.get("reason") ?? "Could not connect Pinterest");
    if (th === "connected") toast.success("Threads connected 🎉");
    if (th === "error") toast.error(q.get("reason") ?? "Could not connect Threads");
    if (li === "connected") toast.success("LinkedIn connected 🎉");
    if (li === "error") toast.error(q.get("reason") ?? "Could not connect LinkedIn");
    if (th || li || pi || go || tk || yq || q.get("tab")) window.history.replaceState(null, "", "/social");
  }, []);
  const [posts, setPosts] = useState<Post[] | null>(null);
  const [pages, setPages] = useState<Page[]>([]);
  const [threads, setThreads] = useState<ThreadsInfo | null>(null);
  const [linkedin, setLinkedin] = useState<LinkedinInfo | null>(null);
  const [pinterest, setPinterest] = useState<PinterestInfo | null>(null);
  const [google, setGoogle] = useState<GoogleInfo | null>(null);
  const [tiktok, setTiktok] = useState<TiktokInfo | null>(null);
  const [youtube, setYoutube] = useState<YoutubeInfo | null>(null);
  const [editing, setEditing] = useState<Post | null>(null);

  const load = useCallback(async () => {
    try {
      const j = await api<{ posts: Post[]; pages: Page[]; threads: ThreadsInfo | null; linkedin: LinkedinInfo | null; pinterest: PinterestInfo | null; google: GoogleInfo | null; tiktok: TiktokInfo | null; youtube: YoutubeInfo | null }>("/api/social/posts");
      setGoogle(j.google);
      setTiktok(j.tiktok);
      setYoutube(j.youtube);
      setThreads(j.threads);
      setLinkedin(j.linkedin);
      setPinterest(j.pinterest);
      setPosts(j.posts);
      setPages(j.pages);
    } catch { setPosts([]); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const [loadedAt] = useState(() => Date.now());
  const stats = useMemo(() => {
    const list = posts ?? [];
    const monthAgo = loadedAt - 30 * 864e5;
    return {
      scheduled: list.filter((p) => p.status === "scheduled").length,
      published: list.filter((p) => (p.status === "published" || p.status === "partial") && when(p).getTime() > monthAgo).length,
      drafts: list.filter((p) => p.status === "draft").length,
      failed: list.filter((p) => p.status === "failed").length,
    };
  }, [posts, loadedAt]);

  const edit = (p: Post) => { setEditing(p); setTab("create"); };
  const TABS = [
    { id: "create", label: "Create", icon: PenLine },
    { id: "calendar", label: "Calendar", icon: CalendarDays },
    { id: "posts", label: "Posts", icon: Megaphone },
    { id: "google", label: "Google", icon: Star },
    { id: "settings", label: "Settings", icon: Settings2 },
  ] as const;

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-5 p-4 sm:p-6">
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-violet-600 via-fuchsia-600 to-pink-500 p-5 text-white shadow-lg sm:p-6">
        <div className="absolute -right-10 -top-10 size-40 rounded-full bg-white/10 blur-2xl" />
        <div className="relative flex flex-wrap items-end gap-4">
          <div>
            <p className="flex items-center gap-2 text-sm/none opacity-90"><Megaphone className="size-4" /> Social marketing</p>
            <h1 className="mt-2 text-2xl font-bold sm:text-3xl">Post, schedule and grow</h1>
            <p className="mt-1 text-sm opacity-90">
              {pages.length ? `Connected: ${pages[0].page_name ?? "Facebook Page"}${pages[0].instagram_username ? ` · @${pages[0].instagram_username}` : ""}${threads?.username ? ` · Threads @${threads.username}` : ""}` : "Connect your Facebook Page and Instagram in Settings"}
            </p>
          </div>
          <div className="ml-auto grid grid-cols-4 gap-2 text-center">
            {[["Scheduled", stats.scheduled], ["Posted (30d)", stats.published], ["Drafts", stats.drafts], ["Failed", stats.failed]].map(([l, v]) => (
              <div key={l as string} className="rounded-2xl bg-white/15 px-3 py-2 backdrop-blur">
                <p className="text-xl font-bold">{v as number}</p>
                <p className="text-[11px] opacity-90">{l as string}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="flex gap-1 overflow-x-auto rounded-2xl border bg-card p-1">
        {TABS.map((t) => (
          <button key={t.id} type="button" onClick={() => setTab(t.id)}
            className={`flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-2 text-sm transition ${tab === t.id ? "bg-primary font-medium text-primary-foreground shadow" : "text-muted-foreground hover:bg-muted"}`}>
            <t.icon className="size-4" />{t.label}
          </button>
        ))}
      </div>

      {tab === "create" && <Composer pages={pages} threads={threads} linkedin={linkedin} pinterest={pinterest} google={google} tiktok={tiktok} youtube={youtube} editing={editing} clear={() => setEditing(null)} onDone={() => { void load(); }} />}
      {tab === "calendar" && (posts ? <Calendar posts={posts} onOpen={(p) => (["draft", "scheduled", "failed"].includes(p.status) ? edit(p) : setTab("posts"))} /> : <Loader2 className="size-5 animate-spin" />)}
      {tab === "posts" && (
        <div className="flex flex-col gap-2">
          {posts === null && <Loader2 className="size-5 animate-spin" />}
          {posts?.length === 0 && <p className="rounded-2xl border bg-card p-6 text-center text-sm text-muted-foreground">No posts yet. Create your first one.</p>}
          {posts?.map((p) => <PostCard key={p.id} p={p} onChanged={() => void load()} onEdit={edit} />)}
        </div>
      )}
      {tab === "google" && <GoogleTab />}
      {tab === "settings" && <SettingsTab />}
    </div>
  );
}
