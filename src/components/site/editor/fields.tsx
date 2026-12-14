"use client";

// Settings controls for the theme editor, one per schema field type.

import { useRef, useState } from "react";
import { Bold, ImagePlus, Italic, Link2, List, Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { uploadAccountMedia, MEDIA_MAX_BYTES_BY_KIND } from "@/lib/storage/upload-media";
import { cleanField, parseVideo, type SiteDoc } from "@/lib/site/doc";
import { cleanUrl } from "@/lib/site/config";
import type { Field } from "@/lib/site/schema";

const input = "h-9 w-full rounded-lg border border-[#8a8a8a]/60 bg-white px-2.5 text-[13px] text-[#1a1a1a] focus:outline-none focus:ring-2 focus:ring-[#5b3df0]/40";
const labelCls = "flex flex-col gap-1.5 text-[13px] text-[#303030]";

export interface FieldCtx {
  doc: SiteDoc;
  collections: { handle: string; name: string }[];
  products: { id: string; name: string }[];
  linkOptions: { value: string; label: string }[];
}

function CssField({ label, value, onChange }: { label: string; value: string; onChange: (v: unknown, typing?: boolean) => void }) {
  const [open, setOpen] = useState(!!value);
  return (
    <div className="-mx-4 border-t border-[#ebebeb] px-4 pt-3">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex w-full items-center justify-between text-[13px] font-semibold text-[#1a1a1a]">
        {label}
        <span aria-hidden="true" className={cn("transition-transform", open && "rotate-180")}>⌄</span>
      </button>
      {open && (
        <label className="mt-2 flex flex-col gap-1.5 text-xs text-[#616161]">
          Applies to this section only. Write declarations (color: red;) or rules (h2 {"{"} font-size: 40px {"}"}).
          <textarea rows={6} spellCheck={false} className={cn(input, "h-auto py-2 font-mono text-xs leading-relaxed")} value={value} maxLength={4000} placeholder={"h2 { letter-spacing: .02em; }"} onChange={(e) => onChange(e.target.value, true)} />
        </label>
      )}
    </div>
  );
}

export function FieldControl({ field, value, onChange, ctx }: { field: Field; value: unknown; onChange: (v: unknown, typing?: boolean) => void; ctx: FieldCtx }) {
  const id = `f-${field.id}`;
  switch (field.type) {
    case "text":
      return (
        <label className={labelCls}>
          {field.label}
          <input id={id} className={input} value={String(value ?? "")} maxLength={field.max ?? 200} placeholder={field.placeholder} onChange={(e) => onChange(e.target.value, true)} />
        </label>
      );
    case "textarea":
      return (
        <label className={labelCls}>
          {field.label}
          <textarea id={id} rows={4} className={cn(input, "h-auto py-2 leading-relaxed")} value={String(value ?? "")} maxLength={field.max ?? 2000} onChange={(e) => onChange(e.target.value, true)} />
        </label>
      );
    case "richtext":
      return <RichField field={field} value={String(value ?? "")} onChange={onChange} />;
    case "image":
      return <ImageField label={field.label} value={String(value ?? "")} onChange={(v) => onChange(v)} />;
    case "link":
      return (
        <label className={labelCls}>
          {field.label}
          <input id={id} className={input} list="site-links" value={String(value ?? "")} placeholder="/collections/all or https://…" onChange={(e) => onChange(e.target.value, true)} onBlur={(e) => onChange(cleanField(field, e.target.value))} />
        </label>
      );
    case "select":
      return field.options.length <= 3 ? (
        <div className="grid grid-cols-[110px_1fr] items-center gap-2 text-[13px] text-[#303030]">
          <span>{field.label}</span>
          <div role="group" aria-label={field.label} className="flex gap-0.5 rounded-lg bg-[#ebebeb] p-0.5">
            {field.options.map((o) => (
              <button key={o} type="button" aria-pressed={value === o} onClick={() => onChange(o)} className={cn("min-h-8 flex-1 rounded-md px-1.5 text-xs", value === o ? "bg-white font-semibold shadow-sm" : "text-[#4a4a4a]")}>
                {o}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <label className="grid grid-cols-[110px_1fr] items-center gap-2 text-[13px] text-[#303030]">
          {field.label}
          <select className={input} value={String(value)} onChange={(e) => onChange(e.target.value)}>
            {field.options.map((o) => <option key={o}>{o}</option>)}
          </select>
        </label>
      );
    case "range": {
      const v = typeof value === "number" ? value : field.default;
      return (
        <label className="grid grid-cols-[110px_1fr_58px] items-center gap-2 text-[13px] text-[#303030]">
          {field.label}
          <input type="range" min={field.min} max={field.max} step={field.step ?? 1} value={v} onChange={(e) => onChange(Number(e.target.value), true)} className="accent-[#1a1a1a]" />
          <span className="flex items-center gap-1 rounded-lg border border-[#d4d4d4] px-2 py-1 text-xs tabular-nums">{v}{field.unit ? ` ${field.unit}` : ""}</span>
        </label>
      );
    }
    case "toggle": {
      const on = value === true;
      return (
        <div className="flex min-h-9 items-center justify-between gap-3 text-[13px] text-[#303030]">
          <span id={`${id}-l`}>{field.label}</span>
          <button type="button" role="switch" aria-checked={on} aria-labelledby={`${id}-l`} onClick={() => onChange(!on)} className={cn("flex h-6 w-10 flex-none items-center rounded-full p-0.5 transition-colors", on ? "bg-[#1a1a1a]" : "bg-[#c9c9c9]")}>
            <span className={cn("size-5 rounded-full bg-white shadow transition-transform", on && "translate-x-4")} />
          </button>
        </div>
      );
    }
    case "scheme": {
      const schemes = ctx.doc.theme.schemes;
      return (
        <div className="grid grid-cols-[110px_1fr] items-start gap-2 text-[13px] text-[#303030]">
          <span className="pt-2">{field.label}</span>
          <div className="grid grid-cols-3 gap-1.5" role="group" aria-label={field.label}>
            {schemes.map((c, i) => (
              <button key={i} type="button" aria-label={`Scheme ${i + 1}`} aria-pressed={value === i} onClick={() => onChange(i)} className={cn("flex h-11 flex-col items-center justify-center gap-1 rounded-lg border-2 text-xs font-semibold", value === i ? "border-[#5b3df0]" : "border-[#d4d4d4]")} style={{ background: c[0], color: c[1] }}>
                Aa
                <span className="flex gap-0.5"><span className="h-1.5 w-3 rounded-full" style={{ background: c[2] }} /><span className="h-1.5 w-3 rounded-full border" style={{ borderColor: c[1] }} /></span>
              </button>
            ))}
          </div>
        </div>
      );
    }
    case "product":
      return (
        <label className="flex flex-col gap-1.5 text-[13px] text-[#303030]">
          {field.label}
          <select className={input} value={String(value ?? "")} onChange={(e) => onChange(e.target.value)}>
            <option value="">First product</option>
            {ctx.products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
      );
    case "video": {
      const v = String(value ?? "");
      const ok = !v || !!parseVideo(v);
      return (
        <label className="flex flex-col gap-1.5 text-[13px] text-[#303030]">
          {field.label}
          <input className={cn(input, !ok && "border-[#c70a24]")} value={v} placeholder="https://www.youtube.com/watch?v=…" onChange={(e) => onChange(e.target.value.trim(), true)} aria-invalid={!ok} />
          {!ok && <span className="text-xs text-[#c70a24]">Use a YouTube or Vimeo link, or an https link to an .mp4 file.</span>}
        </label>
      );
    }
    case "heading":
      return <h3 className="-mx-4 mt-2 border-t border-[#ebebeb] px-4 pt-4 text-[13px] font-semibold text-[#1a1a1a]">{field.label}</h3>;
    case "css":
      return <CssField label={field.label} value={String(value ?? "")} onChange={onChange} />;
    case "collection":
      return (
        <label className="grid grid-cols-[110px_1fr] items-center gap-2 text-[13px] text-[#303030]">
          {field.label}
          <select className={input} value={String(value ?? "all")} onChange={(e) => onChange(e.target.value)}>
            <option value="all">All products</option>
            {ctx.collections.map((c) => <option key={c.handle} value={c.handle}>{c.name}</option>)}
          </select>
        </label>
      );
  }
}

function RichField({ field, value, onChange }: { field: Field; value: string; onChange: (v: unknown, typing?: boolean) => void }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const wrap = (before: string, after: string, fallback: string) => {
    const el = ref.current;
    if (!el) return;
    const { selectionStart: a, selectionEnd: b } = el;
    const picked = value.slice(a, b) || fallback;
    const next = value.slice(0, a) + before + picked + after + value.slice(b);
    onChange(next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(a + before.length, a + before.length + picked.length);
    });
  };
  const link = () => {
    const url = window.prompt("Link to (for example /collections/all or https://…)");
    if (!url) return;
    wrap("[", `](${url.trim()})`, "link text");
  };
  const bullet = () => {
    const el = ref.current;
    if (!el) return;
    const a = value.lastIndexOf("\n", el.selectionStart - 1) + 1;
    onChange(`${value.slice(0, a)}- ${value.slice(a)}`);
  };
  const tool = "flex size-8 items-center justify-center rounded-md hover:bg-[#ebebeb]";
  return (
    <div className="flex flex-col gap-1.5 text-[13px] text-[#303030]">
      <span id={`rt-${field.id}`}>{field.label}</span>
      <div className="overflow-hidden rounded-lg border border-[#8a8a8a]/60 bg-white focus-within:ring-2 focus-within:ring-[#5b3df0]/40">
        <div className="flex gap-0.5 border-b border-[#ebebeb] p-1" role="toolbar" aria-label="Text formatting">
          <button type="button" className={tool} aria-label="Bold" onClick={() => wrap("**", "**", "bold text")}><Bold className="size-4" /></button>
          <button type="button" className={tool} aria-label="Italic" onClick={() => wrap("*", "*", "italic text")}><Italic className="size-4" /></button>
          <button type="button" className={tool} aria-label="Link" onClick={link}><Link2 className="size-4" /></button>
          <button type="button" className={tool} aria-label="Bullet list" onClick={bullet}><List className="size-4" /></button>
        </div>
        <textarea ref={ref} aria-labelledby={`rt-${field.id}`} rows={5} value={value} onChange={(e) => onChange(e.target.value, true)} className="block w-full resize-y border-0 p-2.5 text-[13px] leading-relaxed outline-none" />
      </div>
    </div>
  );
}

export function ImageField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const pick = async (f: File | undefined) => {
    if (!f) return;
    if (!/^image\/(jpeg|png|webp|gif)$/.test(f.type)) return toast.error("Use a JPG, PNG, WebP or GIF image.");
    if (f.size > MEDIA_MAX_BYTES_BY_KIND.image) return toast.error("That image is over 5 MB. Use a smaller one.");
    setBusy(true);
    try {
      const { publicUrl } = await uploadAccountMedia("chat-media", f);
      onChange(publicUrl);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };
  const paste = () => {
    const url = window.prompt("Paste an image link (https://…)");
    if (!url) return;
    const clean = cleanUrl(url.trim());
    if (!clean.startsWith("https://")) return toast.error("Use an https:// image link.");
    onChange(clean);
  };
  return (
    <div className="flex flex-col gap-1.5 text-[13px] text-[#303030]">
      <span>{label}</span>
      {value ? (
        <div className="relative overflow-hidden rounded-lg border border-[#d4d4d4]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={value} alt="" className="h-32 w-full object-cover" />
          <button type="button" aria-label="Remove image" onClick={() => onChange("")} className="absolute right-1.5 top-1.5 flex size-8 items-center justify-center rounded-md bg-white/90 shadow"><Trash2 className="size-4 text-[#c70a24]" /></button>
        </div>
      ) : (
        <div className="flex h-24 items-center justify-center rounded-lg border border-dashed border-[#b5b5b5] bg-[#fafafa] text-xs text-[#616161]">No image yet</div>
      )}
      <div className="flex gap-1.5">
        <button type="button" disabled={busy} onClick={() => fileRef.current?.click()} className="flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#d4d4d4] bg-white text-xs font-medium disabled:opacity-50">
          {busy ? <Loader2 className="size-4 animate-spin" /> : <ImagePlus className="size-4" />} {value ? "Change" : "Upload"}
        </button>
        <button type="button" onClick={paste} className="h-9 flex-1 rounded-lg border border-[#d4d4d4] bg-white text-xs font-medium">Paste link</button>
      </div>
      <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif" className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
    </div>
  );
}
