"use client";

// Online store › Pages, Blog posts, Navigation, Preferences and App
// embeds. All five edit one store-content document, loaded once and
// saved whole (the server cleans it and keeps the password hash).

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, ExternalLink, Loader2, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { newPage, newPost, slugify, type BlogPost, type MenuItem, type StoreContent, type StorePage } from "@/lib/site/content";
import { defaultDoc } from "@/lib/site/doc";
import { CURRENCIES, LANGUAGES, languageOf, MAX_CURRENCIES, MAX_LANGUAGES } from "@/lib/site/markets";
import { FieldControl, ImageField, type FieldCtx } from "./editor/fields";
import { SeoAutofillButton } from "./seo-autofill-button";

type Content = StoreContent & { prefs: StoreContent["prefs"] & { password_set?: boolean } };
export type ContentTab = "pages" | "blog" | "navigation" | "preferences" | "embeds" | "markets";

const input = "h-10 w-full rounded-xl border bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring";
const card = "flex flex-col gap-3 rounded-2xl border bg-card p-4 text-sm";
const btn = "inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border bg-background px-4 font-medium disabled:opacity-50";
const primary = "inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-primary px-5 font-semibold text-primary-foreground disabled:opacity-50";

async function call(url: string, method = "GET", body?: unknown) {
  const res = await fetch(url, { method, cache: "no-store", headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
  const b = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(b?.error ?? `Request failed (${res.status})`);
  return b;
}

function Label({ text, children, hint }: { text: string; children: ReactNode; hint?: string }) {
  return (
    <label className="flex flex-col gap-1.5 text-sm">
      <span className="font-medium">{text}</span>
      {children}
      {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
    </label>
  );
}
function Switch({ label, on, set }: { label: string; on: boolean; set: (v: boolean) => void }) {
  return (
    <div className="flex min-h-10 items-center justify-between gap-3">
      <span>{label}</span>
      <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={() => set(!on)} className={cn("flex h-6 w-10 flex-none items-center rounded-full p-0.5", on ? "bg-primary" : "bg-muted-foreground/40")}>
        <span className={cn("size-5 rounded-full bg-white shadow transition-transform", on && "translate-x-4")} />
      </button>
    </div>
  );
}

export function StoreContentPanel({ tab }: { tab: ContentTab }) {
  const [content, setContent] = useState<Content | null | undefined>(undefined);
  const [saved, setSaved] = useState("");
  const [link, setLink] = useState<{ token: string; enabled: boolean } | null>(null);
  const [needsMigration, setNeedsMigration] = useState(false);
  const [busy, setBusy] = useState(false);
  const [newPassword, setNewPassword] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const b = await call("/api/site/content");
      setContent(b.content);
      setSaved(JSON.stringify(b.content));
      setLink(b.link);
    } catch (e) {
      if (e instanceof Error && /migration 103/.test(e.message)) setNeedsMigration(true);
      else toast.error(e instanceof Error ? e.message : String(e));
      setContent(null);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const dirty = !!content && (JSON.stringify(content) !== saved || newPassword !== null);
  const save = async () => {
    if (!content) return;
    setBusy(true);
    try {
      const b = await call("/api/site/content", "PUT", { content, ...(newPassword !== null ? { new_password: newPassword } : {}) });
      setContent(b.content);
      setSaved(JSON.stringify(b.content));
      setNewPassword(null);
      toast.success("Saved");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  if (content === undefined) return <Loader2 className="mx-auto size-5 animate-spin text-muted-foreground" />;
  if (needsMigration || !content)
    return <p className="max-w-3xl rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm">Pages, blog and navigation need a one-time database update (migration 103) first.</p>;

  const store = link?.enabled ? `/c/${link.token}` : null;
  const set = (patch: Partial<Content>) => setContent({ ...content, ...patch });
  const bar = (
    <div className="sticky bottom-3 z-10 flex items-center justify-end gap-2 rounded-2xl border bg-card/95 p-2 shadow-sm backdrop-blur">
      <span className="mr-auto pl-2 text-xs text-muted-foreground">{dirty ? "Unsaved changes" : "All changes saved"}</span>
      {dirty && <button type="button" className={btn} onClick={() => { setContent(JSON.parse(saved)); setNewPassword(null); }}>Discard</button>}
      <button type="button" className={primary} disabled={!dirty || busy} onClick={save}>{busy && <Loader2 className="size-4 animate-spin" />} Save</button>
    </div>
  );

  return (
    <div className="flex max-w-4xl flex-col gap-4">
      {tab === "pages" && <PagesEditor content={content} set={set} store={store} />}
      {tab === "blog" && <BlogEditor content={content} set={set} store={store} />}
      {tab === "navigation" && <NavigationEditor content={content} set={set} />}
      {tab === "preferences" && <PreferencesEditor content={content} set={set} newPassword={newPassword} setNewPassword={setNewPassword} />}
      {tab === "embeds" && <EmbedsEditor content={content} set={set} />}
      {tab === "markets" && <MarketsEditor content={content} set={set} dirty={dirty} reload={load} store={store} />}
      {bar}
    </div>
  );
}

// ---------- shared rich text ----------
function useFieldCtx(): FieldCtx {
  return useMemo(() => ({ doc: defaultDoc(), collections: [], products: [], linkOptions: [] }), []);
}
function RichText({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const ctx = useFieldCtx();
  return <FieldControl field={{ type: "richtext", id: label.toLowerCase().replace(/\W+/g, "-"), label }} value={value} ctx={ctx} onChange={(v) => onChange(String(v))} />;
}
function Seo({ title, description, fallbackTitle, onTitle, onDescription }: { title: string; description: string; fallbackTitle: string; onTitle: (v: string) => void; onDescription: (v: string) => void }) {
  return (
    <details className="rounded-xl border p-3">
      <summary className="cursor-pointer text-sm font-medium">Search engine listing</summary>
      <div className="mt-3 flex flex-col gap-3">
        <div className="rounded-xl bg-muted/50 p-3 text-xs">
          <div className="text-sm text-blue-600 dark:text-blue-400">{title || fallbackTitle}</div>
          <div className="text-muted-foreground">{description || "Add a description so people know what this page is about."}</div>
        </div>
        <Label text="Page title" hint={`${title.length}/70`}><input className={input} maxLength={70} value={title} onChange={(e) => onTitle(e.target.value)} placeholder={fallbackTitle} /></Label>
        <Label text="Description" hint={`${description.length}/320`}><textarea rows={3} className={cn(input, "h-auto py-2")} maxLength={320} value={description} onChange={(e) => onDescription(e.target.value)} /></Label>
      </div>
    </details>
  );
}

// ---------- pages ----------
function PagesEditor({ content, set, store }: { content: Content; set: (p: Partial<Content>) => void; store: string | null }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const page = content.pages.find((p) => p.id === openId) ?? null;
  const upd = (patch: Partial<StorePage>) => set({ pages: content.pages.map((p) => (p.id === openId ? { ...p, ...patch, updated_at: new Date().toISOString() } : p)) });
  if (page)
    return (
      <div className={card}>
        <button type="button" onClick={() => setOpenId(null)} className="self-start text-sm text-primary">← All pages</button>
        <Label text="Title"><input className={input} value={page.title} onChange={(e) => upd({ title: e.target.value })} /></Label>
        <RichText label="Content" value={page.body} onChange={(v) => upd({ body: v })} />
        <Label text="Address" hint={store ? `${store}/pages/${page.handle || slugify(page.title)}` : undefined}>
          <input className={input} value={page.handle} placeholder={slugify(page.title)} onChange={(e) => upd({ handle: slugify(e.target.value) })} />
        </Label>
        <Switch label="Visible on your store" on={page.visible} set={(v) => upd({ visible: v })} />
        <Seo title={page.seo_title} description={page.seo_description} fallbackTitle={page.title} onTitle={(v) => upd({ seo_title: v })} onDescription={(v) => upd({ seo_description: v })} />
        <p className="m-0 text-xs text-muted-foreground">How the page looks is set by the &quot;Pages › Default page&quot; template in the theme editor. Add it to a menu in Navigation.</p>
        <button type="button" className={cn(btn, "self-start text-destructive")} onClick={() => { if (window.confirm(`Delete "${page.title}"?`)) { set({ pages: content.pages.filter((p) => p.id !== page.id) }); setOpenId(null); } }}><Trash2 className="size-4" /> Delete page</button>
      </div>
    );
  return (
    <div className={card}>
      <div className="flex items-center justify-between gap-3">
        <h2 className="m-0 text-base font-semibold">Pages</h2>
        <button type="button" className={primary} onClick={() => { const p = newPage(); set({ pages: [p, ...content.pages] }); setOpenId(p.id); }}><Plus className="size-4" /> Add page</button>
      </div>
      <p className="m-0 text-xs text-muted-foreground">Your own pages, like Shipping &amp; returns or Size guide. About us and Contact are built into the theme.</p>
      {content.pages.length === 0 ? (
        <p className="m-0 rounded-xl border border-dashed p-6 text-center text-xs text-muted-foreground">No pages yet.</p>
      ) : (
        <ul className="m-0 flex list-none flex-col divide-y rounded-xl border p-0">
          {content.pages.map((p) => (
            <li key={p.id} className="flex items-center gap-3 p-3">
              <button type="button" onClick={() => setOpenId(p.id)} className="min-w-0 flex-1 text-left">
                <div className="truncate font-medium">{p.title}</div>
                <div className="truncate text-xs text-muted-foreground">/pages/{p.handle || slugify(p.title)}</div>
              </button>
              <span className={cn("rounded-full px-2 py-0.5 text-xs", p.visible ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" : "bg-muted text-muted-foreground")}>{p.visible ? "Visible" : "Hidden"}</span>
              {store && p.handle && p.visible && <a href={`${store}/pages/${p.handle}`} target="_blank" rel="noopener noreferrer" aria-label={`View ${p.title}`} className="flex size-9 items-center justify-center rounded-lg border"><ExternalLink className="size-4" /></a>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ---------- blog ----------
function BlogEditor({ content, set, store }: { content: Content; set: (p: Partial<Content>) => void; store: string | null }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const post = content.posts.find((p) => p.id === openId) ?? null;
  const upd = (patch: Partial<BlogPost>) => set({ posts: content.posts.map((p) => (p.id === openId ? { ...p, ...patch } : p)) });
  if (post)
    return (
      <div className={card}>
        <button type="button" onClick={() => setOpenId(null)} className="self-start text-sm text-primary">← All posts</button>
        <Label text="Title"><input className={input} value={post.title} onChange={(e) => upd({ title: e.target.value })} /></Label>
        <ImageField label="Photo" value={post.image} onChange={(v) => upd({ image: v })} />
        <RichText label="Content" value={post.body} onChange={(v) => upd({ body: v })} />
        <Label text="Excerpt" hint="Shown on the blog page and in search results."><textarea rows={2} maxLength={400} className={cn(input, "h-auto py-2")} value={post.excerpt} onChange={(e) => upd({ excerpt: e.target.value })} /></Label>
        <div className="grid gap-3 sm:grid-cols-2">
          <Label text="Author"><input className={input} value={post.author} onChange={(e) => upd({ author: e.target.value })} /></Label>
          <Label text="Tags" hint="Separate with commas"><input className={input} value={post.tags.join(", ")} onChange={(e) => upd({ tags: e.target.value.split(",").map((t) => t.trim()).filter(Boolean).slice(0, 10) })} /></Label>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Switch label="Published" on={post.published} set={(v) => upd({ published: v })} />
          <Label text="Publish date"><input type="date" className={input} value={post.published_at.slice(0, 10)} onChange={(e) => e.target.value && upd({ published_at: new Date(`${e.target.value}T09:00:00`).toISOString() })} /></Label>
        </div>
        <Label text="Address" hint={store ? `${store}/blogs/news/${post.handle || slugify(post.title)}` : undefined}>
          <input className={input} value={post.handle} placeholder={slugify(post.title)} onChange={(e) => upd({ handle: slugify(e.target.value) })} />
        </Label>
        <Seo title={post.seo_title} description={post.seo_description} fallbackTitle={post.title} onTitle={(v) => upd({ seo_title: v })} onDescription={(v) => upd({ seo_description: v })} />
        <button type="button" className={cn(btn, "self-start text-destructive")} onClick={() => { if (window.confirm(`Delete "${post.title}"?`)) { set({ posts: content.posts.filter((p) => p.id !== post.id) }); setOpenId(null); } }}><Trash2 className="size-4" /> Delete post</button>
      </div>
    );
  return (
    <div className={card}>
      <div className="flex items-center justify-between gap-3">
        <h2 className="m-0 text-base font-semibold">Blog posts</h2>
        <button type="button" className={primary} onClick={() => { const p = newPost(); set({ posts: [p, ...content.posts] }); setOpenId(p.id); }}><Plus className="size-4" /> Write a post</button>
      </div>
      <p className="m-0 text-xs text-muted-foreground">Posts help buyers find you on Google: how-to guides, answers to common questions, new stock. Your blog is at /blogs/news.</p>
      {content.posts.length === 0 ? (
        <p className="m-0 rounded-xl border border-dashed p-6 text-center text-xs text-muted-foreground">No posts yet.</p>
      ) : (
        <ul className="m-0 flex list-none flex-col divide-y rounded-xl border p-0">
          {content.posts.map((p) => (
            <li key={p.id} className="flex items-center gap-3 p-3">
              <div className="size-12 flex-none rounded-lg bg-muted bg-cover bg-center" style={p.image ? { backgroundImage: `url("${p.image.replace(/"/g, "")}")` } : undefined} />
              <button type="button" onClick={() => setOpenId(p.id)} className="min-w-0 flex-1 text-left">
                <div className="truncate font-medium">{p.title}</div>
                <div className="text-xs text-muted-foreground">{new Date(p.published_at).toLocaleDateString()}</div>
              </button>
              <span className={cn("rounded-full px-2 py-0.5 text-xs", p.published ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" : "bg-muted text-muted-foreground")}>{p.published ? "Published" : "Draft"}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ---------- navigation ----------
function MenuEditor({ title, items, onChange, suggestions }: { title: string; items: MenuItem[]; onChange: (m: MenuItem[]) => void; suggestions: { value: string; label: string }[] }) {
  const move = (i: number, d: number) => {
    const next = [...items];
    const j = i + d;
    if (j < 0 || j >= next.length) return;
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  };
  return (
    <div className={card}>
      <h2 className="m-0 text-base font-semibold">{title}</h2>
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {items.map((m, i) => (
          <li key={i} className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
            <input aria-label="Label" className={cn(input, "sm:w-44")} value={m.label} maxLength={40} onChange={(e) => onChange(items.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
            <input aria-label="Link" list="nav-links" className={input} value={m.link} placeholder="/collections/all" onChange={(e) => onChange(items.map((x, j) => (j === i ? { ...x, link: e.target.value.trim() } : x)))} />
            <button type="button" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)} className="flex size-10 flex-none items-center justify-center rounded-xl border disabled:opacity-30"><ArrowUp className="size-4" /></button>
            <button type="button" aria-label="Move down" disabled={i === items.length - 1} onClick={() => move(i, 1)} className="flex size-10 flex-none items-center justify-center rounded-xl border disabled:opacity-30"><ArrowDown className="size-4" /></button>
            <button type="button" aria-label={`Remove ${m.label || "link"}`} onClick={() => onChange(items.filter((_, j) => j !== i))} className="flex size-10 flex-none items-center justify-center rounded-xl border text-destructive"><Trash2 className="size-4" /></button>
          </li>
        ))}
      </ul>
      {items.length < 20 && <button type="button" className={cn(btn, "self-start")} onClick={() => onChange([...items, { label: "", link: "" }])}><Plus className="size-4" /> Add link</button>}
      <datalist id="nav-links">{suggestions.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}</datalist>
    </div>
  );
}
function NavigationEditor({ content, set }: { content: Content; set: (p: Partial<Content>) => void }) {
  const suggestions = [
    { value: "/", label: "Home" },
    { value: "/collections/all", label: "All products" },
    { value: "/pages/about", label: "About us" },
    { value: "/pages/contact", label: "Contact" },
    { value: "/blogs/news", label: "Blog" },
    ...content.pages.map((p) => ({ value: `/pages/${p.handle || slugify(p.title)}`, label: p.title })),
  ];
  return (
    <>
      <p className="m-0 text-xs text-muted-foreground">The Main menu shows in your header; the Footer menu in the footer&apos;s Links block. Links without a label or a valid address are left out when you save.</p>
      <MenuEditor title="Main menu" items={content.menus.main} onChange={(main) => set({ menus: { ...content.menus, main } })} suggestions={suggestions} />
      <MenuEditor title="Footer menu" items={content.menus.footer} onChange={(footer) => set({ menus: { ...content.menus, footer } })} suggestions={suggestions} />
    </>
  );
}

// ---------- preferences ----------
function PreferencesEditor({ content, set, newPassword, setNewPassword }: { content: Content; set: (p: Partial<Content>) => void; newPassword: string | null; setNewPassword: (v: string | null) => void }) {
  const p = content.prefs;
  const upd = (patch: Partial<Content["prefs"]>) => set({ prefs: { ...p, ...patch } });
  return (
    <>
      <div className={card}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="m-0 text-base font-semibold">Title and meta description</h2>
          <SeoAutofillButton content={content} onFill={(c) => set({ prefs: { ...p, ...c.prefs }, seo: c.seo })} />
        </div>
        <Label text="Home page title" hint={`${p.title.length}/70. Shown in Google and the browser tab.`}><input className={input} maxLength={70} value={p.title} onChange={(e) => upd({ title: e.target.value })} /></Label>
        <Label text="Meta description" hint={`${p.description.length}/320`}><textarea rows={3} maxLength={320} className={cn(input, "h-auto py-2")} value={p.description} onChange={(e) => upd({ description: e.target.value })} /></Label>
      </div>
      <div className={card}>
        <h2 className="m-0 text-base font-semibold">Social sharing image</h2>
        <p className="m-0 text-xs text-muted-foreground">Shown when your store link is shared on WhatsApp, Facebook or LinkedIn. 1200×628 works best.</p>
        <ImageField label="Image" value={p.share_image} onChange={(v) => upd({ share_image: v })} />
      </div>
      <div className={card}>
        <h2 className="m-0 text-base font-semibold">Password protection</h2>
        <p className="m-0 text-xs text-muted-foreground">Only visitors with the password can see your store, for example while you set it up.</p>
        <Label text={p.password_set ? "Change password" : "Password"} hint={newPassword === "" ? "The password will be removed when you save." : p.password_set ? "A password is set. Leave empty to keep it." : "4 to 64 characters."}>
          <input type="password" autoComplete="new-password" className={input} value={newPassword ?? ""} onChange={(e) => setNewPassword(e.target.value || null)} />
        </Label>
        {p.password_set && newPassword === null && <button type="button" className={cn(btn, "self-start")} onClick={() => { setNewPassword(""); upd({ password_on: false }); }}>Remove password</button>}
        <Switch label="Require the password to see the store" on={p.password_on} set={(v) => upd({ password_on: v })} />
        {p.password_on && !p.password_set && !newPassword && <p className="m-0 text-xs text-amber-600">Set a password first, or this stays off.</p>}
        <Label text="Message on the password page"><input className={input} maxLength={200} value={p.password_message} onChange={(e) => upd({ password_message: e.target.value })} /></Label>
      </div>
      <div className={card}>
        <h2 className="m-0 text-base font-semibold">Tracking and verification</h2>
        <Label text="Google Analytics 4 measurement ID" hint="Looks like G-ABC123XYZ. Leave empty to turn off."><input className={input} value={p.ga4} placeholder="G-…" onChange={(e) => upd({ ga4: e.target.value.trim().toUpperCase() })} /></Label>
        <Label text="Meta (Facebook) Pixel ID" hint="Numbers only, from Meta Events Manager."><input className={input} inputMode="numeric" value={p.meta_pixel} onChange={(e) => upd({ meta_pixel: e.target.value.replace(/\D/g, "") })} /></Label>
        <Label text="Google Search Console verification code" hint="Only the code from the HTML tag option, not the whole tag."><input className={input} value={p.google_verify} onChange={(e) => upd({ google_verify: e.target.value.trim() })} /></Label>
      </div>
    </>
  );
}

// ---------- app embeds ----------
function EmbedsEditor({ content, set }: { content: Content; set: (p: Partial<Content>) => void }) {
  const w = content.embeds.whatsapp;
  const upd = (patch: Partial<typeof w>) => set({ embeds: { ...content.embeds, whatsapp: { ...w, ...patch } } });
  return (
    <>
      <div className={card}>
        <div className="flex items-center justify-between gap-3"><h2 className="m-0 text-base font-semibold">WhatsApp chat button</h2></div>
        <p className="m-0 text-xs text-muted-foreground">A floating button on every page that opens a WhatsApp chat with you. It uses the number in the Catalogue link tab.</p>
        <Switch label="Show the button" on={w.on} set={(v) => upd({ on: v })} />
        <div className="grid gap-3 sm:grid-cols-2">
          <Label text="Button text" hint="Leave empty for just the icon."><input className={input} maxLength={40} value={w.label} onChange={(e) => upd({ label: e.target.value })} /></Label>
          <Label text="Position">
            <select className={input} value={w.position} onChange={(e) => upd({ position: e.target.value === "Left" ? "Left" : "Right" })}><option>Right</option><option>Left</option></select>
          </Label>
        </div>
        <Label text="First message" hint="Typed for the buyer when the chat opens."><input className={input} maxLength={200} value={w.message} onChange={(e) => upd({ message: e.target.value })} /></Label>
      </div>
      <p className="m-0 text-xs text-muted-foreground">Google Analytics and Meta Pixel are in Preferences. The website chat widget for other sites is in the Website chat tab.</p>
    </>
  );
}

// ---------- languages & currencies ----------
function MarketsEditor({ content, set, dirty, reload, store }: { content: Content; set: (p: Partial<Content>) => void; dirty: boolean; reload: () => Promise<void>; store: string | null }) {
  const m = content.markets;
  const upd = (patch: Partial<Content["markets"]>) => set({ markets: { ...m, ...patch } });
  const [addLang, setAddLang] = useState("");
  const [addCur, setAddCur] = useState("");
  const [busy, setBusy] = useState<{ lang: string; done: number; total: number } | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [ratesBusy, setRatesBusy] = useState(false);

  const translate = async (code: string, redo: boolean) => {
    if (dirty) return toast.error("Save your changes first.");
    if (redo && !window.confirm(`Translate everything into ${languageOf(code)?.name} again? Your own corrections for this language will be replaced.`)) return;
    setBusy({ lang: code, done: 0, total: 0 });
    try {
      let first = true;
      for (let i = 0; i < 60; i++) {
        const b = await call("/api/site/translate", "POST", { lang: code, redo: redo && first });
        first = false;
        setBusy({ lang: code, done: b.total - b.remaining, total: b.total });
        if (!b.remaining || !b.done) break;
      }
      await reload();
      toast.success(`${languageOf(code)?.name} is ready`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
      await reload();
    } finally {
      setBusy(null);
    }
  };

  const fetchRates = async (list = m.currencies) => {
    setRatesBusy(true);
    try {
      const b = await call("/api/site/rates");
      upd({ currencies: list.map((c) => (typeof b.rates?.[c.code] === "number" ? { ...c, rate: Math.round(b.rates[c.code] * 10000) / 10000 } : c)) });
      toast.success("Rates updated. Save to use them.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setRatesBusy(false);
    }
  };

  const map = editing ? (m.translations[editing] ?? {}) : {};
  const rows = Object.entries(map).filter(([k, v]) => !query || (k + " " + v).toLowerCase().includes(query.toLowerCase()));

  return (
    <>
      <div className={card}>
        <h2 className="m-0 text-base font-semibold">Languages</h2>
        <p className="m-0 text-xs text-muted-foreground">English is your main language. Turn on others and AI translates every word buyers see: your theme, pages, blog, menus and products. Buyers pick their language at the top of your store. Translate again after you change text, so new words are covered.</p>
        {m.languages.length === 0 && <p className="m-0 rounded-xl border border-dashed p-4 text-center text-xs text-muted-foreground">Only English so far.</p>}
        <ul className="m-0 flex list-none flex-col divide-y rounded-xl border p-0">
          {m.languages.map((code) => {
            const l = languageOf(code)!;
            const count = Object.keys(m.translations[code] ?? {}).length;
            const running = busy?.lang === code;
            return (
              <li key={code} className="flex flex-wrap items-center gap-2 p-3">
                <div className="min-w-0 flex-1">
                  <div className="font-medium">{l.name} <span className="text-muted-foreground">· {l.native}</span></div>
                  <div className="text-xs text-muted-foreground">
                    {running ? `Translating… ${busy!.total ? `${busy!.done} of ${busy!.total}` : ""}` : count ? `${count} texts translated` : "Not translated yet"}
                  </div>
                </div>
                <button type="button" className={btn} disabled={!!busy} onClick={() => void translate(code, false)}>{running && <Loader2 className="size-4 animate-spin" />} {count ? "Translate new text" : "Translate with AI"}</button>
                {count > 0 && <button type="button" className={btn} disabled={!!busy} onClick={() => { setEditing(editing === code ? null : code); setQuery(""); }}>{editing === code ? "Close" : "Edit"}</button>}
                {count > 0 && <button type="button" className={btn} disabled={!!busy} onClick={() => void translate(code, true)}>Redo all</button>}
                {store && count > 0 && <a href={`${store}?lang=${code}`} target="_blank" rel="noopener noreferrer" aria-label={`View store in ${l.name}`} className="flex size-10 items-center justify-center rounded-xl border"><ExternalLink className="size-4" /></a>}
                <button type="button" aria-label={`Remove ${l.name}`} disabled={!!busy} onClick={() => { if (window.confirm(`Remove ${l.name}? Its translations are deleted when you save.`)) { const { [code]: _gone, ...rest } = m.translations; void _gone; upd({ languages: m.languages.filter((c) => c !== code), translations: rest }); if (editing === code) setEditing(null); } }} className="flex size-10 items-center justify-center rounded-xl border text-destructive"><Trash2 className="size-4" /></button>
              </li>
            );
          })}
        </ul>
        {m.languages.length < MAX_LANGUAGES && (
          <div className="flex gap-2">
            <select aria-label="Add a language" className={input} value={addLang} onChange={(e) => setAddLang(e.target.value)}>
              <option value="">Add a language…</option>
              {LANGUAGES.filter((l) => !m.languages.includes(l.code)).map((l) => <option key={l.code} value={l.code}>{l.name} ({l.native})</option>)}
            </select>
            <button type="button" className={btn} disabled={!addLang} onClick={() => { upd({ languages: [...m.languages, addLang] }); setAddLang(""); }}><Plus className="size-4" /> Add</button>
          </div>
        )}
        {dirty && m.languages.some((c) => !Object.keys(m.translations[c] ?? {}).length) && <p className="m-0 text-xs text-amber-600">Save, then click Translate with AI.</p>}
      </div>

      {editing && (
        <div className={card}>
          <div className="flex items-center justify-between gap-3">
            <h2 className="m-0 text-base font-semibold">{languageOf(editing)?.name} translations</h2>
            <span className="text-xs text-muted-foreground">{rows.length} shown</span>
          </div>
          <input className={input} placeholder="Search" value={query} onChange={(e) => setQuery(e.target.value)} />
          <ul className="m-0 flex max-h-[60vh] list-none flex-col gap-3 overflow-y-auto p-0">
            {rows.slice(0, 200).map(([k, v]) => (
              <li key={k} className="flex flex-col gap-1">
                <span className="whitespace-pre-line text-xs text-muted-foreground">{k.length > 300 ? k.slice(0, 300) + "…" : k}</span>
                <textarea
                  rows={Math.min(6, Math.max(1, Math.ceil(v.length / 70)))}
                  className={cn(input, "h-auto py-2")}
                  dir={languageOf(editing)?.rtl ? "rtl" : undefined}
                  value={v}
                  onChange={(e) => upd({ translations: { ...m.translations, [editing]: { ...map, [k]: e.target.value } } })}
                />
              </li>
            ))}
          </ul>
          {rows.length > 200 && <p className="m-0 text-xs text-muted-foreground">Showing the first 200. Search to find others.</p>}
        </div>
      )}

      <div className={card}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="m-0 text-base font-semibold">Currencies</h2>
          {m.currencies.length > 0 && <button type="button" className={btn} disabled={ratesBusy} onClick={() => void fetchRates()}>{ratesBusy && <Loader2 className="size-4 animate-spin" />} Get today&apos;s rates</button>}
        </div>
        <p className="m-0 text-xs text-muted-foreground">Your prices stay in US dollars. Buyers can switch to see an approximate price in their currency (shown with ≈); orders, WhatsApp messages and invoices stay in US dollars. Some card payment services charge the buyer in the currency they picked, at these rates, so keep them up to date.</p>
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {m.currencies.map((c, i) => (
            <li key={c.code} className="flex items-center gap-2">
              <span className="w-28 text-sm">1 USD =</span>
              <input type="number" min={0} step="any" aria-label={`${c.code} per US dollar`} className={input} value={c.rate} onChange={(e) => upd({ currencies: m.currencies.map((x, j) => (j === i ? { ...x, rate: Number(e.target.value) } : x)) })} />
              <span className="w-14 text-sm font-medium">{c.code}</span>
              <button type="button" aria-label={`Remove ${c.code}`} onClick={() => upd({ currencies: m.currencies.filter((_, j) => j !== i) })} className="flex size-10 flex-none items-center justify-center rounded-xl border text-destructive"><Trash2 className="size-4" /></button>
            </li>
          ))}
        </ul>
        {m.currencies.length < MAX_CURRENCIES && (
          <div className="flex gap-2">
            <select aria-label="Add a currency" className={input} value={addCur} onChange={(e) => setAddCur(e.target.value)}>
              <option value="">Add a currency…</option>
              {CURRENCIES.filter((c) => !m.currencies.some((x) => x.code === c)).map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <button type="button" className={btn} disabled={!addCur || ratesBusy} onClick={() => { const list = [...m.currencies, { code: addCur, rate: 1 }]; upd({ currencies: list }); setAddCur(""); void fetchRates(list); }}><Plus className="size-4" /> Add</button>
          </div>
        )}
        {m.currencies.some((c) => c.rate === 1) && <p className="m-0 text-xs text-amber-600">A rate of 1 means it isn&apos;t set. Type the rate or click Get today&apos;s rates; until then buyers won&apos;t see that currency.</p>}
      </div>
    </>
  );
}
