"use client";

// The themed storefront: header, the page template's sections and the
// footer, each with its blocks. Pure render from StoreData + SiteDoc, so
// the public pages and the editor's live preview show the same thing.
// Layout follows the width of the store frame (container queries), so
// the editor's phone view looks like a real phone.

import { useState, type CSSProperties, type ReactNode } from "react";
import { cleanCss, PRESET_FONTS, SANS_STACK, SERIF_STACK, SOCIAL_LABELS, SOCIALS, type Block, type Section, type SiteDoc } from "@/lib/site/doc";
import { parseRich, type Inline } from "@/lib/site/richtext";
import { SECTIONS, type TemplateId } from "@/lib/site/schema";
import type { StoreData, StoreProduct } from "@/lib/site/data";
import { BasketProvider, PriceList, useBasket } from "./basket";

export interface EditorHooks {
  selected: string | null;
  onSelect: (sectionId: string) => void;
  /** Floating toolbar under the selected section. */
  actions?: (sectionId: string) => ReactNode;
}

interface Ctx {
  data: StoreData;
  doc: SiteDoc;
  base: string;
  editor?: EditorHooks;
  product?: StoreProduct;
  collection: string;
}

const WIDTH = { Narrow: 960, Normal: 1200, Wide: 1440 } as const;
const RADIUS = { Square: "0px", Rounded: "10px", Pill: "999px" } as const;
const s = (v: unknown) => (typeof v === "string" ? v : "");
const n = (v: unknown, d: number) => (typeof v === "number" ? v : d);
const HEAD_STYLE = { fontFamily: "var(--heading-font)", fontWeight: "var(--heading-weight)" } as CSSProperties;

function href(ctx: Ctx, link: string): string {
  if (!link) return "#";
  if (link.startsWith("/")) {
    const [path, hash] = link.split("#");
    const q = ctx.data.previewTheme && !ctx.editor ? `?theme=${ctx.data.previewTheme}` : "";
    return `${path === "/" ? ctx.base || "/" : `${ctx.base}${path}`}${q}${hash ? `#${hash}` : ""}`;
  }
  return link;
}
function waLink(ctx: Ctx, text: string): string | null {
  return ctx.data.whatsapp ? `https://wa.me/${ctx.data.whatsapp}?text=${encodeURIComponent(text)}` : null;
}
const cssUrl = (u: string) => `url("${u.replace(/["\\\n\r]/g, "")}")`;

