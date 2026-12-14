"use client";

// Online store › Themes: the live theme, the library of draft themes,
// and the themes you can start from. Publishing swaps a draft with the
// live theme; the old live theme stays in the library.

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronDown, Eye, Loader2, MoreHorizontal, Upload } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { THEME_INFO, THEMES, type ThemeId } from "@/lib/site/config";
import { isPremium, PREMIUM_DEMO, PREMIUM_IDS } from "@/lib/site/premium";

const FREE = THEMES.filter((t) => !isPremium(t));
import { SCHEMES } from "@/lib/site/doc";

interface Summary {
  id: string;
  name: string;
  preset: ThemeId;
  schemes: string[];
  updated_at: string | null;
}
interface State {
  live: Summary;
  library: Summary[];
  link: { token: string; enabled: boolean } | null;
  max: number;
}

async function call(url: string, method = "GET", body?: unknown) {
  const res = await fetch(url, { method, cache: "no-store", headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
  const b = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(b?.error ?? `Request failed (${res.status})`);
  return b;
}
const fail = (e: unknown) => toast.error(e instanceof Error ? e.message : String(e));
const ago = (iso: string | null) => {
  if (!iso) return "";
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  return new Date(iso).toLocaleDateString();
};

function Thumb({ colors, big }: { colors: string[]; big?: boolean }) {
  const [a, b, c] = [colors[0] ?? "#120c20", colors[1] ?? "#faf8f4", colors[2] ?? "#5b3df0"];
  return (
    <div aria-hidden className={cn("flex flex-col overflow-hidden rounded-lg border border-black/10", big ? "h-44 w-full" : "h-16 w-24 flex-none")} style={{ background: a }}>
      <div className="h-[12%]" style={{ background: b, opacity: 0.25 }} />
      <div className="flex flex-1 flex-col justify-center gap-1.5 px-[8%]" style={{ background: `linear-gradient(135deg, ${c}, ${a})` }}>
        <div className="h-[10%] w-1/2 rounded-full bg-white/80" />
        <div className="h-[8%] w-1/4 rounded-full bg-white/60" />
      </div>
      <div className="grid h-[30%] grid-cols-4 gap-[4%] p-[4%]" style={{ background: b }}>
        {[0, 1, 2, 3].map((i) => <div key={i} className="rounded-sm" style={{ background: a, opacity: 0.18 }} />)}
      </div>
    </div>
  );
}

function Menu({ items, label }: { items: { label: string; onClick: () => void; danger?: boolean }[]; label: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <button type="button" aria-label={label} aria-expanded={open} onClick={() => setOpen(!open)} className="flex size-10 items-center justify-center rounded-xl border border-[#d4d4d4] bg-white">
        <MoreHorizontal className="size-4" />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-11 z-20 flex w-52 flex-col rounded-xl border border-[#d4d4d4] bg-popover p-1 shadow-lg" onMouseLeave={() => setOpen(false)}>
          {items.map((it) => (
            <button key={it.label} type="button" role="menuitem" onClick={() => { setOpen(false); it.onClick(); }} className={cn("min-h-10 rounded-lg px-3 text-left text-sm hover:bg-[#f1f1f1]", it.danger && "text-destructive")}>
              {it.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function ThemesPage() {
  const [st, setSt] = useState<State | null | undefined>(undefined);
  const [needsMigration, setNeedsMigration] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    try {
      setSt(await call("/api/site/themes"));
      setNeedsMigration(false);
    } catch (e) {
      if (e instanceof Error && /migration 102/.test(e.message)) {
        setNeedsMigration(true);
        setSt(null);
      } else fail(e);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const act = async (key: string, body: Record<string, unknown>, ok?: string) => {
    setBusy(key);
    try {
      const r = await call("/api/site/themes", "POST", body);
      if (ok) toast.success(ok);
      await load();
      return r;
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  };
  const rename = (id: string, cur: string) => {
    const name = window.prompt("Theme name", cur);
    if (name && name.trim() && name.trim() !== cur) void act(`rename-${id}`, { action: "rename", id, name }, "Renamed");
  };
  const download = async (id: string, name: string) => {
    try {
      const { theme } = await call(`/api/site/themes?id=${id}`);
      const blob = new Blob([JSON.stringify({ orchidra_theme: 1, name: theme.name, doc: theme.doc }, null, 2)], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `${name.replace(/[^A-Za-z0-9 _-]+/g, "").trim() || "theme"}.orchidra-theme.json`;
      a.click();
      URL.revokeObjectURL(a.href);
    } catch (e) {
      fail(e);
    }
  };
  const upload = async (f: File | undefined) => {
    if (!f) return;
    if (f.size > 500_000) return toast.error("That file is too large to be a theme.");
    try {
      const j = JSON.parse(await f.text());
      const doc = j?.doc ?? j;
      if (!doc || doc.v !== 2) return toast.error("That isn't an Orchidra theme file.");
      await act("upload", { action: "upload", doc, name: j?.name ?? f.name.replace(/\.orchidra-theme\.json$|\.json$/i, "") }, "Theme added to your library");
    } catch {
      toast.error("That file couldn't be read as a theme.");
    } finally {
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  if (st === undefined) return <Loader2 className="mx-auto size-5 animate-spin text-[#616161]" />;
  if (needsMigration || !st)
    return (
      <div className="max-w-3xl rounded-2xl border border-[#e3e3e3] border-amber-500/40 bg-amber-500/10 p-4 text-sm">
        Themes need a one-time database update (migration 102) before drafts can be saved. You can still edit your live theme:{" "}
        <a href="/site-editor" className="font-semibold text-primary underline">Customize</a>
      </div>
    );

  const store = st.link ? `/c/${st.link.token}` : null;
  const full = st.library.length >= st.max;

  return (
    <div className="flex max-w-5xl flex-col gap-6 text-sm">
      {/* current theme */}
      <section aria-label="Current theme" className="flex flex-wrap overflow-hidden rounded-2xl border border-[#e3e3e3] bg-white text-[#1a1a1a]">
        <div className="flex min-w-0 flex-[1_1_360px] items-end justify-center gap-3 bg-[#f1f1f1]/50 p-5">
          <div className="min-w-0 flex-1"><Thumb colors={st.live.schemes} big /></div>
          <div className="hidden h-36 w-16 flex-none overflow-hidden rounded-xl border-4 border-foreground/80 sm:block" style={{ background: `linear-gradient(160deg, ${st.live.schemes[2] ?? "#5b3df0"}, ${st.live.schemes[0] ?? "#120c20"})` }} aria-hidden />
        </div>
        <div className="flex flex-[1_1_280px] flex-col gap-3 p-5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">Current theme</span>
            <span className="text-xs text-[#616161]">{st.link?.enabled ? "Live" : "Not live yet. Turn the link on in the Catalogue link tab."}</span>
          </div>
          <h2 className="m-0 text-2xl font-semibold">{st.live.name}</h2>
          <p className="m-0 text-xs text-[#616161]">Style: {THEME_INFO[st.live.preset].name}</p>
          <div className="mt-auto flex flex-wrap gap-2">
            <Menu label={`More actions for ${st.live.name}`} items={[
              { label: "Rename", onClick: () => rename("live", st.live.name) },
              { label: "Duplicate", onClick: () => void act("dup-live", { action: "duplicate", id: "live" }, "Copy added to your library") },
              { label: "Download theme file", onClick: () => void download("live", st.live.name) },
            ]} />
            {store && st.link?.enabled && (
              <a href={store} target="_blank" rel="noopener noreferrer" className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[#d4d4d4] bg-white px-4"><Eye className="size-4" /> View store</a>
            )}
            <a href="/site-editor" className="inline-flex h-10 flex-1 items-center justify-center rounded-xl bg-primary px-5 font-semibold text-primary-foreground">Customize</a>
          </div>
        </div>
      </section>

      {/* library */}
      <section aria-label="Theme library" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="m-0 text-base font-semibold">Theme library</h2>
            <p className="m-0 text-xs text-[#616161]">Work on a theme here without changing your live store. Publish it when it&apos;s ready. ({st.library.length}/{st.max})</p>
          </div>
          <div className="relative">
            <button type="button" disabled={full} aria-expanded={addOpen} onClick={() => setAddOpen(!addOpen)} className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[#d4d4d4] bg-white px-4 font-medium disabled:opacity-50">
              Add theme <ChevronDown className="size-4" />
            </button>
            {addOpen && (
              <div role="menu" className="absolute right-0 top-11 z-20 flex w-64 flex-col rounded-xl border border-[#d4d4d4] bg-popover p-1 shadow-lg">
                {THEMES.map((t) => (
                  <button key={t} type="button" role="menuitem" onClick={() => { setAddOpen(false); void act(`create-${t}`, { action: "create", preset: t }, `${THEME_INFO[t].name} added to your library`); }} className="min-h-10 rounded-lg px-3 text-left text-sm hover:bg-[#f1f1f1]">
                    Start from {THEME_INFO[t].name}
                  </button>
                ))}
                <button type="button" role="menuitem" onClick={() => { setAddOpen(false); fileRef.current?.click(); }} className="flex min-h-10 items-center gap-2 rounded-lg px-3 text-left text-sm hover:bg-[#f1f1f1]">
                  <Upload className="size-4" /> Upload theme file
                </button>
              </div>
            )}
            <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={(e) => upload(e.target.files?.[0])} />
          </div>
        </div>
        {st.library.length === 0 ? (
          <p className="m-0 rounded-2xl border border-[#e3e3e3] border-dashed p-6 text-center text-xs text-[#616161]">No draft themes yet. Duplicate your current theme or add one to try changes safely.</p>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {st.library.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center gap-3 rounded-2xl border border-[#e3e3e3] bg-white text-[#1a1a1a] p-3">
                <Thumb colors={t.schemes} />
                <div className="min-w-0 flex-1">
                  <div className="truncate font-semibold">{t.name}</div>
                  <div className="text-xs text-[#616161]">{THEME_INFO[t.preset].name} · edited {ago(t.updated_at)}</div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Menu label={`More actions for ${t.name}`} items={[
                    ...(store && st.link?.enabled ? [{ label: "Preview", onClick: () => window.open(`${store}?theme=${t.id}`, "_blank", "noopener") }] : []),
                    { label: "Rename", onClick: () => rename(t.id, t.name) },
                    { label: "Duplicate", onClick: () => void act(`dup-${t.id}`, { action: "duplicate", id: t.id }, "Copy added") },
                    { label: "Download theme file", onClick: () => void download(t.id, t.name) },
                    { label: "Delete", danger: true, onClick: () => { if (window.confirm(`Delete "${t.name}"? This can't be undone.`)) void act(`del-${t.id}`, { action: "delete", id: t.id }, "Deleted"); } },
                  ]} />
                  <button type="button" disabled={busy === `pub-${t.id}`} onClick={() => { if (window.confirm(`Publish "${t.name}"? It replaces your live theme, which moves into the library.`)) void act(`pub-${t.id}`, { action: "publish", id: t.id }, `"${t.name}" is now your live theme`); }} className="inline-flex h-10 items-center rounded-xl border border-[#d4d4d4] bg-white px-4 font-medium">
                    {busy === `pub-${t.id}` ? <Loader2 className="size-4 animate-spin" /> : "Publish"}
                  </button>
                  <a href={`/site-editor?theme=${t.id}`} className="inline-flex h-10 items-center rounded-xl bg-[#1a1a1a] px-4 font-semibold text-white">Customize</a>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* premium: own brand, products and photos */}
      <section aria-label="Premium themes" className="flex flex-col gap-3">
        <div>
          <h2 className="m-0 text-base font-semibold">Premium themes <span className="text-sm font-normal text-[#616161]">({PREMIUM_IDS.length})</span></h2>
          <p className="m-0 text-xs text-[#616161]">Fully loaded: every section, About and Contact pages, journal, and photos made for each theme. Swap in your own products and words.</p>
        </div>
        <ul className="m-0 grid list-none grid-cols-1 gap-3 p-0 sm:grid-cols-2 lg:grid-cols-3">
          {PREMIUM_IDS.map((t) => (
            <li key={t} className="flex flex-col overflow-hidden rounded-2xl border border-[#e3e3e3] bg-white text-[#1a1a1a]">
              <a href={`/theme-demo?t=${t}`} target="_blank" rel="noopener noreferrer" className="relative block aspect-[16/10] overflow-hidden bg-[#f1f1f1]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/themes/${t}/hero.jpg`} alt={`${THEME_INFO[t].name} theme preview`} loading="lazy" className="size-full object-cover transition-transform duration-500 hover:scale-105" />
                <span className="absolute left-2 top-2 rounded-full bg-black/70 px-2 py-0.5 text-[11px] font-semibold text-white">Premium</span>
                <span className="absolute bottom-2 left-2 rounded-lg bg-white/90 px-2 py-1 text-[12px] font-semibold text-[#1a1a1a]">{PREMIUM_DEMO[t].brand}</span>
              </a>
              <div className="flex flex-1 flex-col gap-1 p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold">{THEME_INFO[t].name}</span>
                  <Thumb colors={SCHEMES[t].map((x) => x[0])} />
                </div>
                <span className="text-xs text-[#616161]">{THEME_INFO[t].industry} · {THEME_INFO[t].description}</span>
                {THEME_INFO[t].features && (
                  <ul className="m-0 mt-1 flex flex-wrap gap-1 p-0">
                    {THEME_INFO[t].features!.map((f) => <li key={f} className="list-none rounded-full bg-[#f1f1f1] px-2 py-0.5 text-[11px] text-[#616161]">{f}</li>)}
                  </ul>
                )}
                <div className="mt-auto grid grid-cols-2 gap-2 pt-2">
                  <a href={`/theme-demo?t=${t}`} target="_blank" rel="noopener noreferrer" className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-[#d4d4d4] bg-white text-sm font-medium"><Eye className="size-4" /> Preview demo</a>
                  <button type="button" disabled={full || busy === `create-${t}`} onClick={() => void act(`create-${t}`, { action: "create", preset: t }, `${THEME_INFO[t].name} added to your library`)} className="inline-flex h-10 items-center justify-center rounded-xl bg-primary text-sm font-semibold text-primary-foreground disabled:opacity-50">
                    Add to library
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      </section>

      {/* starting points */}
      <section aria-label="Free themes" className="flex flex-col gap-3">
        <h2 className="m-0 text-base font-semibold">Free themes <span className="text-sm font-normal text-[#616161]">({FREE.length})</span></h2>
        <ul className="m-0 grid list-none grid-cols-1 gap-3 p-0 sm:grid-cols-3">
          {FREE.map((t) => (
            <li key={t} className="flex flex-col overflow-hidden rounded-2xl border border-[#e3e3e3] bg-white text-[#1a1a1a]">
              <div className="p-3"><Thumb colors={SCHEMES[t].map((x) => x[0])} big /></div>
              <div className="flex flex-1 flex-col gap-1 px-3 pb-3">
                <span className="font-semibold">{THEME_INFO[t].name}</span>
                <span className="text-xs text-[#616161]">{THEME_INFO[t].industry} · {THEME_INFO[t].description}</span>
                {THEME_INFO[t].features && (
                  <ul className="m-0 mt-1 flex flex-wrap gap-1 p-0">
                    {THEME_INFO[t].features!.map((f) => <li key={f} className="list-none rounded-full bg-[#f1f1f1] px-2 py-0.5 text-[11px] text-[#616161]">{f}</li>)}
                  </ul>
                )}
                <span className="text-[11px] text-[#616161]">Comes with demo text, layout and your own photos to edit.</span>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <a href={`/theme-demo?t=${t}`} target="_blank" rel="noopener noreferrer" className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-[#d4d4d4] bg-white text-sm font-medium"><Eye className="size-4" /> Preview demo</a>
                  <button type="button" disabled={full || busy === `create-${t}`} onClick={() => void act(`create-${t}`, { action: "create", preset: t }, `${THEME_INFO[t].name} added to your library`)} className="inline-flex h-10 items-center justify-center rounded-xl bg-primary text-sm font-semibold text-primary-foreground disabled:opacity-50">
                    Add to library
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
