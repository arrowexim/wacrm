"use client";

// OrchidBird theme editor (Shopify-style): pick a page template, arrange
// sections and blocks in the tree (drag and drop), edit settings on the
// right, see the store update live in the middle. Save writes the whole
// website document; undo/redo keep the last 100 changes.

import Link from "next/link";
import { useCallback, useEffect, useMemo, useReducer, useState, type DragEvent, type ReactNode } from "react";
import {
  ArrowLeft, ChevronDown, ChevronRight, Copy, Eye, EyeOff, GripVertical, LayoutTemplate, Loader2, Monitor, Palette,
  PlusCircle, Redo2, Search, Smartphone, Sparkles, Trash2, Undo2, X, ArrowUp, ArrowDown, ExternalLink,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { BODY_FONTS, BUTTON_SHAPES, CARD_RATIOS, CARD_STYLES, defaultTheme, HEADING_FONTS, PAGE_WIDTHS, SCALES, SOCIAL_LABELS, SOCIALS, SPACINGS, type Scheme, type Section, type SiteDoc } from "@/lib/site/doc";
import { THEME_INFO, THEMES } from "@/lib/site/config";
import { SCHEMES } from "@/lib/site/doc";
import { addableSections, SECTIONS, TEMPLATE_IDS, TEMPLATE_LABELS, type GroupId, type TemplateId } from "@/lib/site/schema";
import * as E from "@/lib/site/edit";
import type { StoreData } from "@/lib/site/data";
import { Storefront } from "../storefront";
import { FieldControl, ImageField, type FieldCtx } from "./fields";
import { AiPanel } from "./ai-panel";

type Sel = { section: string; block?: string } | null;
type Panel = "sections" | "theme" | "ai";
type Drag = { kind: "section"; id: string; group: GroupId } | { kind: "block"; section: string; id: string } | null;

interface History {
  doc: SiteDoc | null;
  past: SiteDoc[];
  future: SiteDoc[];
  key: string | null;
}
type HAction = { t: "load"; doc: SiteDoc } | { t: "apply"; doc: SiteDoc; key?: string } | { t: "undo" } | { t: "redo" };
/** Undo history; typing into one field counts as one undo step. */
function history(h: History, a: HAction): History {
  switch (a.t) {
    case "load":
      return { doc: a.doc, past: [], future: [], key: null };
    case "apply": {
      if (!h.doc || a.doc === h.doc) return h;
      const same = !!a.key && a.key === h.key;
      return { doc: a.doc, past: same ? h.past : [...h.past.slice(-99), h.doc], future: [], key: a.key ?? null };
    }
    case "undo":
      if (!h.doc || !h.past.length) return h;
      return { doc: h.past[h.past.length - 1], past: h.past.slice(0, -1), future: [h.doc, ...h.future], key: null };
    case "redo":
      if (!h.doc || !h.future.length) return h;
      return { doc: h.future[0], past: [...h.past, h.doc], future: h.future.slice(1), key: null };
  }
}

async function call(url: string, method = "GET", body?: unknown) {
  const res = await fetch(url, { method, cache: "no-store", headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
  const b = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(b?.error ?? `Request failed (${res.status})`);
  return b;
}

const iconBtn = "flex size-9 items-center justify-center rounded-lg text-[#303030] hover:bg-[#f1f1f1] disabled:opacity-35 disabled:hover:bg-transparent";
const GROUP_TITLE: Record<GroupId, string> = { header: "Header", template: "Template", footer: "Footer" };

export function ThemeEditor({ themeId = null }: { themeId?: string | null }) {
  const [hist, dispatch] = useReducer(history, { doc: null, past: [], future: [], key: null });
  const { doc, past, future } = hist;
  const [store, setStore] = useState<StoreData | null>(null);
  const [link, setLink] = useState<{ token: string; enabled: boolean } | null>(null);
  const [saved, setSaved] = useState("");
  const [template, setTemplate] = useState<TemplateId>("home");
  const [productId, setProductId] = useState<string | null>(null);
  const [sel, setSel] = useState<Sel>(null);
  // Phones show one pane at a time: sections, the preview or the settings.
  const [pane, setPane] = useState<"sections" | "preview" | "settings">("preview");
  const [panel, setPanel] = useState<Panel>("sections");
  const [phone, setPhone] = useState(false);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [adding, setAdding] = useState<{ group: GroupId; after?: string | null } | null>(null);
  const [addingBlock, setAddingBlock] = useState<string | null>(null);
  const [pageMenu, setPageMenu] = useState(false);
  const [pageQuery, setPageQuery] = useState("");
  const [saving, setSaving] = useState(false);
  const [drag, setDrag] = useState<Drag>(null);
  const [openGroup, setOpenGroup] = useState<string | null>("style");
  const [dropAt, setDropAt] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([call("/api/catalogue"), call("/api/catalogue/preview"), themeId ? call(`/api/site/themes?id=${themeId}`) : Promise.resolve(null)])
      .then(([c, p, t]) => {
        const d = (t?.theme?.doc ?? c.link?.site) as SiteDoc;
        dispatch({ t: "load", doc: d ?? (p.data as StoreData).doc });
        setSaved(JSON.stringify(d ?? (p.data as StoreData).doc));
        setStore(p.data);
        setLink(c.link ? { token: c.link.token, enabled: c.link.enabled } : null);
        if (c.siteReady === false) toast.warning("Website settings need a one-time database update before they can be saved.");
      })
      .catch((e) => toast.error(e instanceof Error ? e.message : String(e)));
  }, [themeId]);

  const dirty = !!doc && JSON.stringify(doc) !== saved;
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (dirty) e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const apply = useCallback((next: SiteDoc, key?: string) => dispatch({ t: "apply", doc: next, key }), []);
  const undo = useCallback(() => dispatch({ t: "undo" }), []);
  const redo = useCallback(() => dispatch({ t: "redo" }), []);

  const save = useCallback(async () => {
    if (!doc) return;
    setSaving(true);
    try {
      if (!link) {
        await call("/api/catalogue", "POST");
        const c = await call("/api/catalogue");
        setLink(c.link ? { token: c.link.token, enabled: c.link.enabled } : null);
      }
      if (themeId) await call("/api/site/themes", "POST", { action: "save", id: themeId, doc });
      else await call("/api/catalogue", "PATCH", { site: doc });
      setSaved(JSON.stringify(doc));
      toast.success("Saved");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  }, [doc, link, themeId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (!mod) return;
      const typing = (e.target as HTMLElement)?.closest("input, textarea, [contenteditable]");
      if (e.key.toLowerCase() === "s") {
        e.preventDefault();
        void save();
      } else if (!typing && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if (!typing && e.key.toLowerCase() === "y") {
        e.preventDefault();
        redo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [save, undo, redo]);

  // Scroll the preview to the selected section.
  useEffect(() => {
    if (sel?.section) document.getElementById(`s-${sel.section}`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [sel?.section]);

  const product = useMemo(() => (store ? store.products.find((p) => p.id === productId) ?? store.products[0] : undefined), [store, productId]);
  const fieldCtx: FieldCtx | null = useMemo(() => {
    if (!doc || !store) return null;
    return {
      doc,
      collections: store.collections,
      products: store.products.slice(0, 300).map((p) => ({ id: p.id, name: p.name })),
      linkOptions: [
        { value: "/", label: "Home" },
        { value: "/collections/all", label: "All products" },
        ...store.collections.map((c) => ({ value: `/collections/${c.handle}`, label: c.name })),
        { value: "/pages/about", label: "About us" },
        { value: "/pages/contact", label: "Contact" },
        { value: "/blogs/news", label: "Blog" },
        ...store.content.pages.map((p) => ({ value: `/pages/${p.handle}`, label: p.title })),
        { value: "#prices", label: "Price list (same page)" },
        { value: "#faq", label: "FAQ (same page)" },
      ],
    };
  }, [doc, store]);

  if (!doc || !store || !fieldCtx) {
    return <div className="flex h-dvh items-center justify-center bg-[#f1f1f1]"><Loader2 className="size-6 animate-spin text-[#616161]" /></div>;
  }

  const found = sel ? E.findSection(doc, template, sel.section) : null;
  const selSection = found?.section ?? null;
  const selBlock = selSection && sel?.block ? selSection.blocks.find((b) => b.id === sel.block) ?? null : null;

  const pick = (section: string, block?: string) => {
    setSel({ section, block });
    setPane("settings");
    setPanel("sections");
    setAdding(null);
    setAddingBlock(null);
    if (block) setOpen((o) => ({ ...o, [section]: true }));
  };
  const switchTemplate = (t: TemplateId) => {
    setTemplate(t);
    setSel(null);
    setPageMenu(false);
    setPageQuery("");
  };

  // ---------- drag and drop ----------
  const onDragStart = (d: Drag) => (e: DragEvent) => {
    setDrag(d);
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", d?.id ?? "");
  };
  const onDragEnd = () => {
    setDrag(null);
    setDropAt(null);
  };
  const dropSection = (group: GroupId, index: number) => (e: DragEvent) => {
    e.preventDefault();
    if (drag?.kind === "section" && drag.group === group) {
      const list = E.listOf(doc, group, template);
      const from = list.findIndex((s) => s.id === drag.id);
      apply(E.moveSection(doc, template, drag.id, from < index ? index - 1 : index));
    }
    onDragEnd();
  };
  const dropBlock = (sectionId: string, index: number) => (e: DragEvent) => {
    e.preventDefault();
    if (drag?.kind === "block" && drag.section === sectionId) {
      const s = E.findSection(doc, template, sectionId)!.section;
      const from = s.blocks.findIndex((b) => b.id === drag.id);
      apply(E.moveBlock(doc, template, sectionId, drag.id, from < index ? index - 1 : index));
    }
    onDragEnd();
  };
  const dropLine = (key: string, ok: boolean, onDrop: (e: DragEvent) => void) => (
    <div
      onDragOver={(e) => {
        if (!ok) return;
        e.preventDefault();
        setDropAt(key);
      }}
      onDragLeave={() => setDropAt((k) => (k === key ? null : k))}
      onDrop={onDrop}
      className={cn("h-1.5 rounded-full transition-colors", dropAt === key && ok ? "bg-[#5b3df0]" : "bg-transparent")}
    />
  );

  // ---------- section actions ----------
  const sectionActions = (id: string): ReactNode => {
    const f = E.findSection(doc, template, id);
    if (!f) return null;
    const def = SECTIONS[f.section.type];
    const list = E.listOf(doc, f.group, template);
    return (
      <div role="toolbar" aria-label="Section actions" className="flex items-center gap-0.5 rounded-xl bg-white p-1 text-[#1a1a1a] shadow-[0_6px_20px_rgba(0,0,0,.22)]">
        <button type="button" className={iconBtn} aria-label="Move up" disabled={f.index === 0} onClick={() => apply(E.moveSection(doc, template, id, f.index - 1))}><ArrowUp className="size-4" /></button>
        <button type="button" className={iconBtn} aria-label="Move down" disabled={f.index === list.length - 1} onClick={() => apply(E.moveSection(doc, template, id, f.index + 1))}><ArrowDown className="size-4" /></button>
        {!def.single && (
          <button type="button" className={iconBtn} aria-label="Duplicate section" onClick={() => { const r = E.duplicateSection(doc, template, id); if (r.id) { apply(r.doc); pick(r.id); } }}><Copy className="size-4" /></button>
        )}
        {!def.required && (
          <>
            <button type="button" className={iconBtn} aria-label="Hide section" onClick={() => apply(E.setSectionOn(doc, template, id, false))}><EyeOff className="size-4" /></button>
            <button type="button" className={cn(iconBtn, "text-[#c70a24]")} aria-label="Remove section" onClick={() => { apply(E.removeSection(doc, template, id)); setSel(null); }}><Trash2 className="size-4" /></button>
          </>
        )}
      </div>
    );
  };

  // ---------- tree ----------
  const sectionRow = (s: Section, group: GroupId, index: number) => {
    const def = SECTIONS[s.type];
    const hasBlocks = !!def.blocks && Object.keys(def.blocks).length > 0;
    const isOpen = !!open[s.id];
    const active = sel?.section === s.id && !sel.block;
    const types = E.blockTypesFor(s);
    return (
      <li key={s.id}>
        {dropLine(`${group}:${index}`, drag?.kind === "section" && drag.group === group, dropSection(group, index))}
        <div
          draggable
          onDragStart={onDragStart({ kind: "section", id: s.id, group })}
          onDragEnd={onDragEnd}
          className={cn("group flex min-h-9 items-center gap-0.5 rounded-lg pr-1", active ? "bg-[#5b3df0] text-white" : "hover:bg-[#f1f1f1]", !s.on && "opacity-50")}
        >
          <span aria-hidden className={cn("flex w-4 cursor-grab justify-center opacity-0 group-hover:opacity-60", active && "opacity-60")}><GripVertical className="size-3.5" /></span>
          {hasBlocks ? (
            <button type="button" aria-label={isOpen ? `Collapse ${def.name}` : `Expand ${def.name}`} aria-expanded={isOpen} onClick={() => setOpen((o) => ({ ...o, [s.id]: !isOpen }))} className="flex size-6 items-center justify-center">
              {isOpen ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
            </button>
          ) : (
            <span className="w-6" />
          )}
          <button type="button" onClick={() => pick(s.id)} className="min-h-9 flex-1 truncate text-left text-[13px]">{def.name}</button>
          {!def.required && (
            <button type="button" aria-label={s.on ? `Hide ${def.name}` : `Show ${def.name}`} onClick={() => apply(E.setSectionOn(doc, template, s.id, !s.on))} className={cn("flex size-7 items-center justify-center rounded-md opacity-0 group-hover:opacity-100 focus:opacity-100", !s.on && "opacity-100")}>
              {s.on ? <Eye className="size-3.5" /> : <EyeOff className="size-3.5" />}
            </button>
          )}
        </div>
        {isOpen && hasBlocks && (
          <ul className="ml-6 flex flex-col">
            {s.blocks.map((b, bi) => {
              const bActive = sel?.section === s.id && sel.block === b.id;
              return (
                <li key={b.id}>
                  {dropLine(`${s.id}:${bi}`, drag?.kind === "block" && drag.section === s.id, dropBlock(s.id, bi))}
                  <div
                    draggable
                    onDragStart={onDragStart({ kind: "block", section: s.id, id: b.id })}
                    onDragEnd={onDragEnd}
                    className={cn("group flex min-h-8 items-center gap-1 rounded-lg pr-1", bActive ? "bg-[#5b3df0] text-white" : "hover:bg-[#f1f1f1]", !b.on && "opacity-50")}
                  >
                    <span aria-hidden className="flex w-4 cursor-grab justify-center opacity-0 group-hover:opacity-60"><GripVertical className="size-3.5" /></span>
                    <button type="button" onClick={() => pick(s.id, b.id)} className="min-h-8 flex-1 truncate text-left text-[12.5px]">{E.blockLabel(s, b)}</button>
                    <button type="button" aria-label={b.on ? "Hide block" : "Show block"} onClick={() => apply(E.setBlockOn(doc, template, s.id, b.id, !b.on))} className={cn("flex size-7 items-center justify-center rounded-md opacity-0 group-hover:opacity-100 focus:opacity-100", !b.on && "opacity-100")}>
                      {b.on ? <Eye className="size-3.5" /> : <EyeOff className="size-3.5" />}
                    </button>
                  </div>
                </li>
              );
            })}
            <li>{dropLine(`${s.id}:${s.blocks.length}`, drag?.kind === "block" && drag.section === s.id, dropBlock(s.id, s.blocks.length))}</li>
            <li className="relative">
              <button type="button" onClick={() => setAddingBlock(addingBlock === s.id ? null : s.id)} className="flex min-h-8 items-center gap-1.5 pl-5 text-[12.5px] font-medium text-[#5b3df0]"><PlusCircle className="size-4" /> Add block</button>
              {addingBlock === s.id && (
                <div className="absolute left-4 top-9 z-20 flex w-52 flex-col rounded-xl bg-white p-1.5 shadow-[0_10px_30px_rgba(0,0,0,.18)]">
                  {types.map((t) => (
                    <button key={t.type} type="button" disabled={t.full} onClick={() => { const r = E.addBlock(doc, template, s.id, t.type); if (r.id) { apply(r.doc); pick(s.id, r.id); } setAddingBlock(null); }} className="min-h-9 rounded-lg px-2.5 text-left text-[13px] hover:bg-[#f1f1f1] disabled:opacity-40">
                      {t.name}{t.full ? " (limit reached)" : ""}
                    </button>
                  ))}
                </div>
              )}
            </li>
          </ul>
        )}
      </li>
    );
  };

  const groupBlock = (group: GroupId) => {
    const list = E.listOf(doc, group, template);
    const options = addableSections(group, template).filter((t) => E.canAddSection(doc, group, template, t));
    return (
      <div key={group} className="border-b border-[#ebebeb] py-2 last:border-0">
        <h3 className="m-0 px-2 py-1.5 text-[13px] font-semibold">{GROUP_TITLE[group]}</h3>
        <ul className="m-0 flex list-none flex-col p-0">
          {list.map((s, i) => sectionRow(s, group, i))}
          <li>{dropLine(`${group}:${list.length}`, drag?.kind === "section" && drag.group === group, dropSection(group, list.length))}</li>
        </ul>
        {options.length > 0 && (
          <div className="relative">
            <button type="button" onClick={() => setAdding(adding?.group === group ? null : { group, after: group === "template" && found?.group === "template" ? sel?.section : null })} className="flex min-h-9 items-center gap-1.5 px-2 text-[13px] font-medium text-[#5b3df0]">
              <PlusCircle className="size-4" /> Add section
            </button>
            {adding?.group === group && (
              <div className="absolute inset-x-1 top-10 z-20 flex max-h-[60vh] flex-col overflow-y-auto rounded-xl bg-white p-1.5 shadow-[0_10px_30px_rgba(0,0,0,.18)]">
                {options.map((t) => (
                  <button key={t} type="button" onClick={() => { const r = E.addSection(doc, group, template, t, adding.after); if (r.id) { apply(r.doc); pick(r.id); setOpen((o) => ({ ...o, [r.id!]: true })); } setAdding(null); }} className="flex flex-col items-start rounded-lg px-2.5 py-2 text-left hover:bg-[#f1f1f1]">
                    <span className="text-[13px] font-medium">{SECTIONS[t].name}</span>
                    <span className="text-xs text-[#616161]">{SECTIONS[t].description}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  // ---------- theme settings panel ----------
  const setTheme = (patch: Partial<SiteDoc["theme"]>, key?: string) => apply({ ...doc, theme: { ...doc.theme, ...patch } }, key);
  const setStoreInfo = (k: keyof SiteDoc["store"], v: string) => apply({ ...doc, store: { ...doc.store, [k]: v } }, `store-${k}`);
  const seg = <T extends string>(label: string, opts: readonly T[], cur: T, set: (v: T) => void) => (
    <div className="flex flex-col gap-1.5 text-[13px]">
      <span>{label}</span>
      <div role="group" aria-label={label} className="flex gap-0.5 rounded-lg bg-[#ebebeb] p-0.5">
        {opts.map((o) => (
          <button key={o} type="button" aria-pressed={cur === o} onClick={() => set(o)} className={cn("min-h-8 flex-1 rounded-md px-1.5 text-xs", cur === o ? "bg-white font-semibold shadow-sm" : "text-[#4a4a4a]")}>{o}</button>
        ))}
      </div>
    </div>
  );
  const toggle = (label: string, on: boolean, set: (v: boolean) => void) => (
    <div className="flex min-h-9 items-center justify-between gap-3 text-[13px]">
      <span>{label}</span>
      <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={() => set(!on)} className={cn("flex h-6 w-10 flex-none items-center rounded-full p-0.5", on ? "bg-[#1a1a1a]" : "bg-[#c9c9c9]")}>
        <span className={cn("size-5 rounded-full bg-white shadow transition-transform", on && "translate-x-4")} />
      </button>
    </div>
  );
  const group = (id: string, title: string, body: ReactNode) => (
    <details key={id} open={openGroup === id} className="border-b border-[#ebebeb]">
      <summary onClick={(e) => { e.preventDefault(); setOpenGroup(openGroup === id ? null : id); }} className="flex min-h-11 cursor-pointer list-none items-center justify-between px-3 text-[13px] font-semibold">
        {title} {openGroup === id ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
      </summary>
      <div className="flex flex-col gap-3.5 px-3 pb-4">{body}</div>
    </details>
  );
  const SCHEME_PARTS = ["Background", "Text", "Button", "Button text", "Cards"];
  const setSchemeColor = (si: number, ci: number, v: string) => {
    const schemes = doc.theme.schemes.map((x) => [...x] as Scheme);
    schemes[si][ci] = v;
    setTheme({ schemes }, `scheme-${si}-${ci}`);
  };
  const themePanel = (
    <div className="flex flex-col">
      <h2 className="m-0 px-3 pb-2 pt-3 text-[15px] font-semibold">Theme settings</h2>
      {group("style", "Theme style", (
        <>
          {THEMES.map((t) => (
            <button key={t} type="button" aria-pressed={doc.theme.preset === t} onClick={() => { const d = defaultTheme(t); setTheme({ preset: t, schemes: d.schemes, buttons: d.buttons, heading_font: d.heading_font, body_font: d.body_font, heading_scale: d.heading_scale, body_size: d.body_size, width: d.width, spacing: d.spacing, card_ratio: d.card_ratio, card_style: d.card_style }); }} className={cn("flex items-center gap-3 rounded-xl border-2 p-2 text-left", doc.theme.preset === t ? "border-[#5b3df0]" : "border-[#e3e3e3]")}>
              <span className="flex h-10 w-14 flex-none overflow-hidden rounded-md border border-black/10">
                {SCHEMES[t].slice(0, 3).map((c, i) => <span key={i} className="flex-1" style={{ background: c[0] }} />)}
              </span>
              <span className="flex flex-col"><span className="text-[13px] font-semibold">{THEME_INFO[t].name}</span><span className="text-xs text-[#616161]">{THEME_INFO[t].description}</span></span>
            </button>
          ))}
          <p className="m-0 text-xs text-[#616161]">Changing style resets colours, fonts and spacing to that style. Your sections and words stay. For the style&apos;s demo layout, add it from Themes instead.</p>
        </>
      ))}
      {group("logo", "Logo & favicon", (
        <>
          <p className="m-0 text-xs text-[#616161]">The logo is set on the Header section. The favicon is the small icon in the browser tab.</p>
          <ImageField label="Favicon (square, 32×32 or larger)" value={doc.theme.favicon} onChange={(v) => setTheme({ favicon: v })} />
        </>
      ))}
      {group("colors", "Colors", (
        <>
          <p className="m-0 text-xs text-[#616161]">Each section uses one of these schemes. Change a colour here and every section using that scheme changes.</p>
          {doc.theme.schemes.map((sc, si) => (
            <fieldset key={si} className="m-0 flex flex-col gap-1.5 rounded-xl border border-[#e3e3e3] p-2.5">
              <legend className="px-1 text-xs font-semibold">Scheme {si + 1}</legend>
              <div className="mb-1 flex h-9 items-center justify-center gap-2 rounded-lg text-xs font-semibold" style={{ background: sc[0], color: sc[1] }}>Aa <span className="rounded-full px-2 py-0.5" style={{ background: sc[2], color: sc[3] }}>Button</span></div>
              {SCHEME_PARTS.map((part, ci) => (
                <label key={ci} className="flex items-center justify-between gap-2 text-xs">
                  {part}
                  <span className="flex items-center gap-1.5">
                    <input type="color" value={sc[ci]} onChange={(e) => setSchemeColor(si, ci, e.target.value)} className="h-7 w-9 cursor-pointer rounded border border-[#d4d4d4] bg-white p-0.5" aria-label={`Scheme ${si + 1} ${part}`} />
                    <span className="w-16 font-mono text-[11px] text-[#616161]">{sc[ci]}</span>
                  </span>
                </label>
              ))}
            </fieldset>
          ))}
          <button type="button" onClick={() => setTheme({ schemes: SCHEMES[doc.theme.preset].map((x) => [...x] as Scheme) })} className="min-h-9 rounded-lg border border-[#d4d4d4] text-xs font-medium">Reset to {THEME_INFO[doc.theme.preset].name} colours</button>
        </>
      ))}
      {group("type", "Typography", (
        <>
          {seg("Heading font", HEADING_FONTS, doc.theme.heading_font, (v) => setTheme({ heading_font: v }))}
          {seg("Heading size", SCALES, doc.theme.heading_scale, (v) => setTheme({ heading_scale: v }))}
          {seg("Body font", BODY_FONTS, doc.theme.body_font, (v) => setTheme({ body_font: v }))}
          <label className="grid grid-cols-[1fr_120px_44px] items-center gap-2 text-[13px]">
            Body text size
            <input type="range" min={13} max={18} value={doc.theme.body_size} onChange={(e) => setTheme({ body_size: Number(e.target.value) }, "body_size")} className="accent-[#1a1a1a]" />
            <span className="text-xs tabular-nums">{doc.theme.body_size} px</span>
          </label>
        </>
      ))}
      {group("layout", "Layout", (
        <>
          {seg("Page width", PAGE_WIDTHS, doc.theme.width, (v) => setTheme({ width: v }))}
          {seg("Space between sections", SPACINGS, doc.theme.spacing, (v) => setTheme({ spacing: v }))}
          {toggle("Fade sections in on scroll", doc.theme.animations, (v) => setTheme({ animations: v }))}
          {toggle("Premium touches (button press, photo shimmer, basket fly, buy bar, save hearts, counting numbers)", doc.theme.polish, (v) => setTheme({ polish: v }))}
        </>
      ))}
      {group("buttons", "Buttons", seg("Button shape", BUTTON_SHAPES, doc.theme.buttons, (v) => setTheme({ buttons: v })))}
      {group("cards", "Product cards", (
        <>
          {seg("Photo shape", CARD_RATIOS, doc.theme.card_ratio, (v) => setTheme({ card_ratio: v }))}
          {seg("Card style", CARD_STYLES, doc.theme.card_style, (v) => setTheme({ card_style: v }))}
          <label className="flex flex-col gap-1 text-[13px]">
            &quot;Under&quot; price badge (US dollars)
            <input type="number" min={0} step="any" inputMode="decimal" value={doc.theme.card_under || ""} placeholder="Off" onChange={(e) => setTheme({ card_under: Math.max(0, Number(e.target.value) || 0) }, "card_under")} className="h-9 rounded-lg border border-[#8a8a8a]/60 px-2.5 text-[13px]" />
          </label>
          <p className="m-0 text-xs text-[#616161]">Type 50 to show an &quot;Under $50&quot; badge on products whose lowest price is below $50. Leave empty for no badge.</p>
        </>
      ))}
      {group("cart", "Order basket", (
        <>
          {toggle("Let buyers build an order basket", doc.theme.basket, (v) => setTheme({ basket: v }))}
          <p className="m-0 text-xs text-[#616161]">Buyers add items, then send the list to you on WhatsApp. Your sales bot prices it and sends the invoice. When off, buyers order with the WhatsApp button only.</p>
        </>
      ))}
      {group("social", "Social media", (
        <>
          <p className="m-0 text-xs text-[#616161]">Full links (https://…). They show in the footer&apos;s Contact block.</p>
          {SOCIALS.map((k) => (
            <label key={k} className="flex flex-col gap-1 text-[13px]">
              {SOCIAL_LABELS[k]}
              <input value={doc.theme.social[k]} placeholder={`https://${k === "x" ? "x" : k}.com/…`} onChange={(e) => setTheme({ social: { ...doc.theme.social, [k]: e.target.value } }, `social-${k}`)} className="h-9 rounded-lg border border-[#8a8a8a]/60 px-2.5 text-[13px]" />
            </label>
          ))}
        </>
      ))}
      {group("store", "Store details", (
        <>
          <p className="m-0 text-xs text-[#616161]">Shown in the footer&apos;s Contact block. The WhatsApp number comes from the Catalogue link tab.</p>
          {([["email", "Email"], ["address", "Address"], ["hours", "Opening hours"], ["instagram", "Instagram handle"]] as const).map(([k, l]) => (
            <label key={k} className="flex flex-col gap-1 text-[13px]">
              {l}
              <input value={doc.store[k]} onChange={(e) => setStoreInfo(k, e.target.value)} className="h-9 rounded-lg border border-[#8a8a8a]/60 px-2.5 text-[13px]" />
            </label>
          ))}
        </>
      ))}
      {group("css", "Custom CSS", (
        <>
          <p className="m-0 text-xs text-[#616161]">For small style fixes. Rules apply inside your store only, for example <code>h1 {"{ letter-spacing: .05em }"}</code>.</p>
          <textarea value={doc.theme.custom_css} onChange={(e) => setTheme({ custom_css: e.target.value }, "css")} rows={8} spellCheck={false} aria-label="Custom CSS" className="rounded-lg border border-[#8a8a8a]/60 p-2 font-mono text-xs" />
        </>
      ))}
    </div>
  );

  // ---------- settings panel ----------
  let settings: ReactNode = (
    <div className="flex flex-col gap-2 p-4 text-[13px] text-[#616161]">
      <p className="m-0">Click a section on the page, or in the list on the left, to change it.</p>
      <p className="m-0">Drag sections and blocks in the list to reorder them.</p>
    </div>
  );
  if (selSection) {
    const def = SECTIONS[selSection.type];
    if (selBlock) {
      const bdef = def.blocks![selBlock.type];
      settings = (
        <>
          <div className="flex items-center gap-2 border-b border-[#ebebeb] px-3 py-2.5">
            <button type="button" onClick={() => pick(selSection.id)} aria-label={`Back to ${def.name}`} className={iconBtn}><ArrowLeft className="size-4" /></button>
            <div className="min-w-0 flex-1"><div className="truncate text-xs text-[#616161]">{def.name}</div><div className="truncate text-[14px] font-semibold">{bdef.name}</div></div>
            <button type="button" className={iconBtn} aria-label="Duplicate block" onClick={() => { const r = E.duplicateBlock(doc, template, selSection.id, selBlock.id); if (r.id) { apply(r.doc); pick(selSection.id, r.id); } }}><Copy className="size-4" /></button>
            <button type="button" className={cn(iconBtn, "text-[#c70a24]")} aria-label="Remove block" onClick={() => { apply(E.removeBlock(doc, template, selSection.id, selBlock.id)); pick(selSection.id); }}><Trash2 className="size-4" /></button>
          </div>
          <div className="flex flex-col gap-4 p-3">
            {bdef.fields.length ? (
              bdef.fields.map((f) => (
                <FieldControl key={f.id} field={f} value={selBlock.settings[f.id]} ctx={fieldCtx} onChange={(v, typing) => apply(E.setBlockSetting(doc, template, selSection.id, selBlock.id, f.id, v), typing ? `${selBlock.id}.${f.id}` : undefined)} />
              ))
            ) : (
              <p className="m-0 text-[13px] text-[#616161]">This block shows your product&apos;s own details. Change it in Products &amp; stock.</p>
            )}
          </div>
        </>
      );
    } else {
      settings = (
        <>
          <div className="flex items-center gap-2 border-b border-[#ebebeb] px-3 py-2.5">
            <LayoutTemplate className="size-4 flex-none text-[#616161]" />
            <div className="min-w-0 flex-1 truncate text-[14px] font-semibold">{def.name}</div>
            <button type="button" aria-label="Close" onClick={() => setSel(null)} className={iconBtn}><X className="size-4" /></button>
          </div>
          <div className="flex flex-col gap-4 p-3">
            {def.fields.map((f) => (
              <FieldControl key={f.id} field={f} value={selSection.settings[f.id]} ctx={fieldCtx} onChange={(v, typing) => apply(E.setSectionSetting(doc, template, selSection.id, f.id, v), typing ? `${selSection.id}.${f.id}` : undefined)} />
            ))}
            {def.blocks && (
              <p className="m-0 rounded-lg bg-[#f6f6f6] p-2.5 text-xs text-[#616161]">Words and buttons in this section are blocks. Open them from the list on the left.</p>
            )}
            {!def.required && (
              <button type="button" onClick={() => { apply(E.removeSection(doc, template, selSection.id)); setSel(null); }} className="mt-2 flex min-h-10 items-center justify-center gap-1.5 rounded-lg text-[13px] font-semibold text-[#c70a24] hover:bg-[#fff1f2]">
                <Trash2 className="size-4" /> Remove section
              </button>
            )}
          </div>
        </>
      );
    }
  }

  const templates = TEMPLATE_IDS.filter((t) => TEMPLATE_LABELS[t].toLowerCase().includes(pageQuery.toLowerCase()));
  const base = link ? `/c/${link.token}` : "";
  const samplePage = store.content.pages[0];
  const samplePost = store.content.posts[0];
  const livePath =
    template === "home" ? "" : template === "product" ? `/products/${product?.id ?? ""}` : template === "collection" ? "/collections/all"
      : template === "page" ? `/pages/${samplePage?.handle ?? ""}` : template === "blog" ? "/blogs/news" : template === "article" ? `/blogs/news/${samplePost?.handle ?? ""}` : `/pages/${template}`;

  return (
    <div className="flex h-dvh flex-col bg-[#f1f1f1] font-sans text-[#1a1a1a]">
      <datalist id="site-links">{fieldCtx.linkOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</datalist>

      {/* top bar */}
      <header className="relative z-50 flex flex-wrap items-center justify-between gap-2 border-b border-[#e3e3e3] bg-white px-2 py-1.5">
        <div className="flex items-center gap-1">
          <Link href="/store/themes" aria-label="Exit editor" className={iconBtn}><ArrowLeft className="size-4" /></Link>
          <button type="button" aria-label="Sections" aria-pressed={panel === "sections"} onClick={() => { setPanel("sections"); setPane("sections"); }} className={cn(iconBtn, panel === "sections" && "bg-[#ebe7fd] text-[#5b3df0]")}><LayoutTemplate className="size-4" /></button>
          <button type="button" aria-label="Theme settings" aria-pressed={panel === "theme"} onClick={() => { setPanel("theme"); setPane("sections"); }} className={cn(iconBtn, panel === "theme" && "bg-[#ebe7fd] text-[#5b3df0]")}><Palette className="size-4" /></button>
          <button type="button" aria-label="Ask AI" title="Ask AI" aria-pressed={panel === "ai"} onClick={() => { setPanel("ai"); setPane("sections"); }} className={cn(iconBtn, panel === "ai" && "bg-[#ebe7fd] text-[#5b3df0]")}><Sparkles className="size-4" /></button>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <span className="flex items-center gap-2 text-[13px] font-medium">
            {doc.theme.name || THEME_INFO[doc.theme.preset].name}
            {themeId ? (
              <span className="rounded-md bg-[#fff1c2] px-1.5 py-0.5 text-[11px] font-semibold text-[#5e4200]">Draft</span>
            ) : (
              <span className={cn("rounded-md px-1.5 py-0.5 text-[11px] font-semibold", link?.enabled ? "bg-[#cdfee1] text-[#0c5132]" : "bg-[#ebebeb] text-[#4a4a4a]")}>{link?.enabled ? "Live" : "Not live"}</span>
            )}
          </span>
          <div className="relative">
            <button type="button" aria-expanded={pageMenu} onClick={() => setPageMenu(!pageMenu)} className="flex min-h-9 items-center gap-1.5 rounded-lg bg-[#f1f1f1] px-3 text-[13px] font-medium">
              {TEMPLATE_LABELS[template]} <ChevronDown className="size-3.5" />
            </button>
            {pageMenu && (
              <div className="absolute left-1/2 top-11 z-40 w-72 -translate-x-1/2 rounded-xl bg-white p-2 shadow-[0_12px_32px_rgba(0,0,0,.18)]">
                <label className="mb-1.5 flex items-center gap-2 rounded-lg border border-[#d4d4d4] px-2.5">
                  <Search className="size-4 text-[#616161]" aria-hidden />
                  <span className="sr-only">Search pages</span>
                  <input autoFocus value={pageQuery} onChange={(e) => setPageQuery(e.target.value)} placeholder="Search online store" className="h-9 flex-1 border-0 bg-transparent text-[13px] outline-none" />
                </label>
                {templates.map((t) => (
                  <button key={t} type="button" onClick={() => switchTemplate(t)} className={cn("flex min-h-9 w-full items-center rounded-lg px-2.5 text-left text-[13px]", t === template ? "bg-[#f1f1f1] font-semibold" : "hover:bg-[#f6f6f6]")}>{TEMPLATE_LABELS[t]}</button>
                ))}
              </div>
            )}
          </div>
          {template === "product" && store.products.length > 0 && (
            <label className="flex items-center gap-1.5 text-[12px] text-[#616161]">
              Preview
              <select value={product?.id} onChange={(e) => setProductId(e.target.value)} className="h-9 max-w-52 rounded-lg border border-[#d4d4d4] bg-white px-2 text-[12px] text-[#1a1a1a]">
                {store.products.slice(0, 200).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </label>
          )}
        </div>
        <div className="flex items-center gap-1">
          <button type="button" aria-label={phone ? "Desktop view" : "Phone view"} onClick={() => setPhone(!phone)} className={iconBtn}>{phone ? <Monitor className="size-4" /> : <Smartphone className="size-4" />}</button>
          <button type="button" aria-label="Undo" title="Undo (Ctrl+Z)" disabled={!past.length} onClick={undo} className={iconBtn}><Undo2 className="size-4" /></button>
          <button type="button" aria-label="Redo" title="Redo (Ctrl+Shift+Z)" disabled={!future.length} onClick={redo} className={iconBtn}><Redo2 className="size-4" /></button>
          {link?.enabled && (
            <a href={`${base}${livePath}${themeId ? `?theme=${themeId}` : ""}`} target="_blank" rel="noopener noreferrer" aria-label={themeId ? "Preview this draft (save first)" : "View live page"} title={themeId ? "Preview this draft (save first)" : "View live page"} className={iconBtn}><ExternalLink className="size-4" /></a>
          )}
          <button type="button" onClick={save} disabled={!dirty || saving} className={cn("ml-1 flex min-h-9 items-center gap-1.5 rounded-lg px-4 text-[13px] font-semibold", dirty ? "bg-[#1a1a1a] text-white" : "bg-[#e3e3e3] text-[#8a8a8a]")}>
            {saving && <Loader2 className="size-4 animate-spin" />} {dirty ? "Save" : "Saved"}
          </button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        {/* left */}
        <aside aria-label={panel === "theme" ? "Theme settings" : panel === "ai" ? "Ask AI" : "Sections"} className={cn("relative z-10 w-full flex-none overflow-y-auto border-r border-[#e3e3e3] bg-white lg:block lg:w-[280px]", pane !== "sections" && "hidden")}>
          <div hidden={panel !== "ai"} className="h-full">
            <AiPanel
              doc={doc}
              template={template}
              onApply={(next, touched) => {
                apply(next);
                if (touched[0]) setSel({ section: touched[0] });
              }}
              onUndo={undo}
            />
          </div>
          {panel === "ai" ? null : panel === "theme" ? (
            themePanel
          ) : (
            <div className="p-2">
              <h2 className="m-0 px-2 pb-1 pt-1 text-[15px] font-semibold">{TEMPLATE_LABELS[template].split(" › ").pop()}</h2>
              {(["header", "template", "footer"] as GroupId[]).map(groupBlock)}
            </div>
          )}
        </aside>

        {/* preview */}
        <main className={cn("isolate min-w-0 flex-1 overflow-y-auto px-3 pb-3 lg:block", pane !== "preview" && "hidden")} onClick={(e) => { if (e.target === e.currentTarget) setSel(null); }}>
          <div className={cn("mx-auto bg-white shadow-[0_1px_4px_rgba(0,0,0,.12)] transition-[max-width]", phone ? "max-w-[390px] overflow-hidden rounded-[28px] border-[8px] border-[#1a1a1a]" : "max-w-full")}>
            <Storefront
              data={store}
              doc={doc}
              template={template}
              base={base}
              product={template === "product" ? product : undefined}
              page={template === "page" ? samplePage : undefined}
              post={template === "article" ? samplePost : undefined}
              collection="all"
              editor={{ selected: sel?.section ?? null, onSelect: (id) => pick(id), actions: sectionActions }}
            />
          </div>
        </main>

        {/* right */}
        <aside aria-label="Settings" className={cn("w-full flex-none overflow-y-auto overflow-x-hidden border-l border-[#e3e3e3] bg-white lg:block lg:w-[320px]", pane !== "settings" && "hidden")}>{settings}</aside>
      </div>
      <nav aria-label="Editor panes" className="grid grid-cols-3 border-t border-[#e3e3e3] bg-white lg:hidden">
        {([["sections", "Sections"], ["preview", "Preview"], ["settings", "Settings"]] as const).map(([k, l]) => (
          <button key={k} type="button" aria-pressed={pane === k} onClick={() => setPane(k)} className={cn("min-h-12 text-[13px] font-medium", pane === k ? "text-[#1a1a1a] shadow-[inset_0_2px_0_#1a1a1a]" : "text-[#8a8a8a]")}>{l}</button>
        ))}
      </nav>
    </div>
  );
}