// ---------- rich text ----------
function InlineView({ c, ctx }: { c: Inline[]; ctx: Ctx }) {
  return (
    <>
      {c.map((x, i) =>
        x.t === "text" ? (
          <span key={i}>{x.v}</span>
        ) : x.t === "b" ? (
          <strong key={i}><InlineView c={x.c} ctx={ctx} /></strong>
        ) : x.t === "i" ? (
          <em key={i}><InlineView c={x.c} ctx={ctx} /></em>
        ) : (
          <a key={i} href={href(ctx, x.href)} className="underline underline-offset-2" style={{ color: "inherit" }} {...(x.href.startsWith("http") ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
            <InlineView c={x.c} ctx={ctx} />
          </a>
        ),
      )}
    </>
  );
}
function Rich({ text, ctx, className }: { text: string; ctx: Ctx; className?: string }) {
  const blocks = parseRich(text);
  if (!blocks.length) return null;
  return (
    <div className={`flex flex-col gap-3 leading-relaxed ${className ?? ""}`}>
      {blocks.map((b, i) =>
        b.t === "p" ? (
          <p key={i} className="m-0 whitespace-pre-line"><InlineView c={b.c} ctx={ctx} /></p>
        ) : (
          <ul key={i} className="m-0 list-disc space-y-1 pl-5 text-left">
            {b.items.map((it, j) => <li key={j}><InlineView c={it} ctx={ctx} /></li>)}
          </ul>
        ),
      )}
    </div>
  );
}

// ---------- shared pieces ----------
function Btn({ label, link, outline, ctx }: { label: string; link: string; outline?: boolean; ctx: Ctx }) {
  if (!label) return null;
  return (
    <a
      href={href(ctx, link)}
      className="inline-flex min-h-[46px] items-center justify-center px-6 text-sm font-semibold tracking-wide no-underline"
      style={outline ? { border: "1px solid currentColor", color: "inherit", borderRadius: "var(--btn-radius)" } : { background: "var(--btn)", color: "var(--btn-text)", borderRadius: "var(--btn-radius)" }}
    >
      {label}
    </a>
  );
}
function WaBtn({ label, ctx, text }: { label: string; ctx: Ctx; text: string }) {
  const url = waLink(ctx, text);
  if (!url) return null;
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[46px] items-center justify-center bg-[#25D366] px-6 text-sm font-semibold text-[#062b14] no-underline" style={{ borderRadius: "var(--btn-radius)" }}>
      {label || "Chat on WhatsApp"}
    </a>
  );
}
const HEADING_SIZE: Record<string, string> = {
  Small: "[font-size:calc(var(--hs)*1.5rem)] @3xl:[font-size:calc(var(--hs)*1.875rem)]",
  Medium: "[font-size:calc(var(--hs)*1.875rem)] @3xl:[font-size:calc(var(--hs)*3rem)]",
  Large: "[font-size:calc(var(--hs)*2.25rem)] @3xl:[font-size:calc(var(--hs)*3.75rem)]",
};
function Heading({ text, size, tag = "h2" }: { text: string; size: string; tag?: "h1" | "h2" }) {
  if (!text) return null;
  const T = tag;
  return <T className={`m-0 leading-[1.08] ${HEADING_SIZE[size] ?? HEADING_SIZE.Medium}`} style={HEAD_STYLE}>{text}</T>;
}
const ALIGN: Record<string, { items: string; text: string; justify: string }> = {
  Left: { items: "items-start", text: "text-left", justify: "justify-start" },
  Center: { items: "items-center", text: "text-center", justify: "justify-center" },
  Right: { items: "items-end", text: "text-right", justify: "justify-end" },
};

/** Content blocks shared by banner, image with text and rich text. */
function ContentBlocks({ blocks, ctx, align, first }: { blocks: Block[]; ctx: Ctx; align: string; first?: boolean }) {
  const a = ALIGN[align] ?? ALIGN.Center;
  const out: ReactNode[] = [];
  let buttons: ReactNode[] = [];
  const flush = (k: string) => {
    if (buttons.length) out.push(<div key={k} className={`flex flex-wrap gap-3 ${a.justify}`}>{buttons}</div>);
    buttons = [];
  };
  let headingUsed = false;
  blocks.filter((b) => b.on).forEach((b, i) => {
    if (b.type === "button") buttons.push(<Btn key={b.id} label={s(b.settings.label)} link={s(b.settings.link)} outline={b.settings.style === "Outline"} ctx={ctx} />);
    else if (b.type === "whatsapp") buttons.push(<WaBtn key={b.id} label={s(b.settings.label)} ctx={ctx} text="Hi, I saw your website and would like to order." />);
    else {
      flush(`f${i}`);
      if (b.type === "heading") {
        out.push(<Heading key={b.id} text={s(b.settings.text)} size={s(b.settings.size)} tag={first && !headingUsed ? "h1" : "h2"} />);
        headingUsed = true;
      } else if (b.type === "text") out.push(<Rich key={b.id} text={s(b.settings.text)} ctx={ctx} className={`max-w-2xl text-base opacity-90 ${a.text}`} />);
    }
  });
  flush("end");
  return <div className={`flex flex-col gap-5 ${a.items} ${a.text}`}>{out}</div>;
}

function ProductCard({ p, ctx }: { p: StoreProduct; ctx: Ctx }) {
  const min = Math.min(...p.options.map((o) => o.price));
  const t = ctx.doc.theme;
  const ratio = t.card_ratio === "Portrait" ? "aspect-[4/5]" : t.card_ratio === "Natural" ? "" : "aspect-square";
  const card = t.card_style === "Card";
  return (
    <a href={href(ctx, `/products/${p.id}`)} className={`group flex flex-col gap-2 text-center no-underline ${card ? "pb-4" : ""}`} style={{ color: "var(--text)", ...(card ? { background: "var(--surface)", border: "1px solid var(--border)", borderRadius: "var(--radius)", overflow: "hidden" } : {}) }}>
      <div className={`relative w-full overflow-hidden ${ratio || "min-h-40"}`} style={{ background: "var(--surface)" }}>
        {p.image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={p.image} alt={p.name} loading="lazy" className={`w-full transition-transform duration-300 group-hover:scale-[1.03] ${ratio ? "h-full object-cover" : "h-auto"}`} />
        ) : (
          <div className="flex h-full w-full items-center justify-center p-3 text-xs opacity-60">{p.name}</div>
        )}
      </div>
      <span className="text-sm leading-snug">{p.name}</span>
      <span className="text-sm opacity-80">{p.options.length > 1 ? "From " : ""}${min.toFixed(2)}</span>
    </a>
  );
}

function Wrap({ children }: { children: ReactNode }) {
  return <div className="mx-auto w-full max-w-[var(--page-width)] px-4 @3xl:px-8">{children}</div>;
}
function Grid({ cols, children, className = "gap-3" }: { cols: number; children: ReactNode; className?: string }) {
  return (
    <div className={`grid grid-cols-2 @3xl:[grid-template-columns:repeat(var(--cols),minmax(0,1fr))] ${className}`} style={{ "--cols": cols } as CSSProperties}>
      {children}
    </div>
  );
}

// ---------- sections ----------
function renderSection(sec: Section, ctx: Ctx, isFirst: boolean): ReactNode {
  const st = sec.settings;
  switch (sec.type) {
    case "announcement_bar": {
      const items = sec.blocks.filter((b) => b.on && s(b.settings.text));
      if (!items.length) return null;
      return (
        <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-1 px-4 py-2.5 text-center text-xs font-semibold uppercase tracking-[0.12em]">
          {items.map((b) => (s(b.settings.link) ? <a key={b.id} href={href(ctx, s(b.settings.link))} className="no-underline" style={{ color: "inherit" }}>{s(b.settings.text)}</a> : <span key={b.id}>{s(b.settings.text)}</span>))}
        </div>
      );
    }
    case "header": {
      const links = sec.blocks.filter((b) => b.on && s(b.settings.label));
      const center = st.logo_position === "Center";
      return (
        <Wrap>
          <div className={`flex items-center justify-between gap-6 py-4 ${center ? "@3xl:flex-col @3xl:gap-3" : ""}`}>
            <a href={href(ctx, "/")} className="flex flex-col items-center no-underline" style={{ color: "var(--text)" }}>
              {s(st.logo) ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={s(st.logo)} alt={s(st.logo_text) || ctx.data.title} className="max-h-14 w-auto" />
              ) : (
                <span className="whitespace-nowrap text-2xl" style={HEAD_STYLE}>{s(st.logo_text) || ctx.data.title}</span>
              )}
              {s(st.tagline) && <span className="whitespace-nowrap text-[10px] uppercase tracking-[0.18em] opacity-70">{s(st.tagline)}</span>}
            </a>
            <nav aria-label="Main menu" className="hidden flex-wrap gap-x-6 gap-y-2 text-sm uppercase tracking-[0.12em] @3xl:flex">
              {links.map((b) => <a key={b.id} href={href(ctx, s(b.settings.link))} className="no-underline hover:underline" style={{ color: "var(--text)" }}>{s(b.settings.label)}</a>)}
            </nav>
            <details className="relative @3xl:hidden">
              <summary aria-label="Menu" className="flex size-11 cursor-pointer list-none items-center justify-center text-xl">☰</summary>
              <div className="absolute right-0 top-12 z-40 flex min-w-48 flex-col rounded-xl p-2 shadow-xl" style={{ background: "var(--bg)", border: "1px solid var(--border)" }}>
                {links.map((b) => <a key={b.id} href={href(ctx, s(b.settings.link))} className="min-h-11 px-3 py-3 text-sm no-underline" style={{ color: "var(--text)" }}>{s(b.settings.label)}</a>)}
              </div>
            </details>
          </div>
        </Wrap>
      );
    }
    case "image_banner": {
      const img = s(st.image);
      const ov = n(st.overlay, 30) / 100;
      const h = st.height === "Small" ? "min-h-[280px] @3xl:min-h-[360px]" : st.height === "Large" ? "min-h-[460px] @3xl:min-h-[680px]" : "min-h-[360px] @3xl:min-h-[520px]";
      const pos = st.position === "Top" ? "justify-start" : st.position === "Bottom" ? "justify-end" : "justify-center";
      const shade = `linear-gradient(rgba(0,0,0,${ov}),rgba(0,0,0,${ov}))`;
      const bg = img ? `${shade}, ${cssUrl(img)} center/cover` : `${shade}, var(--gradient)`;
      return (
        <div className={`flex flex-col ${h} ${pos}`} style={{ background: bg, color: "#fff" }}>
          <Wrap>
            <div className="py-12"><ContentBlocks blocks={sec.blocks} ctx={ctx} align={s(st.align)} first={isFirst} /></div>
          </Wrap>
        </div>
      );
    }
    case "trust_badges":
      return (
        <Wrap>
          <Grid cols={n(st.columns, 4)}>
            {sec.blocks.filter((b) => b.on).map((b) => (
              <div key={b.id} className="flex flex-col items-center gap-1 p-4 text-center" style={{ background: "var(--surface)", border: "1px solid var(--border)" }}>
                <span className="text-2xl" style={HEAD_STYLE}>{s(b.settings.value)}</span>
                <span className="text-xs opacity-75">{s(b.settings.label)}</span>
              </div>
            ))}
          </Grid>
        </Wrap>
      );
    case "price_list":
      return (
        <Wrap>
          <div id="prices" className="flex scroll-mt-20 flex-col gap-4">
            <Heading text={s(st.heading)} size="Medium" />
            <Rich text={s(st.note)} ctx={ctx} className="text-sm opacity-80" />
            <PriceList rows={ctx.data.priceRows} dense={st.layout === "Table"} canOrder={ctx.doc.theme.basket} />
            {st.sample_kit !== false && (
              <p className="m-0 text-sm">
                {ctx.data.sampleKit.label}: <strong>${ctx.data.sampleKit.price}</strong>
              </p>
            )}
          </div>
        </Wrap>
      );
    case "featured_collection":
    case "main_collection": {
      const main = sec.type === "main_collection";
      const handle = main ? ctx.collection : s(st.collection) || "all";
      let list = ctx.data.products.filter((p) => handle === "all" || p.handle === handle);
      if (ctx.product) list = list.filter((p) => p.id !== ctx.product!.id);
      if (!main) list = list.slice(0, n(st.count, 4));
      const coll = ctx.data.collections.find((c) => c.handle === handle);
      return (
        <Wrap>
          <div className="flex flex-col gap-6">
            <Heading text={main ? (coll?.name ?? "All products") : s(st.heading)} size={main ? "Large" : "Medium"} tag={main && isFirst ? "h1" : "h2"} />
            {main && st.filters !== false && ctx.data.collections.length > 0 && (
              <nav className="flex flex-wrap gap-2" aria-label="Collections">
                {[{ handle: "all", name: "All" }, ...ctx.data.collections].map((c) => (
                  <a key={c.handle} href={href(ctx, `/collections/${c.handle}`)} aria-current={c.handle === handle ? "page" : undefined} className="inline-flex min-h-10 items-center px-4 text-sm no-underline" style={c.handle === handle ? { background: "var(--btn)", color: "var(--btn-text)", borderRadius: "var(--btn-radius)" } : { border: "1px solid var(--border)", color: "var(--text)", borderRadius: "var(--btn-radius)" }}>
                    {c.name}
                  </a>
                ))}
              </nav>
            )}
            {list.length ? (
              <Grid cols={n(st.columns, 4)} className="gap-x-4 gap-y-8">
                {list.map((p) => <ProductCard key={p.id} p={p} ctx={ctx} />)}
              </Grid>
            ) : (
              <p className="m-0 text-sm opacity-70">No products here yet.</p>
            )}
            {!main && st.view_all !== false && list.length > 0 && (
              <div className="flex justify-center"><Btn label="View all" link={`/collections/${handle}`} outline ctx={ctx} /></div>
            )}
          </div>
        </Wrap>
      );
    }
    case "image_with_text": {
      const img = s(st.image);
      const second = st.placement === "Image second";
      return (
        <Wrap>
          <div className="grid grid-cols-1 items-stretch overflow-hidden @3xl:grid-cols-2" style={{ border: "1px solid var(--border)" }}>
            <div className={`min-h-[260px] ${second ? "@3xl:order-2" : ""}`} style={{ background: img ? `${cssUrl(img)} center/cover` : "var(--gradient)" }} role={img ? "img" : undefined} aria-label={img ? "Photo" : undefined} />
            <div className="flex flex-col justify-center p-8 @3xl:p-12"><ContentBlocks blocks={sec.blocks} ctx={ctx} align={s(st.align)} first={isFirst} /></div>
          </div>
        </Wrap>
      );
    }
    case "rich_text":
      return (
        <Wrap>
          <ContentBlocks blocks={sec.blocks} ctx={ctx} align={s(st.align)} first={isFirst} />
        </Wrap>
      );
    case "testimonials": {
      const reviews = sec.blocks.filter((b) => b.on && (s(b.settings.quote) || ctx.editor));
      if (!reviews.length) return null;
      return (
        <Wrap>
          <div className="flex flex-col gap-6">
            <Heading text={s(st.heading)} size="Medium" />
            <div className="grid grid-cols-1 gap-4 @3xl:grid-cols-3">
              {reviews.map((b) =>
                s(b.settings.quote) ? (
                  <figure key={b.id} className="m-0 flex flex-col gap-3 p-6" style={{ background: "var(--surface)", border: "1px solid var(--border)" }}>
                    <span aria-label={`${n(b.settings.stars, 5)} out of 5 stars`}>{"★".repeat(n(b.settings.stars, 5))}</span>
                    <blockquote className="m-0 whitespace-pre-line text-sm leading-relaxed">{s(b.settings.quote)}</blockquote>
                    {s(b.settings.author) && <figcaption className="text-xs opacity-70">{s(b.settings.author)}</figcaption>}
                  </figure>
                ) : (
                  <div key={b.id} className="flex min-h-32 items-center justify-center p-6 text-center text-sm opacity-60" style={{ border: "1px dashed var(--border)" }}>
                    Add a real buyer review to this block. Empty reviews don&apos;t show on your site.
                  </div>
                ),
              )}
            </div>
          </div>
        </Wrap>
      );
    }
    case "faq": {
      const qs = sec.blocks.filter((b) => b.on && s(b.settings.q));
      if (!qs.length) return null;
      return (
        <Wrap>
          <div id="faq" className="mx-auto flex max-w-3xl flex-col gap-4">
            <Heading text={s(st.heading)} size="Medium" />
            {qs.map((b) => (
              <details key={b.id} className="p-4" style={{ border: "1px solid var(--border)", background: "var(--surface)" }}>
                <summary className="cursor-pointer text-base font-medium">{s(b.settings.q)}</summary>
                {s(b.settings.a) ? <Rich text={s(b.settings.a)} ctx={ctx} className="mt-3 text-sm opacity-85" /> : ctx.editor ? <p className="mt-3 text-sm opacity-60">Write the answer in this block.</p> : null}
              </details>
            ))}
          </div>
        </Wrap>
      );
    }
    case "photo_gallery":
      if (!ctx.data.gallery.length) return null;
      return (
        <Wrap>
          <div className="flex flex-col gap-6">
            <Heading text={s(st.heading)} size="Medium" />
            <Grid cols={n(st.columns, 4)}>
              {ctx.data.gallery.map((g) => (
                <a key={g.key} href={g.url} target="_blank" rel="noopener noreferrer" className="flex flex-col gap-2 no-underline" style={{ color: "var(--text)" }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={g.image} alt={g.caption} loading="lazy" className="aspect-square w-full object-cover" />
                  <span className="text-xs">{g.caption}</span>
                </a>
              ))}
            </Grid>
          </div>
        </Wrap>
      );
    case "main_product":
      return <MainProduct sec={sec} ctx={ctx} />;
    case "footer": {
      const store = ctx.doc.store;
      const wa = waLink(ctx, "Hi!");
      return (
        <Wrap>
          <div className="grid grid-cols-1 gap-8 py-6 text-sm @3xl:grid-cols-3">
            {sec.blocks.filter((b) => b.on).map((b) => (
              <div key={b.id} className="flex flex-col gap-3">
                {s(b.settings.heading) && <h2 className="m-0 text-base font-semibold">{s(b.settings.heading)}</h2>}
                {b.type === "text" && <Rich text={s(b.settings.text)} ctx={ctx} className="opacity-80" />}
                {b.type === "links" && (
                  <ul className="m-0 flex list-none flex-col gap-2 p-0">
                    {s(b.settings.items).split("\n").map((line, i) => {
                      const [label, link = ""] = line.split("|").map((x) => x.trim());
                      const safe = /^(\/[A-Za-z0-9\-_/]*|#[A-Za-z0-9\-_]+|https:\/\/[^\s"'<>]+|mailto:[^\s"'<>]+)$/.test(link) ? link : "#";
                      return label ? <li key={i}><a href={href(ctx, safe)} className="no-underline opacity-80 hover:underline" style={{ color: "inherit" }}>{label}</a></li> : null;
                    })}
                  </ul>
                )}
                {b.type === "contact" && (
                  <div className="flex flex-col gap-1 opacity-80">
                    {store.address && <span>{store.address}</span>}
                    {store.hours && <span>{store.hours}</span>}
                    {store.email && <a href={`mailto:${store.email}`} style={{ color: "inherit" }}>{store.email}</a>}
                    {wa && <a href={wa} target="_blank" rel="noopener noreferrer" style={{ color: "inherit" }}>WhatsApp +{ctx.data.whatsapp}</a>}
                    {store.instagram && <a href={`https://instagram.com/${store.instagram}`} target="_blank" rel="noopener noreferrer" style={{ color: "inherit" }}>@{store.instagram}</a>}
                    {SOCIALS.some((k) => ctx.doc.theme.social[k]) && (
                      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
                        {SOCIALS.filter((k) => ctx.doc.theme.social[k]).map((k) => (
                          <a key={k} href={ctx.doc.theme.social[k]} target="_blank" rel="noopener noreferrer" style={{ color: "inherit" }}>{SOCIAL_LABELS[k]}</a>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
          {s(st.copyright) && <p className="m-0 border-t py-4 text-xs opacity-70" style={{ borderColor: "var(--border)" }}>{s(st.copyright)}</p>}
        </Wrap>
      );
    }
    default:
      return null;
  }
}

function MainProduct({ sec, ctx }: { sec: Section; ctx: Ctx }) {
  const p = ctx.product;
  const { add } = useBasket();
  const [opt, setOpt] = useState(0);
  const [qty, setQty] = useState(1);
  if (!p) return <Wrap><p className="m-0 text-sm opacity-70">This page shows a product. Add products in Products & stock to see one here.</p></Wrap>;
  const o = p.options[Math.min(opt, p.options.length - 1)];
  const right = sec.settings.media === "Right";
  const label = p.options.length > 1 ? `${p.name} (${o.name})` : p.name;
  const wa = waLink(ctx, `Hi, I'd like to order:\n${qty} x ${label}\nPlease send me the total with shipping.`);
  return (
    <Wrap>
      <div className="grid grid-cols-1 gap-8 @3xl:grid-cols-2 @3xl:gap-14">
        <div className={`aspect-square w-full overflow-hidden ${right ? "@3xl:order-2" : ""}`} style={{ background: "var(--surface)" }}>
          {p.image && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={p.image} alt={p.name} className="h-full w-full object-cover" />
          )}
        </div>
        <div className="flex flex-col gap-5">
          {sec.blocks.filter((b) => b.on).map((b) => {
            switch (b.type) {
              case "title":
                return <h1 key={b.id} className="m-0 text-3xl leading-tight @3xl:text-4xl" style={HEAD_STYLE}>{p.name}</h1>;
              case "price":
                return <p key={b.id} className="m-0 text-xl">${o.price.toFixed(2)}</p>;
              case "variant_picker":
                return p.options.length > 1 ? (
                  <fieldset key={b.id} className="m-0 flex flex-col gap-2 border-0 p-0">
                    <legend className="mb-2 text-sm opacity-80">Option</legend>
                    <div className="flex flex-wrap gap-2">
                      {p.options.map((x, i) => (
                        <button key={x.id} type="button" aria-pressed={i === opt} onClick={() => setOpt(i)} className="min-h-10 px-4 text-sm" style={i === opt ? { background: "var(--btn)", color: "var(--btn-text)", borderRadius: "var(--btn-radius)", border: "1px solid var(--btn)" } : { border: "1px solid var(--border)", borderRadius: "var(--btn-radius)", background: "transparent", color: "var(--text)" }}>
                          {x.name}
                        </button>
                      ))}
                    </div>
                  </fieldset>
                ) : null;
              case "buy_buttons":
                return (
                  <div key={b.id} className="flex flex-col gap-3">
                    <div className="flex items-center gap-3">
                      <span className="text-sm opacity-80">Quantity</span>
                      <div className="flex items-center" style={{ border: "1px solid var(--border)" }}>
                        <button type="button" aria-label="Fewer" onClick={() => setQty(Math.max(1, qty - 1))} className="size-11 border-0 bg-transparent text-lg" style={{ color: "var(--text)" }}>−</button>
                        <span className="w-10 text-center" aria-live="polite">{qty}</span>
                        <button type="button" aria-label="More" onClick={() => setQty(Math.min(999, qty + 1))} className="size-11 border-0 bg-transparent text-lg" style={{ color: "var(--text)" }}>+</button>
                      </div>
                    </div>
                    {ctx.doc.theme.basket && <button type="button" onClick={() => add({ key: `cat:${o.id}`, label, unit: o.price }, qty)} className="min-h-12 border-0 text-sm font-semibold" style={{ background: "var(--btn)", color: "var(--btn-text)", borderRadius: "var(--btn-radius)" }}>
                      Add to order
                    </button>}
                    {sec.settings.whatsapp !== false && wa && (
                      <a href={wa} target="_blank" rel="noopener noreferrer" className="flex min-h-12 items-center justify-center bg-[#25D366] text-sm font-semibold text-[#062b14] no-underline" style={{ borderRadius: "var(--btn-radius)" }}>Order on WhatsApp</a>
                    )}
                  </div>
                );
              case "description":
                return p.description ? <p key={b.id} className="m-0 whitespace-pre-line text-sm leading-relaxed opacity-85">{p.description}</p> : null;
              case "text":
                return <Rich key={b.id} text={s(b.settings.text)} ctx={ctx} className="text-sm opacity-85" />;
              default:
                return null;
            }
          })}
        </div>
      </div>
    </Wrap>
  );
}

// Scroll-in animation without JavaScript: sections fade up as they enter
// the screen, where the browser supports scroll-driven animations.
const SITE_CSS = `@keyframes site-fade{from{opacity:.0;transform:translateY(24px)}to{opacity:1;transform:none}}
@supports (animation-timeline: view()){@media (prefers-reduced-motion: no-preference){.site-anim > section{animation:site-fade linear both;animation-timeline:view();animation-range:entry 0% cover 18%}}}`;

// ---------- page ----------
export function Storefront({
  data,
  template,
  base,
  product,
  collection = "all",
  editor,
  doc: docOverride,
}: {
  data: StoreData;
  template: TemplateId;
  base: string;
  product?: StoreProduct;
  collection?: string;
  editor?: EditorHooks;
  doc?: SiteDoc;
}) {
  const doc = docOverride ?? data.doc;
  const theme = doc.theme;
  const schemes = theme.schemes;
  const font =
    theme.heading_font === "Serif" ? SERIF_STACK : theme.heading_font === "Sans" ? SANS_STACK : theme.heading_font === "Classic" ? "Georgia, 'Times New Roman', serif" : PRESET_FONTS[theme.preset].heading;
  const serif = theme.heading_font === "Serif" || theme.heading_font === "Classic" || (theme.heading_font === "Theme default" && PRESET_FONTS[theme.preset].serif);
  const ctx: Ctx = { data, doc, base, editor, product, collection };
  const spacing = theme.spacing === "Compact" ? 0.65 : theme.spacing === "Spacious" ? 1.4 : 1;
  const root = {
    "--heading-font": font,
    "--heading-weight": serif ? 400 : 600,
    "--hs": theme.heading_scale === "Small" ? 0.85 : theme.heading_scale === "Large" ? 1.18 : 1,
    "--btn-radius": RADIUS[theme.buttons],
    "--page-width": `${WIDTH[theme.width]}px`,
    "--gradient": `linear-gradient(135deg, ${schemes[2][0]}, ${schemes[4][2]})`,
    "--radius": theme.buttons === "Square" ? "0px" : "14px",
    background: schemes[0][0],
    color: schemes[0][1],
    fontFamily: theme.body_font === "Serif" ? "Georgia, 'Times New Roman', serif" : "Inter, system-ui, sans-serif",
    fontSize: `${theme.body_size}px`,
  } as unknown as CSSProperties;

  const groups: { list: Section[]; key: string }[] = [
    { list: doc.header, key: "header" },
    { list: doc.templates[template] ?? [], key: "template" },
    { list: doc.footer, key: "footer" },
  ];
  let firstTemplate = true;

  return (
    <div
      className={`site-root @container min-h-full pb-28 ${theme.animations ? "site-anim" : ""}`}
      style={root}
      onClickCapture={editor ? (e) => { if ((e.target as HTMLElement).closest("a")) e.preventDefault(); } : undefined}
    >
      {data.previewTheme && !editor && (
        <div className="sticky top-0 z-[60] flex items-center justify-center gap-3 bg-[#1a1a1a] px-4 py-2 text-xs text-white">
          Previewing the draft theme &ldquo;{doc.theme.name}&rdquo;. Buyers still see your live theme.
          <a href={base || "/"} className="underline" style={{ color: "#fff" }}>Exit preview</a>
        </div>
      )}
      <style>{SITE_CSS + (theme.custom_css ? `.site-root{${cleanCss(theme.custom_css)}}` : "")}</style>
      <BasketProvider whatsapp={data.whatsapp} accent={schemes[0][2]} accentText={schemes[0][3]} contained={!!editor} enabled={theme.basket}>
        {groups.map(({ list, key }) =>
          list.filter((x) => x.on).map((sec) => {
            const sc = schemes[typeof sec.settings.scheme === "number" ? sec.settings.scheme : 0] ?? schemes[0];
            const isFirst = key === "template" && firstTemplate;
            if (key === "template") firstTemplate = false;
            const body = renderSection(sec, ctx, isFirst);
            if (body === null && !editor) return null;
            const selected = editor?.selected === sec.id;
            const pad = sec.type === "header" || sec.type === "announcement_bar" ? {} : { paddingTop: Math.round(Number(sec.settings.pad_top ?? 0) * spacing), paddingBottom: Math.round(Number(sec.settings.pad_bottom ?? 0) * spacing) };
            const vars = {
              "--bg": sc[0], "--text": sc[1], "--btn": sc[2], "--btn-text": sc[3], "--surface": sc[4],
              "--border": `color-mix(in srgb, ${sc[1]} 18%, transparent)`, "--muted": `color-mix(in srgb, ${sc[1]} 65%, transparent)`,
              "--accent": sc[2], "--accent-text": sc[3],
              background: sc[0], color: sc[1], ...pad,
            } as unknown as CSSProperties;
            const Tag = sec.type === "header" ? "header" : sec.type === "footer" ? "footer" : "section";
            return (
              <Tag
                key={sec.id}
                id={`s-${sec.id}`}
                className={`relative ${sec.type === "header" && sec.settings.sticky !== false ? "sticky top-0 z-30" : ""}`}
                style={{ ...vars, ...(selected ? { outline: "2px solid #5b3df0", outlineOffset: "-2px", zIndex: 31 } : {}) }}
              >
                {body ?? <div className="px-4 py-6 text-center text-xs opacity-60">{SECTIONS[sec.type]?.name}: nothing to show yet</div>}
                {editor && (
                  <button
                    type="button"
                    aria-label={`Select ${SECTIONS[sec.type]?.name ?? sec.type}`}
                    onClick={() => editor.onSelect(sec.id)}
                    className="absolute inset-0 z-[5] cursor-pointer border-0 bg-transparent hover:outline hover:outline-1 hover:-outline-offset-1 hover:outline-[#5b3df0]/60"
                  />
                )}
                {selected && (
                  <span className="pointer-events-none absolute left-0 top-0 z-[6] rounded-br-md bg-[#5b3df0] px-2 py-1 text-[11px] font-medium text-white">{SECTIONS[sec.type]?.name}</span>
                )}
                {selected && editor?.actions && <div className="absolute bottom-0 left-1/2 z-[7] -translate-x-1/2 translate-y-1/2">{editor.actions(sec.id)}</div>}
              </Tag>
            );
          }),
        )}
      </BasketProvider>
    </div>
  );
}
