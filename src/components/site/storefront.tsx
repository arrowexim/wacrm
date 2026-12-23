"use client";

// The themed storefront: header, the page template's sections and the
// footer, each with its blocks. Pure render from StoreData + SiteDoc, so
// the public pages and the editor's live preview show the same thing.
// Layout follows the width of the store frame (container queries), so
// the editor's phone view looks like a real phone.

import { useEffect, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from "react";
import { cleanCss, parseVideo, PRESET_FONTS, SANS_STACK, SERIF_STACK, SOCIAL_LABELS, SOCIALS, type Block, type Section, type SiteDoc } from "@/lib/site/doc";
import { parseRich, type Inline } from "@/lib/site/richtext";
import { FOOTER_PAYMENTS, SECTIONS, type TemplateId } from "@/lib/site/schema";
import type { StoreData, StoreProduct } from "@/lib/site/data";
import { productSlug } from "@/lib/site/product-url";
import type { BlogPost, MenuItem, StorePage } from "@/lib/site/content";
import Script from "next/script";
import { BasketProvider, PriceList, useBasket, useBasketMaybe } from "./basket";
import { searchProducts } from "@/lib/site/search";
import { InstallApp } from "./install-app";
import { CollectionFilters } from "./collection-filters";
import { HEART_CSS, Plane, POLISH_CSS, SaveHeart, StickyBuyBar, Tick, usePolish, useSavedIds } from "./polish";
import { StoreI18nProvider, useStoreI18n } from "./i18n";
import { languageOf, type Tr } from "@/lib/site/markets";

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
  /** Search words on the search page. */
  query?: string;
  page?: StorePage;
  post?: BlogPost;
  t: Tr;
  money: (usd: number) => string;
  /** An approved trade buyer's discount (%), 0 for everyone else. */
  trade?: number;
  /** Products this shopper saved (hearts), once the page has loaded. */
  saved?: string[] | null;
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
    const params = new URLSearchParams();
    if (ctx.data.previewTheme && !ctx.editor) params.set("theme", ctx.data.previewTheme);
    if (ctx.data.lang && ctx.data.lang !== "en" && !ctx.editor) params.set("lang", ctx.data.lang);
    const q = params.size ? `?${params}` : "";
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
      {label || ctx.t("Chat on WhatsApp")}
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
    else if (b.type === "whatsapp") buttons.push(<WaBtn key={b.id} label={s(b.settings.label)} ctx={ctx} text={ctx.t("Hi, I saw your website and would like to order.")} />);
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

/** The lowest price a buyer can order at, and whether nothing is left. */
function cardPrice(p: StoreProduct): { min: number; soldOut: boolean } {
  const open = p.options.filter((o) => !o.soldOut);
  return { min: Math.min(...(open.length ? open : p.options).map((o) => o.price)), soldOut: p.options.length > 0 && !open.length };
}

function ProductCard({ p, ctx }: { p: StoreProduct; ctx: Ctx }) {
  const { min, soldOut } = cardPrice(p);
  const t = ctx.doc.theme;
  const ratio = t.card_ratio === "Portrait" ? "aspect-[4/5]" : t.card_ratio === "Natural" ? "" : "aspect-square";
  const card = t.card_style === "Card";
  return (
    <div className="relative flex h-full flex-col" data-ob-product>
    <a href={href(ctx, `/products/${productSlug(p)}`)} className={`group flex flex-1 flex-col gap-2 text-center no-underline ${card ? "pb-4" : ""}`} style={{ color: "var(--text)", ...(card ? { background: "var(--surface)", border: "1px solid var(--border)", borderRadius: "var(--radius)", overflow: "hidden" } : {}) }}>
      <div className={`ob-img relative w-full overflow-hidden ${ratio || "min-h-40"}`} style={{ background: "var(--surface)" }}>
        {p.image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={p.image} alt={p.name} loading="lazy" className={`w-full transition-transform duration-300 group-hover:scale-[1.03] ${ratio ? "h-full object-cover" : "h-auto"}`} />
        ) : (
          <div className="flex h-full w-full items-center justify-center p-3 text-xs opacity-60">{p.name}</div>
        )}
        {soldOut ? (
          <span className="absolute left-2 top-2 px-2 py-1 text-xs font-semibold leading-none" style={{ background: "var(--text)", color: "var(--bg)", borderRadius: "var(--btn-radius)" }}>{ctx.t("Sold out")}</span>
        ) : t.card_under > 0 && min < t.card_under && (
          <span className="absolute left-2 top-2 px-2 py-1 text-xs font-semibold leading-none" style={{ background: "var(--btn)", color: "var(--btn-text)", borderRadius: "var(--btn-radius)" }}>{ctx.t("Under")} {ctx.money(t.card_under)}</span>
        )}
      </div>
      <span className="text-sm leading-snug">{p.name}</span>
      <span className="text-sm opacity-80">{p.options.length > 1 ? `${ctx.t("From")} ` : ""}<Price usd={min} ctx={ctx} /></span>
    </a>
    {t.basket && !ctx.editor && <CardAdd p={p} ctx={ctx} soldOut={soldOut} />}
    <SaveHeart id={p.id} label={p.name} className="absolute right-2 top-2" />
    </div>
  );
}

/** A price; approved trade buyers see the retail price struck through and their own. */
function Price({ usd, ctx }: { usd: number; ctx: Ctx }) {
  const pct = ctx.trade ?? 0;
  if (!(pct > 0) || !(usd > 0)) return <>{ctx.money(usd)}</>;
  return (
    <>
      <s className="mr-1 opacity-60">{ctx.money(usd)}</s>
      <span className="font-semibold">{ctx.money(Math.round(usd * (100 - pct)) / 100)}</span>
      <span className="ml-1 text-[0.75em] font-semibold uppercase tracking-wide opacity-80">{ctx.t("Trade")}</span>
    </>
  );
}

/** A signed-in, approved wholesale buyer's discount, read from their account (never in the page itself). */
function useTrade(data: StoreData, editor: boolean): number {
  const [pct, setPct] = useState(0);
  useEffect(() => {
    if (!data.wholesale || !data.token || editor) return;
    let gone = false;
    fetch(`/api/public/store/${data.token}/account`, { cache: "no-store", credentials: "same-origin" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (!gone && d?.wholesale?.status === "approved") setPct(Number(d.wholesale.discount) || 0); })
      .catch(() => {});
    return () => { gone = true; };
  }, [data.wholesale, data.token, editor]);
  return pct;
}

/** Add to cart straight from a product card; products with several options open their page to choose. */
function CardAdd({ p, ctx, soldOut }: { p: StoreProduct; ctx: Ctx; soldOut: boolean }) {
  const basket = useBasketMaybe();
  const [added, setAdded] = useState(false);
  if (!basket || soldOut) return null;
  const style: CSSProperties = { background: "var(--btn)", color: "var(--btn-text)", borderRadius: "var(--btn-radius)" };
  if (p.options.length !== 1) {
    return (
      <a href={href(ctx, `/products/${productSlug(p)}`)} className="mt-2 flex min-h-11 w-full items-center justify-center px-3 text-sm font-semibold no-underline" style={{ border: "1px solid var(--btn)", color: "var(--text)", borderRadius: "var(--btn-radius)" }}>
        {ctx.t("Choose options")}
      </a>
    );
  }
  const o = p.options[0];
  return (
    <button
      type="button"
      data-ob-add
      onClick={() => {
        basket.add({ key: `cat:${o.id}`, label: p.name, unit: o.price, max: o.left }, 1);
        setAdded(true);
        window.setTimeout(() => setAdded(false), 1600);
      }}
      className="mt-2 flex min-h-11 w-full items-center justify-center gap-1.5 border-0 px-3 text-sm font-semibold"
      style={style}
    >
      {added ? <>✓ {ctx.t("Added")}</> : ctx.t("Add to cart")}
    </button>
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

/** Scope a section's own CSS to it: rules get the section prefix, bare declarations apply to the section. */
export function scopeCss(raw: string, scope: string): string {
  const css = cleanCss(raw)
  if (!css.includes("{")) return `${scope}{${css}}`
  return css.replace(/([^{}@]+)\{([^{}]*)\}/g, (_m, sel: string, body: string) => {
    const scoped = sel
      .split(",")
      .map((x) => x.trim())
      .filter(Boolean)
      .map((x) => (x === ":scope" || x === "&" ? scope : `${scope} ${x}`))
      .join(", ")
    return `${scoped}{${body}}`
  })
}

// ---------- sections ----------
function renderSection(sec: Section, ctx: Ctx, isFirst: boolean): ReactNode {
  const st = sec.settings;
  switch (sec.type) {
    case "announcement_bar":
      return <AnnouncementBar sec={sec} ctx={ctx} />;
    case "header":
      return <HeaderBar sec={sec} ctx={ctx} />;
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
            {sec.blocks.filter((b) => b.on && (ctx.editor || s(b.settings.value) || s(b.settings.label))).map((b) => (
              <div key={b.id} className="flex flex-col items-center gap-1 p-4 text-center" style={{ background: "var(--surface)", border: "1px solid var(--border)" }}>
                <span className="text-2xl tabular-nums" style={HEAD_STYLE} data-countup>{s(b.settings.value) || (ctx.editor ? "—" : "")}</span>
                <span className="text-xs opacity-75">{s(b.settings.label) || (ctx.editor ? "Add a badge" : "")}</span>
              </div>
            ))}
          </Grid>
        </Wrap>
      );
    case "price_list":
      // Only stores with a built-in price list have one to show.
      if (!ctx.data.priceRows.length) return null;
      return (
        <Wrap>
          <div id="prices" className="flex scroll-mt-20 flex-col gap-4">
            <Heading text={s(st.heading)} size="Medium" />
            <Rich text={s(st.note)} ctx={ctx} className="text-sm opacity-80" />
            <PriceList rows={ctx.data.priceRows} dense={st.layout === "Table"} canOrder={ctx.doc.theme.basket} />
            {st.sample_kit !== false && (
              <p className="m-0 text-sm">
                {ctx.t(ctx.data.sampleKit.label)}: <strong>{ctx.money(ctx.data.sampleKit.price)}</strong>
              </p>
            )}
          </div>
        </Wrap>
      );
    case "featured_collection":
    case "main_collection": {
      const main = sec.type === "main_collection";
      const handle = main ? ctx.collection : s(st.collection) || "all";
      const searching = main && ctx.query !== undefined;
      const savingPage = main && handle === "saved";
      let list = searching ? searchProducts(ctx.data.products, ctx.query ?? "") : savingPage ? ctx.data.products.filter((p) => (ctx.saved ?? []).includes(p.id)) : ctx.data.products.filter((p) => handle === "all" || p.handle === handle);
      if (ctx.product) list = list.filter((p) => p.id !== ctx.product!.id);
      if (!main) list = list.slice(0, n(st.count, 4));
      // An empty row ("You may also like" with one product) is only useful to the owner.
      if (!main && !list.length && !ctx.editor) return null;
      const coll = ctx.data.collections.find((c) => c.handle === handle);
      return (
        <Wrap>
          <div className="flex flex-col gap-6">
            <Heading text={searching ? (ctx.query ? `${ctx.t("Search results for")} “${ctx.query}”` : ctx.t("Search")) : savingPage ? ctx.t("Saved items") : main ? (coll?.name ?? ctx.t("All products")) : s(st.heading)} size={main ? "Large" : "Medium"} tag={main && isFirst ? "h1" : "h2"} />
            {searching && <SearchForm ctx={ctx} big />}
            {main && !searching && !savingPage && st.filters !== false && ctx.data.collections.length > 0 && (
              <nav className="flex flex-wrap gap-2" aria-label="Collections">
                {[{ handle: "all", name: ctx.t("All") }, ...ctx.data.collections].map((c) => (
                  <a key={c.handle} href={href(ctx, `/collections/${c.handle}`)} aria-current={c.handle === handle ? "page" : undefined} className="inline-flex min-h-10 items-center px-4 text-sm no-underline" style={c.handle === handle ? { background: "var(--btn)", color: "var(--btn-text)", borderRadius: "var(--btn-radius)" } : { border: "1px solid var(--border)", color: "var(--text)", borderRadius: "var(--btn-radius)" }}>
                    {c.name}
                  </a>
                ))}
              </nav>
            )}
            {main && !savingPage && st.facets !== false && list.length > 1 ? (
              <CollectionFilters products={list} t={ctx.t} money={ctx.money} layout={st.facet_layout === "Sidebar" ? "Sidebar" : "Bar"} sync={!ctx.editor}>
                {(shown) => (
                  <Grid cols={Math.max(2, n(st.columns, 4) - (st.facet_layout === "Sidebar" ? 1 : 0))} className="gap-x-4 gap-y-8">
                    {shown.map((p) => <ProductCard key={p.id} p={p} ctx={ctx} />)}
                  </Grid>
                )}
              </CollectionFilters>
            ) : list.length ? (
              <Grid cols={n(st.columns, 4)} className="gap-x-4 gap-y-8">
                {list.map((p) => <ProductCard key={p.id} p={p} ctx={ctx} />)}
              </Grid>
            ) : (
              <p className="m-0 text-sm opacity-70">{searching ? (ctx.query ? ctx.t("Nothing matched. Try fewer or different words.") : ctx.t("Type what you are looking for.")) : savingPage ? ctx.t("Nothing saved yet. Tap the heart on a product to keep it here.") : ctx.t("No products here yet.")}</p>
            )}
            {!main && st.view_all !== false && list.length > 0 && (
              <div className="flex justify-center"><Btn label="View all" link={`/collections/${handle}`} outline ctx={ctx} /></div>
            )}
          </div>
        </Wrap>
      );
    }
    case "image_with_text":
      return <ImageWithText sec={sec} ctx={ctx} first={isFirst} />;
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
      return <MainProduct key={ctx.product?.id ?? "none"} sec={sec} ctx={ctx} />;
    case "featured_product": {
      const p = ctx.data.products.find((x) => x.id === st.product) ?? ctx.data.products[0];
      return <MainProduct key={p?.id ?? "none"} sec={sec} ctx={ctx} product={p} />;
    }
    case "slideshow":
      return <Slideshow sec={sec} ctx={ctx} first={isFirst} />;
    case "split_hero":
      return <SplitHero sec={sec} ctx={ctx} first={isFirst} />;
    case "multicolumn": {
      const cols = sec.blocks.filter((b) => b.on);
      const a = ALIGN[s(st.align)] ?? ALIGN.Center;
      const ratio = st.image_ratio === "Square" ? "aspect-square" : st.image_ratio === "Round" ? "aspect-square rounded-full" : "aspect-[16/10]";
      return (
        <Wrap>
          <div className="flex flex-col gap-8">
            {s(st.heading) && <div className={a.text}><Heading text={s(st.heading)} size="Medium" /></div>}
            <div className="grid grid-cols-1 gap-8 @2xl:grid-cols-2 @3xl:[grid-template-columns:repeat(var(--cols),minmax(0,1fr))]" style={{ "--cols": n(st.columns, 3) } as CSSProperties}>
              {cols.map((b) => (
                <div key={b.id} className={`flex flex-col gap-3 ${a.items} ${a.text}`}>
                  {s(b.settings.image) && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={s(b.settings.image)} alt="" loading="lazy" className={`w-full object-cover ${ratio} ${st.image_ratio === "Round" ? "max-w-40" : ""}`} />
                  )}
                  {s(b.settings.title) && <h3 className="m-0 text-lg font-semibold" style={{ fontFamily: "var(--heading-font)" }}>{s(b.settings.title)}</h3>}
                  <Rich text={s(b.settings.text)} ctx={ctx} className="text-sm opacity-85" />
                  {s(b.settings.link_label) && <a href={href(ctx, s(b.settings.link))} className="text-sm font-semibold underline underline-offset-4" style={{ color: "inherit" }}>{s(b.settings.link_label)}</a>}
                </div>
              ))}
            </div>
          </div>
        </Wrap>
      );
    }
    case "style_guide":
      return <StyleGuide sec={sec} ctx={ctx} />;
    case "process_steps":
      return <ProcessSteps sec={sec} ctx={ctx} />;
    case "wholesale_invite":
      return <WholesaleInvite sec={sec} ctx={ctx} />;
    case "collection_tabs":
      return <CollectionTabs sec={sec} ctx={ctx} />;
    case "collage": {
      const tiles = sec.blocks.filter((b) => b.on).slice(0, 3);
      if (!tiles.length) return null;
      const right = st.layout === "Right";
      return (
        <Wrap>
          <div className="flex flex-col gap-6">
            {s(st.heading) && <Heading text={s(st.heading)} size="Medium" />}
            <div className="grid grid-cols-1 gap-3 @2xl:grid-cols-2 @2xl:grid-rows-2">
              {tiles.map((b, i) => (
                <div key={b.id} className={`min-h-56 ${i === 0 ? `@2xl:row-span-2 @2xl:min-h-[460px] ${right && tiles.length > 1 ? "@2xl:col-start-2 @2xl:row-start-1" : ""}` : ""}`}>
                  <CollageTile b={b} ctx={ctx} />
                </div>
              ))}
            </div>
          </div>
        </Wrap>
      );
    }
    case "video":
      // Without a video there is nothing to play: buyers don't see an empty heading.
      if (!s(st.url) && !ctx.editor) return null;
      return (
        <Wrap>
          <div className={`mx-auto flex flex-col gap-6 ${st.full_width ? "" : "max-w-4xl"}`}>
            {s(st.heading) && <Heading text={s(st.heading)} size="Medium" />}
            <VideoPlayer url={s(st.url)} cover={s(st.cover)} label={s(st.description) || s(st.heading) || "Video"} editor={!!ctx.editor} />
          </div>
        </Wrap>
      );
    case "collection_list": {
      const chosen = sec.blocks.filter((b) => b.on);
      const items = (chosen.length
        ? chosen.map((b) => ({ handle: s(b.settings.collection) || "all", image: s(b.settings.image) }))
        : ctx.data.collections.slice(0, n(st.count, 8)).map((c) => ({ handle: c.handle, image: "" }))
      ).map((c) => {
        const name = c.handle === "all" ? "All products" : (ctx.data.collections.find((x) => x.handle === c.handle)?.name ?? "");
        const first = ctx.data.products.find((p) => (c.handle === "all" || p.handle === c.handle) && p.image);
        return { ...c, name, image: c.image || first?.image || "" };
      }).filter((c) => c.name);
      // A "shop by category" row with one tile looks empty: hide it on the
      // live store until there are at least two categories to show.
      const tooFew = !chosen.length && items.length < 2;
      if (!items.length || (tooFew && !ctx.editor)) return null;
      return (
        <Wrap>
          <div className="flex flex-col gap-6">
            <Heading text={s(st.heading)} size="Medium" />
            {tooFew && <p className="m-0 rounded-lg border border-dashed p-3 text-xs opacity-70">Only one category so far, so buyers won&apos;t see this section. Give your products categories in Products, or pick collections in this section.</p>}
            <Grid cols={n(st.columns, 4)} className="gap-4">
              {items.map((c, i) => (
                <a key={`${c.handle}-${i}`} href={href(ctx, `/collections/${c.handle}`)} className="group flex flex-col gap-2 no-underline" style={{ color: "var(--text)" }}>
                  <div className="aspect-square w-full overflow-hidden" style={{ background: "var(--surface)" }}>
                    {c.image && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={c.image} alt="" loading="lazy" className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]" />
                    )}
                  </div>
                  <span className="text-sm font-medium">{c.name} →</span>
                </a>
              ))}
            </Grid>
          </div>
        </Wrap>
      );
    }
    case "contact_form":
    case "newsletter":
      return <StoreForm sec={sec} ctx={ctx} />;
    case "main_page": {
      const pg = ctx.page;
      if (!pg) return <Wrap><p className="m-0 text-sm opacity-70">This shows one of your pages. Add pages in Online store › Pages.</p></Wrap>;
      return (
        <Wrap>
          <article className={`mx-auto flex flex-col gap-6 ${st.width === "Wide" ? "max-w-5xl" : "max-w-3xl"}`}>
            <Heading text={pg.title} size="Large" tag="h1" />
            <Rich text={pg.body} ctx={ctx} className="text-base" />
          </article>
        </Wrap>
      );
    }
    case "main_blog":
    case "blog_posts": {
      const main = sec.type === "main_blog";
      const posts = ctx.data.content.posts.filter((p) => !ctx.post || p.id !== ctx.post.id).slice(0, main ? 200 : n(st.count, 3));
      if (!posts.length) return main ? <Wrap><Heading text={ctx.t("Blog")} size="Large" tag="h1" /><p className="mt-4 text-sm opacity-70">{ctx.t("No posts yet.")}</p></Wrap> : null;
      return (
        <Wrap>
          <div className="flex flex-col gap-6">
            <Heading text={main ? ctx.t("Blog") : s(st.heading)} size={main ? "Large" : "Medium"} tag={main ? "h1" : "h2"} />
            <div className="grid grid-cols-1 gap-8 @2xl:grid-cols-2 @3xl:[grid-template-columns:repeat(var(--cols),minmax(0,1fr))]" style={{ "--cols": main ? n(st.columns, 3) : Math.min(3, posts.length) } as CSSProperties}>
              {posts.map((p) => (
                <a key={p.id} href={href(ctx, `/blogs/news/${p.handle}`)} className="group flex flex-col gap-3 no-underline" style={{ color: "var(--text)" }}>
                  <div className="aspect-[16/10] w-full overflow-hidden" style={{ background: p.image ? `${cssUrl(p.image)} center/cover` : "var(--gradient)" }} />
                  {st.show_date !== false && <time dateTime={p.published_at} className="text-xs opacity-70">{new Date(p.published_at).toLocaleDateString(ctx.data.lang && ctx.data.lang !== "en" ? ctx.data.lang : "en-GB", { day: "numeric", month: "long", year: "numeric" })}</time>}
                  <h3 className="m-0 text-xl leading-snug group-hover:underline" style={HEAD_STYLE}>{p.title}</h3>
                  {p.excerpt && <p className="m-0 text-sm opacity-80">{p.excerpt}</p>}
                </a>
              ))}
            </div>
          </div>
        </Wrap>
      );
    }
    case "main_article": {
      const p = ctx.post;
      if (!p) return <Wrap><p className="m-0 text-sm opacity-70">This shows one blog post. Write posts in Online store › Blog posts.</p></Wrap>;
      return (
        <Wrap>
          <article className="mx-auto flex max-w-3xl flex-col gap-5">
            <a href={href(ctx, "/blogs/news")} className="text-sm opacity-75" style={{ color: "inherit" }}>← {ctx.t("Blog")}</a>
            <Heading text={p.title} size="Large" tag="h1" />
            <p className="m-0 text-sm opacity-70">
              <time dateTime={p.published_at}>{new Date(p.published_at).toLocaleDateString(ctx.data.lang && ctx.data.lang !== "en" ? ctx.data.lang : "en-GB", { day: "numeric", month: "long", year: "numeric" })}</time>
              {st.show_author !== false && p.author ? ` · ${p.author}` : ""}
            </p>
            {st.show_image !== false && p.image && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={p.image} alt="" className="w-full object-cover" />
            )}
            <Rich text={p.body} ctx={ctx} className="text-base" />
            {p.tags.length > 0 && <p className="m-0 text-xs opacity-70">{ctx.t("Tags:")} {p.tags.join(", ")}</p>}
          </article>
        </Wrap>
      );
    }
    case "footer":
      return st.style === "Simple" ? <SimpleFooter sec={sec} ctx={ctx} /> : <PremiumFooter sec={sec} ctx={ctx} />;
    default:
      return null;
  }
}


function FooterBlocks({ sec, ctx }: { sec: Section; ctx: Ctx }) {
  const store = ctx.doc.store;
  const wa = waLink(ctx, "Hi!");
  return (
    <>
      {sec.blocks.filter((b) => b.on && b.type !== "brand" && (b.type !== "contact" || ctx.editor || hasContact(ctx))).map((b) => (
        <div key={b.id} className="flex flex-col gap-3">
          {s(b.settings.heading) && <h2 className="m-0 text-[13px] font-semibold uppercase tracking-[0.12em]">{s(b.settings.heading)}</h2>}
          {b.type === "text" && <Rich text={s(b.settings.text)} ctx={ctx} className="text-sm opacity-75" />}
          {b.type === "links" && b.settings.source !== "Lines below" && (
            <MenuList items={b.settings.source === "Main menu" ? ctx.data.content.menus.main : ctx.data.content.menus.footer} ctx={ctx} />
          )}
          {b.type === "links" && b.settings.source === "Lines below" && (
            <ul className="m-0 flex list-none flex-col gap-2.5 p-0 text-sm">
              {s(b.settings.items).split("\n").map((line, i) => {
                const [label, link = ""] = line.split("|").map((x) => x.trim());
                const safe = /^(\/[A-Za-z0-9\-_/]*|#[A-Za-z0-9\-_]+|https:\/\/[^\s"'<>]+|mailto:[^\s"'<>]+)$/.test(link) ? link : "#";
                return label ? <li key={i}><a href={href(ctx, safe)} className="no-underline opacity-75 transition-opacity hover:opacity-100" style={{ color: "inherit" }}>{label}</a></li> : null;
              })}
            </ul>
          )}
          {b.type === "contact" && (
            <div className="flex flex-col gap-2 text-sm opacity-75">
              {store.address && <span>{store.address}</span>}
              {store.hours && <span>{store.hours}</span>}
              {store.email && <a href={`mailto:${store.email}`} className="no-underline hover:underline" style={{ color: "inherit" }}>{store.email}</a>}
              {wa && <a href={wa} target="_blank" rel="noopener noreferrer" className="no-underline hover:underline" style={{ color: "inherit" }}>WhatsApp +{ctx.data.whatsapp}</a>}
              {store.instagram && <a href={`https://instagram.com/${store.instagram}`} target="_blank" rel="noopener noreferrer" className="no-underline hover:underline" style={{ color: "inherit" }}>@{store.instagram}</a>}
            </div>
          )}
        </div>
      ))}
    </>
  );
}

const SOCIAL_SHORT: Record<string, string> = { instagram: "IG", facebook: "f", youtube: "▶", tiktok: "TT", pinterest: "P", x: "X", linkedin: "in" };

function FooterNewsletter({ sec, ctx }: { sec: Section; ctx: Ctx }) {
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "done">("idle");
  const [err, setErr] = useState("");
  const token = ctx.base.startsWith("/c/") ? ctx.base.slice(3) : (ctx.data.token ?? "");
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (ctx.editor) return setErr("Forms send on your live store, not in the editor.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return setErr(ctx.t("Please enter a valid email."));
    setState("sending");
    setErr("");
    try {
      const res = await fetch(`/api/public/store/${token}/form`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, kind: "newsletter", page: typeof window !== "undefined" ? window.location.pathname : "" }) });
      const b = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(b?.error ?? ctx.t("Something went wrong. Please try again."));
      setState("done");
    } catch (x) {
      setErr(x instanceof Error ? x.message : String(x));
      setState("idle");
    }
  };
  const st = sec.settings;
  return (
    <div className="grid grid-cols-1 items-end gap-6 border-b py-10 @3xl:grid-cols-2 @3xl:py-14" style={{ borderColor: "color-mix(in srgb, currentColor 15%, transparent)" }}>
      <div className="flex flex-col gap-2">
        <p className="m-0 text-2xl font-semibold leading-tight @3xl:text-3xl" style={{ fontFamily: "var(--heading-font)" }}>{s(st.newsletter_heading)}</p>
        {s(st.newsletter_text) && <p className="m-0 text-sm opacity-70">{s(st.newsletter_text)}</p>}
      </div>
      {state === "done" ? (
        <p role="status" className="m-0 flex items-center gap-2 text-sm font-semibold">{ctx.doc.theme.polish && <Tick />}{ctx.t("Thank you!")}</p>
      ) : (
        <form onSubmit={submit} noValidate className="flex w-full flex-col gap-2">
          <div className="flex w-full items-stretch overflow-hidden border" style={{ borderColor: "color-mix(in srgb, currentColor 35%, transparent)", borderRadius: "var(--btn-radius)" }}>
            <label className="sr-only" htmlFor={`fn-${sec.id}`}>{ctx.t("Email")}</label>
            <input id={`fn-${sec.id}`} type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" placeholder={ctx.t("Email")} className="min-h-12 min-w-0 flex-1 bg-transparent px-4 text-base outline-none placeholder:opacity-60" style={{ color: "inherit" }} />
            <button type="submit" disabled={state === "sending"} className={`inline-flex min-h-12 shrink-0 items-center gap-2 px-5 text-sm font-semibold disabled:opacity-60 ${state === "sending" ? "ob-sending" : ""}`} style={{ background: "var(--btn)", color: "var(--btn-text)" }}>{ctx.doc.theme.polish && <Plane />}{ctx.t("Subscribe")}</button>
          </div>
          {err && <p role="alert" className="m-0 text-xs">{err}</p>}
        </form>
      )}
    </div>
  );
}

/** Is there anything to show in the footer's Contact block? */
function hasContact(ctx: Ctx): boolean {
  const st = ctx.doc.store;
  return Boolean(st.address || st.hours || st.email || st.instagram || waLink(ctx, "Hi!") || SOCIALS.some((k) => ctx.doc.theme.social[k]));
}

function PremiumFooter({ sec, ctx }: { sec: Section; ctx: Ctx }) {
  const st = sec.settings;
  const brand = sec.blocks.find((b) => b.on && b.type === "brand");
  const logo = s(ctx.doc.header.find((h) => h.type === "header")?.settings.logo_text) || ctx.data.content.prefs.title || ctx.data.title;
  const socials = SOCIALS.filter((k) => ctx.doc.theme.social[k]);
  // The starting list isn't a promise: it shows once the store can take payments, or when the owner writes their own.
  // Left as it came (or empty): show what the store really takes. Written by the owner: show theirs.
  const untouched = s(st.payments) === FOOTER_PAYMENTS || !s(st.payments).trim();
  const real = ctx.data.buyer?.pay ?? [];
  const pays = (untouched ? (ctx.data.checkout ? (ctx.data.buyer ? real.join(",") : FOOTER_PAYMENTS) : ctx.editor ? FOOTER_PAYMENTS : "") : s(st.payments)).split(",").map((x) => x.trim()).filter(Boolean).slice(0, 8);
  const year = new Date().getFullYear();
  const cols = sec.blocks.filter((b) => b.on && b.type !== "brand").length;
  return (
    <Wrap>
      {st.newsletter !== false && <FooterNewsletter sec={sec} ctx={ctx} />}
      <div className="grid grid-cols-1 gap-10 py-12 @2xl:grid-cols-2 @4xl:[grid-template-columns:1.6fr_repeat(var(--cols),minmax(0,1fr))]" style={{ "--cols": Math.max(1, cols) } as CSSProperties}>
        <div className="flex max-w-sm flex-col gap-4">
          <a href={href(ctx, "/")} className="text-2xl font-semibold tracking-tight no-underline" style={{ color: "inherit", fontFamily: "var(--heading-font)" }}>{logo}</a>
          {brand && s(brand.settings.text) && <Rich text={s(brand.settings.text)} ctx={ctx} className="text-sm leading-relaxed opacity-75" />}
          {socials.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {socials.map((k) => (
                <a key={k} href={ctx.doc.theme.social[k]} target="_blank" rel="noopener noreferrer" aria-label={SOCIAL_LABELS[k]} className="inline-flex size-10 items-center justify-center rounded-full border text-[12px] font-semibold no-underline transition-colors hover:bg-[color-mix(in_srgb,currentColor_12%,transparent)]" style={{ color: "inherit", borderColor: "color-mix(in srgb, currentColor 30%, transparent)" }}>{SOCIAL_SHORT[k]}</a>
              ))}
            </div>
          )}
        </div>
        <FooterBlocks sec={sec} ctx={ctx} />
      </div>
      <div className="flex flex-col gap-4 border-t py-6 text-xs @3xl:flex-row @3xl:items-center @3xl:justify-between" style={{ borderColor: "color-mix(in srgb, currentColor 15%, transparent)" }}>
        <p className="m-0 opacity-70">{s(st.copyright) || `© ${year} ${logo}`}</p>
        {pays.length > 0 && (
          <ul aria-label={ctx.t("Payment methods")} className="m-0 flex list-none flex-wrap gap-1.5 p-0">
            {pays.map((x) => <li key={x} className="rounded-md border px-2 py-1 text-[11px] font-semibold opacity-80" style={{ borderColor: "color-mix(in srgb, currentColor 25%, transparent)" }}>{x}</li>)}
          </ul>
        )}
        {st.back_to_top !== false && (
          <a href="#top" onClick={(e) => { e.preventDefault(); if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "smooth" }); }} className="no-underline opacity-70 hover:opacity-100" style={{ color: "inherit" }}>↑ {ctx.t("Back to top")}</a>
        )}
      </div>
    </Wrap>
  );
}

function SimpleFooter({ sec, ctx }: { sec: Section; ctx: Ctx }) {
  const st = sec.settings;
      const store = ctx.doc.store;
      const wa = waLink(ctx, "Hi!");
      return (
        <Wrap>
          <div className="grid grid-cols-1 gap-8 py-6 text-sm @3xl:grid-cols-3">
            {sec.blocks.filter((b) => b.on).map((b) => (
              <div key={b.id} className="flex flex-col gap-3">
                {s(b.settings.heading) && <h2 className="m-0 text-base font-semibold">{s(b.settings.heading)}</h2>}
                {b.type === "text" && <Rich text={s(b.settings.text)} ctx={ctx} className="opacity-80" />}
                {b.type === "links" && b.settings.source !== "Lines below" && (
                  <MenuList items={b.settings.source === "Main menu" ? ctx.data.content.menus.main : ctx.data.content.menus.footer} ctx={ctx} />
                )}
                {b.type === "links" && b.settings.source === "Lines below" && (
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


function SocialIcons({ ctx, size = "size-8" }: { ctx: Ctx; size?: string }) {
  const list = SOCIALS.filter((k) => ctx.doc.theme.social[k]);
  if (!list.length) return null;
  return (
    <div className="flex items-center gap-1">
      {list.map((k) => (
        <a key={k} href={ctx.doc.theme.social[k]} target="_blank" rel="noopener noreferrer" aria-label={SOCIAL_LABELS[k]} className={`inline-flex ${size} items-center justify-center rounded-full text-[10px] font-bold no-underline opacity-80 hover:opacity-100`} style={{ color: "inherit" }}>
          {SOCIAL_SHORT[k]}
        </a>
      ))}
    </div>
  );
}

function AnnouncementBar({ sec, ctx }: { sec: Section; ctx: Ctx }) {
  const st = sec.settings;
  const items = sec.blocks.filter((b) => b.on && s(b.settings.text));
  const rotate = st.autoplay === true && items.length > 1;
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const secs = Math.min(10, Math.max(3, n(st.speed, 5)));
  useEffect(() => {
    if (!rotate || paused) return;
    const t = setInterval(() => setI((x) => (x + 1) % items.length), secs * 1000);
    return () => clearInterval(t);
  }, [rotate, paused, items.length, secs]);
  if (!items.length) return null;
  const one = (b: Block) => (s(b.settings.link) ? <a key={b.id} href={href(ctx, s(b.settings.link))} className="no-underline" style={{ color: "inherit" }}>{s(b.settings.text)}</a> : <span key={b.id}>{s(b.settings.text)}</span>);
  const social = st.social === true;
  const locale = st.country_selector === true || st.language_selector === true;
  const arrow = "inline-flex size-7 items-center justify-center rounded-full opacity-70 hover:opacity-100";
  return (
    <div className="mx-auto grid w-full max-w-[var(--page-width)] grid-cols-[1fr_auto_1fr] items-center gap-2 px-4 py-2 text-xs font-semibold uppercase tracking-[0.12em]">
      <div className="hidden justify-start normal-case tracking-normal @3xl:flex">{social && <SocialIcons ctx={ctx} />}</div>
      {rotate ? (
        <div className="col-span-3 flex items-center justify-center gap-2 text-center @3xl:col-span-1" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)} aria-roledescription="carousel">
          <button type="button" aria-label="Previous announcement" className={arrow} onClick={() => setI((x) => (x - 1 + items.length) % items.length)}>‹</button>
          <div aria-live="polite" className="min-w-0 flex-1 truncate">{one(items[i % items.length])}</div>
          <button type="button" aria-label="Next announcement" className={arrow} onClick={() => setI((x) => (x + 1) % items.length)}>›</button>
        </div>
      ) : (
        <div className="col-span-3 flex flex-wrap items-center justify-center gap-x-6 gap-y-1 text-center @3xl:col-span-1">{items.map(one)}</div>
      )}
      <div className="hidden justify-end normal-case tracking-normal @3xl:flex">{locale && <LocaleSwitch ctx={ctx} lang={st.language_selector === true} money={st.country_selector === true} />}</div>
    </div>
  );
}

const badge: CSSProperties = { background: "var(--btn)", color: "var(--btn-text)" };
function HeaderSaved({ ctx }: { ctx: Ctx }) {
  const count = (ctx.saved ?? []).filter((id) => ctx.data.products.some((p) => p.id === id)).length;
  return (
    <a href={href(ctx, "/saved")} aria-label={`${ctx.t("Saved items")}${count ? ` (${count})` : ""}`} className="relative inline-flex size-11 items-center justify-center no-underline" style={{ color: "var(--text)" }}>
      <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 21s-7.5-4.6-9.6-9.3C.9 8.2 3 4.5 6.6 4.5c2.1 0 3.6 1.2 4.4 2.6.8-1.4 2.3-2.6 4.4-2.6 3.6 0 5.7 3.7 4.2 7.2C19.5 16.4 12 21 12 21z" /></svg>
      {count > 0 && <span className="absolute right-0.5 top-0.5 min-w-[18px] rounded-full px-1 text-center text-[10px] font-bold leading-[18px]" style={badge}>{count}</span>}
    </a>
  );
}
function HeaderBasket({ ctx }: { ctx: Ctx }) {
  const basket = useBasketMaybe();
  const count = basket ? basket.lines.reduce((n2, l) => n2 + l.qty, 0) : 0;
  return (
    <button type="button" onClick={() => basket?.open()} disabled={!count} aria-label={`${ctx.t("Cart")}${count ? ` (${count})` : ""}`} className="relative inline-flex size-11 items-center justify-center border-0 bg-transparent p-0 disabled:opacity-60" style={{ color: "var(--text)" }}>
      <svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M6 7h12l-1 13H7L6 7Z" /><path d="M9 7a3 3 0 0 1 6 0" /></svg>
      {count > 0 && <span className="absolute right-0.5 top-0.5 min-w-[18px] rounded-full px-1 text-center text-[10px] font-bold leading-[18px]" style={badge}>{count}</span>}
    </button>
  );
}

function HeaderBar({ sec, ctx }: { sec: Section; ctx: Ctx }) {
  const st = sec.settings;
  const fromMenu = st.menu !== "Links in this section";
  const links = (fromMenu ? ctx.data.content.menus.main.map((m, i) => ({ id: `m${i}`, on: true, type: "link", settings: { label: m.label, link: m.link } })) : sec.blocks).filter((b) => b.on && s(b.settings.label));
  const pos = s(st.logo_position) || "Left";
  const top = pos === "Top left" || pos === "Top center";
  const center = pos === "Center" || pos === "Top center";
  const drawer = st.menu_type === "Drawer";
  const mobileCenter = st.mobile_logo === "Center";
  const lang = st.language_selector !== false;
  const money = st.country_selector !== false;
  const logoH = Math.min(120, Math.max(24, n(st.logo_height, 56)));
  const schemes = ctx.doc.theme.schemes;
  const ms = schemes[typeof st.menu_scheme === "number" ? st.menu_scheme : 0] ?? schemes[0];

  const logo = (
    <a href={href(ctx, "/")} className={`flex flex-col no-underline ${center ? "items-center" : "items-start"} ${mobileCenter ? "@max-3xl:absolute @max-3xl:left-1/2 @max-3xl:-translate-x-1/2 @max-3xl:items-center" : ""}`} style={{ color: "var(--text)" }}>
      {s(st.logo) ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={s(st.logo)} alt={s(st.logo_text) || ctx.data.title} className="w-auto" style={{ maxHeight: logoH }} />
      ) : (
        <span className="whitespace-nowrap text-2xl" style={HEAD_STYLE}>{s(st.logo_text) || ctx.data.title}</span>
      )}
      {s(st.tagline) && <span className="whitespace-nowrap text-[10px] uppercase tracking-[0.18em] opacity-70">{s(st.tagline)}</span>}
    </a>
  );
  const nav = (cls: string, color = "var(--text)") => (
    <nav aria-label="Main menu" className={`ob-nav ${cls}`}>
      {links.map((b) => <a key={b.id} href={href(ctx, s(b.settings.link))} className="no-underline hover:underline" style={{ color }}>{s(b.settings.label)}</a>)}
    </nav>
  );
  const icons = (
    <div className="hidden items-center gap-2 @3xl:flex">
      {st.search !== false && <a href={href(ctx, "/search")} aria-label={ctx.t("Search")} className="inline-flex size-11 items-center justify-center no-underline" style={{ color: "var(--text)" }}><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="7" /><path d="M21 21l-4.3-4.3" /></svg></a>}
      {(lang || money) && <LocaleSwitch ctx={ctx} lang={lang} money={money} />}
      <HeaderSaved ctx={ctx} />
      {ctx.doc.theme.basket && <HeaderBasket ctx={ctx} />}
    </div>
  );
  const menuButton = (
    <details className={`relative ${drawer ? "" : "@3xl:hidden"} ${mobileCenter ? "@max-3xl:order-first" : ""}`}>
      <summary aria-label="Menu" className="flex size-11 cursor-pointer list-none items-center justify-center text-xl">☰</summary>
      <div className={`absolute top-12 z-40 flex min-w-56 flex-col rounded-xl p-2 shadow-xl ${mobileCenter ? "left-0" : "right-0"}`} style={{ background: "var(--bg)", border: "1px solid var(--border)" }}>
        {links.map((b) => <a key={b.id} href={href(ctx, s(b.settings.link))} className="min-h-11 px-3 py-3 text-sm no-underline" style={{ color: "var(--text)" }}>{s(b.settings.label)}</a>)}
        {st.search !== false && <div className="px-1 py-2"><SearchForm ctx={ctx} /></div>}
        {(lang || money) && <div className="px-3 py-2"><LocaleSwitch ctx={ctx} lang={lang} money={money} /></div>}
      </div>
    </details>
  );
  const navCls = "hidden flex-wrap gap-x-6 gap-y-2 text-sm uppercase tracking-[0.12em] @3xl:flex";

  if (top) {
    return (
      <>
        <Wrap>
          <div className={`relative flex items-center gap-4 ${center ? "@3xl:justify-center" : "justify-between"} justify-between`}>
            {logo}
            <div className={`flex items-center gap-1 ${center ? "@3xl:absolute @3xl:right-0" : ""}`}>{icons}{menuButton}</div>
          </div>
        </Wrap>
        {!drawer && links.length > 0 && (
          <div className="mt-3 hidden @3xl:block" style={{ background: ms[0], color: ms[1], borderTop: `1px solid color-mix(in srgb, ${ms[1]} 14%, transparent)` }}>
            <Wrap>{nav(`${navCls} py-3 ${center ? "justify-center" : ""}`, ms[1])}</Wrap>
          </div>
        )}
      </>
    );
  }
  if (pos === "Middle left") {
    return (
      <Wrap>
        <div className="relative flex items-center gap-8">
          {logo}
          {!drawer && nav(navCls)}
          <div className="ml-auto flex items-center gap-1">{icons}{menuButton}</div>
        </div>
      </Wrap>
    );
  }
  return (
    <Wrap>
      <div className={`relative flex items-center justify-between gap-6 ${pos === "Center" ? "@3xl:flex-col @3xl:gap-3" : ""}`}>
        {logo}
        {!drawer && nav(navCls)}
        <div className={`flex items-center gap-1 ${pos === "Center" ? "@3xl:absolute @3xl:right-0 @3xl:top-0" : ""}`}>{icons}{menuButton}</div>
      </div>
    </Wrap>
  );
}

function ImageWithText({ sec, ctx, first }: { sec: Section; ctx: Ctx; first: boolean }) {
  const st = sec.settings;
  const img = s(st.image);
  const second = st.placement === "Image second";
  const mobileSecond = st.mobile_image === "Image second";
  const adapt = (s(st.image_height) || "Adapt to image") === "Adapt to image";
  const minH = st.image_height === "Small" ? 280 : st.image_height === "Large" ? 560 : 420;
  const cols = st.image_width === "Small" ? "@3xl:grid-cols-[2fr_3fr]" : st.image_width === "Large" ? "@3xl:grid-cols-[3fr_2fr]" : "@3xl:grid-cols-2";
  const colsSecond = st.image_width === "Small" ? "@3xl:grid-cols-[3fr_2fr]" : st.image_width === "Large" ? "@3xl:grid-cols-[2fr_3fr]" : "@3xl:grid-cols-2";
  const shape = st.image_shape === "Rounded" ? { borderRadius: 24 } : st.image_shape === "Arch" ? { borderRadius: "999px 999px 16px 16px" } : st.image_shape === "Circle" ? { borderRadius: "50%", aspectRatio: "1 / 1" } : {};
  const layout = s(st.layout) || "Card";
  const justify = st.content_position === "Top" ? "justify-start" : st.content_position === "Bottom" ? "justify-end" : "justify-center";
  const imageEl = adapt && img ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={img} alt="" className="block h-auto w-full object-cover" style={shape} loading="lazy" />
  ) : (
    <div className="h-full w-full" style={{ minHeight: minH, background: img ? `${cssUrl(img)} center/cover` : "var(--gradient)", ...shape }} role={img ? "img" : undefined} aria-label={img ? "Photo" : undefined} />
  );
  const overlap = layout === "Overlap";
  const body = (
    <div className={`grid grid-cols-1 items-stretch ${second ? colsSecond : cols} ${layout === "Card" ? "overflow-hidden" : "gap-8 @3xl:gap-12"}`} style={layout === "Card" ? { border: "1px solid var(--border)" } : undefined}>
      <div className={`${second ? "@3xl:order-2" : "@3xl:order-1"} ${mobileSecond ? "order-2" : "order-1"} ${st.image_shape === "Circle" ? "flex items-center justify-center" : ""}`}>{imageEl}</div>
      <div
        className={`relative flex flex-col ${justify} ${second ? "@3xl:order-1" : "@3xl:order-2"} ${mobileSecond ? "order-1" : "order-2"} ${layout === "Card" ? "p-8 @3xl:p-12" : "py-2"} ${overlap ? (second ? "@3xl:-mr-24 @3xl:z-[1]" : "@3xl:-ml-24 @3xl:z-[1]") : ""}`}
      >
        <div className={overlap ? "p-8 shadow-xl @3xl:p-10" : ""} style={overlap ? { background: "var(--surface)", borderRadius: 16, alignSelf: "center" } : undefined}>
          <ContentBlocks blocks={sec.blocks} ctx={ctx} align={s(st.align)} first={first} />
        </div>
      </div>
    </div>
  );
  return st.width === "Full width" ? <div className="w-full">{body}</div> : <Wrap>{body}</Wrap>;
}

/** Under the buy buttons: stock, when it ships, shipping prices, ways to pay and bulk pricing, from the store's own settings. */
function BuyerPanel({ ctx, option, name }: { ctx: Ctx; option: StoreProduct["options"][number]; name: string }) {
  const b = ctx.data.buyer;
  const row = "flex items-start gap-2.5 text-sm";
  const tick = <span aria-hidden="true" className="mt-0.5 inline-flex size-4 shrink-0 items-center justify-center rounded-full text-[10px]" style={{ background: "var(--btn)", color: "var(--btn-text)" }}>✓</span>;
  const low = option.left !== undefined && option.left > 0 && option.left <= 5;
  const wa = ctx.data.whatsapp ? `https://wa.me/${ctx.data.whatsapp}?text=${encodeURIComponent(`Hi, I'd like wholesale prices for ${name}.`)}` : null;
  return (
    <div className="mt-1 flex flex-col gap-3 p-4" style={{ border: "1px solid var(--border)", borderRadius: "var(--radius)", background: "var(--surface)" }}>
      <p className={row} style={{ margin: 0 }}>
        <span aria-hidden="true" className="mt-1.5 size-2 shrink-0 rounded-full" style={{ background: option.soldOut ? "#c2410c" : low ? "#d97706" : "#16a34a" }} />
        <span><b>{option.soldOut ? ctx.t("Sold out") : low ? `${ctx.t("Only")} ${option.left} ${ctx.t("left")}` : ctx.t("In stock")}</b>{!option.soldOut && b?.processing ? ` · ${ctx.t("Ships in")} ${b.processing}` : ""}</span>
      </p>
      {!!b?.rates.length && (
        <div className={row}>
          {tick}
          <span>
            {b.rates.map((r, i) => (
              <span key={i} className="block">
                <b>{r.name}</b>: {r.free ? ctx.t("Free") : `${ctx.money(r.from)}${r.perKg ? ` ${ctx.t("first kg")}, +${ctx.money(r.perKg)}/${ctx.t("kg")}` : ""}`}
                {r.days ? ` · ${r.days}` : ""}
                {r.freeOver ? ` · ${ctx.t("free over")} ${ctx.money(r.freeOver)}` : ""}
              </span>
            ))}
            <span className="block text-xs opacity-70">{ctx.t("Customs clearance can add a few days in your country.")}{b.feePct ? ` ${b.feeLabel || ctx.t("Payment fee")}: ${b.feePct}%.` : ""}</span>
          </span>
        </div>
      )}
      {!!b?.pay.length && (
        <div className="flex flex-wrap items-center gap-1.5" aria-label={ctx.t("Ways to pay")}>
          <span className="mr-1 text-xs opacity-70">{ctx.t("Secure checkout")}</span>
          {b.pay.map((x) => (
            <span key={x} className="rounded-md px-2 py-1 text-[11px] font-semibold" style={{ background: "var(--bg)", border: "1px solid var(--border)", color: "var(--text)" }}>{x}</span>
          ))}
        </div>
      )}
      {!!b?.bulk.length && (
        <div className="text-sm">
          <p className="m-0 mb-1.5 font-semibold">{ctx.t("Buy more, save more")}</p>
          <div className="grid grid-cols-4 gap-1.5 text-center">
            {b.bulk.map((t) => (
              <span key={t.min} className="rounded-md px-1 py-1.5" style={{ background: "var(--bg)", border: "1px solid var(--border)" }}>
                <b className="block">{t.pct}% {ctx.t("off")}</b>
                <span className="text-xs opacity-70">{t.min}+ {ctx.t("pieces")}</span>
              </span>
            ))}
          </div>
          <p className="m-0 mt-1.5 text-xs opacity-70">{ctx.t("Any mix of lengths and textures. Applied in the basket.")}</p>
        </div>
      )}
      {ctx.data.wholesale ? (
        !(ctx.trade && ctx.trade > 0) && <a href={href(ctx, "/wholesale")} className="text-sm font-semibold" style={{ color: "var(--text)" }}>{ctx.t("Trade buyer? Apply for wholesale prices")} →</a>
      ) : wa && <a href={wa} target="_blank" rel="noopener noreferrer" className="text-sm font-semibold" style={{ color: "var(--text)" }}>{ctx.t("Buying wholesale? Ask for bulk prices")} →</a>}
    </div>
  );
}

function MainProduct({ sec, ctx, product }: { sec: Section; ctx: Ctx; product?: StoreProduct }) {
  const p = product ?? ctx.product;
  const { add, lines } = useBasket();
  const buyRef = useRef<HTMLButtonElement | null>(null);
  // Start on the first option that can be ordered.
  const [opt, setOpt] = useState(() => Math.max(0, p?.options.findIndex((x) => !x.soldOut) ?? 0));
  const [picked, setQty] = useState(1);
  if (!p) return <Wrap><p className="m-0 text-sm opacity-70">This page shows a product. Add products in Products & stock to see one here.</p></Wrap>;
  const o = p.options[Math.min(opt, p.options.length - 1)];
  const right = sec.settings.media === "Right";
  // Counted stock, less what is already in the basket.
  const room = o.left === undefined ? 999 : Math.max(0, o.left - (lines.find((l) => l.key === `cat:${o.id}`)?.qty ?? 0));
  const qty = Math.max(1, Math.min(picked, room));
  const label = p.options.length > 1 ? `${p.name} (${o.name})` : p.name;
  const wa = waLink(ctx, o.soldOut ? `Hi, ${label} is sold out in your store. When will it be back?` : `Hi, I'd like to order:\n${qty} x ${label}\nPlease send me the total with shipping.`);
  return (
    <Wrap>
      <div className="grid grid-cols-1 gap-8 @3xl:grid-cols-2 @3xl:gap-14" data-ob-product>
        <div className={`ob-img relative aspect-square w-full overflow-hidden ${right ? "@3xl:order-2" : ""}`} style={{ background: "var(--surface)" }}>
          {p.image && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={p.image} alt={p.name} className="h-full w-full object-cover" />
          )}
          {ctx.doc.theme.polish && <SaveHeart id={p.id} label={p.name} className="absolute right-3 top-3" />}
        </div>
        <div className="flex flex-col gap-5">
          {sec.blocks.filter((b) => b.on).map((b) => {
            switch (b.type) {
              case "title":
                return product ? (
                  <h2 key={b.id} className="m-0 text-3xl leading-tight @3xl:text-4xl" style={HEAD_STYLE}><a href={href(ctx, `/products/${productSlug(p)}`)} className="no-underline" style={{ color: "inherit" }}>{p.name}</a></h2>
                ) : <h1 key={b.id} className="m-0 text-3xl leading-tight @3xl:text-4xl" style={HEAD_STYLE}>{p.name}</h1>;
              case "price":
                return <p key={b.id} className="m-0 text-xl"><Price usd={o.price} ctx={ctx} />{o.soldOut && <span className="ml-3 px-2 py-1 align-middle text-xs font-semibold" style={{ background: "var(--text)", color: "var(--bg)", borderRadius: "var(--btn-radius)" }}>{ctx.t("Sold out")}</span>}</p>;
              case "variant_picker":
                return p.options.length > 1 ? (
                  <fieldset key={b.id} className="m-0 flex flex-col gap-2 border-0 p-0">
                    <legend className="mb-2 text-sm opacity-80">{ctx.t("Option")}</legend>
                    <div className="flex flex-wrap gap-2">
                      {p.options.map((x, i) => (
                        <button key={x.id} type="button" aria-pressed={i === opt} onClick={() => setOpt(i)} className="min-h-10 px-4 text-sm" style={i === opt ? { background: "var(--btn)", color: "var(--btn-text)", borderRadius: "var(--btn-radius)", border: "1px solid var(--btn)" } : { border: "1px solid var(--border)", borderRadius: "var(--btn-radius)", background: "transparent", color: "var(--text)" }}>
                          {x.soldOut ? <><s className="opacity-60">{x.name}</s> · {ctx.t("Sold out")}</> : x.name}
                        </button>
                      ))}
                    </div>
                  </fieldset>
                ) : null;
              case "buy_buttons":
                return (
                  <div key={b.id} className="flex flex-col gap-3">
                    {!o.soldOut && <div className="flex items-center gap-3">
                      <span className="text-sm opacity-80">{ctx.t("Quantity")}</span>
                      <div className="flex items-center" style={{ border: "1px solid var(--border)" }}>
                        <button type="button" aria-label="Fewer" onClick={() => setQty(Math.max(1, qty - 1))} className="size-11 border-0 bg-transparent text-lg" style={{ color: "var(--text)" }}>−</button>
                        <span className="w-10 text-center" aria-live="polite">{qty}</span>
                        <button type="button" aria-label="More" disabled={qty >= room} onClick={() => setQty(Math.min(room, qty + 1))} className="size-11 border-0 bg-transparent text-lg disabled:cursor-not-allowed disabled:opacity-30" style={{ color: "var(--text)" }}>+</button>
                      </div>
                      {o.left !== undefined && qty >= room && <span className="text-sm opacity-80" role="status">{o.left} {ctx.t("in stock")}</span>}
                    </div>}
                    {ctx.doc.theme.basket && <button ref={buyRef} data-ob-add type="button" disabled={o.soldOut || room < 1} onClick={() => add({ key: `cat:${o.id}`, label, unit: o.price, max: o.left }, qty)} className="min-h-12 border-0 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50" style={{ background: "var(--btn)", color: "var(--btn-text)", borderRadius: "var(--btn-radius)" }}>
                      {ctx.t(o.soldOut ? "Sold out" : "Add to cart")}
                    </button>}
                    {sec.settings.whatsapp !== false && wa && (
                      <a href={wa} target="_blank" rel="noopener noreferrer" className="flex min-h-12 items-center justify-center bg-[#25D366] text-sm font-semibold text-[#062b14] no-underline" style={{ borderRadius: "var(--btn-radius)" }}>{ctx.t(o.soldOut ? "Ask on WhatsApp" : "Order on WhatsApp")}</a>
                    )}
                    <BuyerPanel ctx={ctx} option={o} name={p.name} />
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
        {/* Once something is in the basket, its own bar (with Checkout) takes the bottom of the screen. */}
        {ctx.doc.theme.polish && ctx.doc.theme.basket && !ctx.editor && !o.soldOut && room > 0 && lines.length === 0 && (
          <StickyBuyBar watch={buyRef} raised={false}>
            <span className="min-w-0 flex-1 truncate text-sm">{p.name}<span className="block text-xs opacity-70">{ctx.money(o.price)}</span></span>
            <button type="button" data-ob-add onClick={() => add({ key: `cat:${o.id}`, label, unit: o.price, max: o.left }, qty)} className="min-h-11 shrink-0 border-0 px-5 text-sm font-semibold" style={{ background: "var(--btn)", color: "var(--btn-text)", borderRadius: "var(--btn-radius)" }}>{ctx.t("Add to cart")}</button>
          </StickyBuyBar>
        )}
      </div>
    </Wrap>
  );
}

function LocaleSwitch({ ctx, lang = true, money = true }: { ctx: Ctx; lang?: boolean; money?: boolean }) {
  const m = ctx.data.content.markets;
  const i18n = useStoreI18n();
  const { currency, setCurrency } = i18n;
  const currencies = money ? i18n.currencies : [];
  const langs = lang ? (m?.languages ?? []) : [];
  if (!langs.length && !currencies.length) return null;
  const pick = "h-9 max-w-36 rounded-lg border bg-transparent px-2 text-xs";
  const style = { borderColor: "var(--border)", color: "var(--text)" };
  const goLang = (code: string) => {
    if (ctx.editor || typeof window === "undefined") return;
    const u = new URL(window.location.href);
    if (code === "en") u.searchParams.delete("lang");
    else u.searchParams.set("lang", code);
    window.location.href = u.toString();
  };
  return (
    <div className="flex items-center gap-2">
      {langs.length > 0 && (
        <label className="flex items-center">
          <span className="sr-only">{ctx.t("Language")}</span>
          <select value={ctx.data.lang ?? "en"} onChange={(e) => goLang(e.target.value)} className={pick} style={style}>
            <option value="en">English</option>
            {langs.map((c) => <option key={c} value={c}>{languageOf(c)?.native ?? c}</option>)}
          </select>
        </label>
      )}
      {currencies.length > 0 && (
        <label className="flex items-center">
          <span className="sr-only">{ctx.t("Currency")}</span>
          <select value={currency} onChange={(e) => setCurrency(e.target.value)} className={pick} style={style} title={ctx.t("Prices are in US dollars. Converted prices are approximate; you pay in US dollars.")}>
            <option value="USD">USD $</option>
            {currencies.map((c) => <option key={c.code} value={c.code}>{c.code}</option>)}
          </select>
        </label>
      )}
    </div>
  );
}

function MenuList({ items, ctx }: { items: MenuItem[]; ctx: Ctx }) {
  return (
    <ul className="m-0 flex list-none flex-col gap-2 p-0">
      {items.map((m, i) => <li key={i}><a href={href(ctx, m.link)} className="no-underline opacity-80 hover:underline" style={{ color: "inherit" }}>{m.label}</a></li>)}
    </ul>
  );
}

function WhatsAppFloat({ ctx }: { ctx: Ctx }) {
  const w = ctx.data.content.embeds.whatsapp;
  const url = waLink(ctx, w.message);
  if (!w.on || !url) return null;
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" aria-label={w.label || ctx.t("Chat on WhatsApp")} className={`fixed bottom-5 z-40 flex min-h-14 items-center gap-2 rounded-full bg-[#25D366] px-4 text-sm font-semibold text-[#062b14] no-underline shadow-lg ${w.position === "Left" ? "left-5" : "right-5"} ${ctx.editor ? "!absolute" : ""}`}>
      <svg aria-hidden viewBox="0 0 24 24" className="size-6" fill="currentColor"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8s-.4-.1-.6.1-.7.8-.8 1-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.3-.4.7-1.3a.5.5 0 0 0 0-.4l-.8-1.9c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6a2.7 2.7 0 0 0 1.8-1.3 2.2 2.2 0 0 0 .2-1.3c-.1-.1-.3-.2-.5-.3Z" /></svg>
      {w.label && <span>{w.label}</span>}
    </a>
  );
}

/** Google Analytics 4 and Meta Pixel, from ids checked to be ids. */
function Analytics({ ctx }: { ctx: Ctx }) {
  const { ga4, meta_pixel } = ctx.data.content.prefs;
  if (ctx.editor || ctx.data.previewTheme) return null;
  return (
    <>
      {/^G-[A-Z0-9]{4,15}$/.test(ga4) && (
        <>
          <Script src={`https://www.googletagmanager.com/gtag/js?id=${ga4}`} strategy="afterInteractive" />
          <Script id="ga4" strategy="afterInteractive">{`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag('js',new Date());gtag('config','${ga4}');`}</Script>
        </>
      )}
      {/^\d{8,20}$/.test(meta_pixel) && (
        <Script id="meta-pixel" strategy="afterInteractive">{`!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init','${meta_pixel}');fbq('track','PageView');`}</Script>
      )}
    </>
  );
}

// ---------- new sections ----------
function Slideshow({ sec, ctx, first }: { sec: Section; ctx: Ctx; first: boolean }) {
  const slides = sec.blocks.filter((b) => b.on);
  const st = sec.settings;
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const auto = st.autoplay !== false && !ctx.editor && slides.length > 1;
  const speed = n(st.speed, 5);
  useEffect(() => {
    if (!auto || paused) return;
    const t = setInterval(() => setI((x) => (x + 1) % slides.length), speed * 1000);
    return () => clearInterval(t);
  }, [auto, paused, speed, slides.length]);
  if (!slides.length) return null;
  const cur = slides[i % slides.length];
  const ov = n(st.overlay, 30) / 100;
  const shade = `linear-gradient(rgba(0,0,0,${ov}),rgba(0,0,0,${ov}))`;
  const img = s(cur.settings.image);
  const h = st.height === "Small" ? "min-h-[280px] @3xl:min-h-[360px]" : st.height === "Large" ? "min-h-[460px] @3xl:min-h-[680px]" : "min-h-[360px] @3xl:min-h-[520px]";
  const a = ALIGN[s(st.align)] ?? ALIGN.Center;
  const go = (d: number) => setI((x) => (x + d + slides.length) % slides.length);
  return (
    <div aria-roledescription="carousel" aria-label="Slideshow" className={`relative flex flex-col justify-center ${h}`} style={{ background: img ? `${shade}, ${cssUrl(img)} center/cover` : `${shade}, var(--gradient)`, color: "#fff" }}>
      <Wrap>
        <div key={cur.id} aria-roledescription="slide" aria-label={`${(i % slides.length) + 1} of ${slides.length}`} className={`flex flex-col gap-5 py-14 ${a.items} ${a.text}`}>
          <Heading text={s(cur.settings.heading)} size="Large" tag={first ? "h1" : "h2"} />
          <Rich text={s(cur.settings.text)} ctx={ctx} className="max-w-2xl opacity-90" />
          <Btn label={s(cur.settings.button_label)} link={s(cur.settings.button_link)} ctx={ctx} />
        </div>
      </Wrap>
      {slides.length > 1 && (
        <div className="absolute inset-x-0 bottom-3 z-[1] flex items-center justify-center gap-2">
          <button type="button" aria-label="Previous slide" onClick={() => go(-1)} className="flex size-9 items-center justify-center rounded-full border-0 bg-black/35 text-white">‹</button>
          {slides.map((b, j) => (
            <button key={b.id} type="button" aria-label={`Go to slide ${j + 1}`} aria-current={j === i % slides.length} onClick={() => setI(j)} className="size-6 rounded-full border-0 bg-transparent p-2">
              <span className={`block size-2 rounded-full ${j === i % slides.length ? "bg-white" : "bg-white/50"}`} />
            </button>
          ))}
          <button type="button" aria-label="Next slide" onClick={() => go(1)} className="flex size-9 items-center justify-center rounded-full border-0 bg-black/35 text-white">›</button>
          {auto && (
            <button type="button" onClick={() => setPaused(!paused)} className="ml-2 min-h-9 rounded-full border-0 bg-black/35 px-3 text-xs text-white">{paused ? "Play" : "Pause"}</button>
          )}
        </div>
      )}
    </div>
  );
}

/** Headline on one side, photo on the other, numbered slides (01 02 03). Colours come from the section's scheme. */
function SplitHero({ sec, ctx, first }: { sec: Section; ctx: Ctx; first: boolean }) {
  const slides = sec.blocks.filter((b) => b.on);
  const st = sec.settings;
  const [i, setI] = useState(0);
  const auto = st.autoplay !== false && !ctx.editor && slides.length > 1;
  const speed = n(st.speed, 6);
  useEffect(() => {
    if (!auto) return;
    const t = setInterval(() => setI((x) => (x + 1) % slides.length), speed * 1000);
    return () => clearInterval(t);
  }, [auto, speed, slides.length]);
  if (!slides.length) return null;
  const k = i % slides.length;
  const cur = slides[k];
  const img = s(cur.settings.image);
  const T = first ? "h1" : "h2";
  const left = st.side === "Left";
  const frame = s(st.frame) || "Glow";
  const tall = st.height === "Medium" ? "@3xl:min-h-[460px]" : "@3xl:min-h-[600px]";
  const shape = frame === "Arch" ? "rounded-t-full" : frame === "Rounded" ? "rounded-[28px]" : "";
  return (
    <Wrap>
      <div aria-roledescription="carousel" aria-label="Featured" className={`grid items-center gap-8 @3xl:grid-cols-2 @3xl:gap-12 ${tall}`}>
        <div key={cur.id} aria-roledescription="slide" aria-label={`${k + 1} of ${slides.length}`} className={`flex flex-col items-start gap-5 ${left ? "@3xl:order-2" : ""}`}>
          {s(cur.settings.eyebrow) && (
            <span className="flex items-center gap-3 text-xs font-semibold uppercase tracking-[0.3em] opacity-80">
              {s(cur.settings.eyebrow)}
              <span aria-hidden className="h-px w-10" style={{ background: "currentColor" }} />
            </span>
          )}
          <T className="m-0 text-[clamp(2.6rem,7vw,5.4rem)] leading-[0.95]" style={HEAD_STYLE}>
            {s(cur.settings.heading)}
            {s(cur.settings.accent) && (
              <span className="block italic" style={{ color: "var(--btn)" }}>{s(cur.settings.accent)}</span>
            )}
          </T>
          <Rich text={s(cur.settings.text)} ctx={ctx} className="max-w-md text-base opacity-85" />
          <Btn label={s(cur.settings.button_label) ? `${s(cur.settings.button_label)} →` : ""} link={s(cur.settings.button_link)} ctx={ctx} />
          {slides.length > 1 && (
            <div className="mt-4 flex items-center gap-4">
              {slides.map((b, j) => (
                <button key={b.id} type="button" aria-label={`Go to slide ${j + 1}`} aria-current={j === k} onClick={() => setI(j)} className="flex min-h-9 flex-col items-start gap-1 border-0 bg-transparent p-0 text-xs font-semibold" style={{ color: "inherit", opacity: j === k ? 1 : 0.5 }}>
                  {String(j + 1).padStart(2, "0")}
                  <span aria-hidden className="h-0.5 w-6" style={{ background: j === k ? "var(--btn)" : "transparent" }} />
                </button>
              ))}
            </div>
          )}
        </div>
        <div className={`relative flex items-center justify-center ${left ? "@3xl:order-1" : ""}`}>
          {frame === "Glow" && (
            <span aria-hidden className="absolute aspect-square w-[78%] rounded-full blur-[2px]" style={{ background: "radial-gradient(circle, var(--btn) 0%, transparent 70%)", opacity: 0.45 }} />
          )}
          {img ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={img} alt={s(cur.settings.heading)} className={`relative w-full max-w-[560px] object-cover ${shape} ${frame === "Glow" ? "aspect-square rounded-full" : "aspect-[4/5]"}`} fetchPriority={first ? "high" : undefined} />
          ) : (
            <div className={`relative flex aspect-[4/5] w-full max-w-[560px] items-center justify-center text-sm opacity-60 ${shape}`} style={{ background: "var(--surface)" }}>{ctx.editor ? "Add a photo to this slide" : ""}</div>
          )}
        </div>
      </div>
    </Wrap>
  );
}

function CollageTile({ b, ctx }: { b: Block; ctx: Ctx }) {
  const tile = "relative flex h-full min-h-56 flex-col justify-end overflow-hidden p-4 no-underline";
  if (b.type === "product") {
    const p = ctx.data.products.find((x) => x.id === b.settings.product) ?? ctx.data.products[0];
    if (!p) return null;
    return (
      <a href={href(ctx, `/products/${productSlug(p)}`)} className={tile} style={{ background: p.image ? `${cssUrl(p.image)} center/cover` : "var(--surface)", color: "#fff" }}>
        <span className="relative z-[1] self-start rounded-full bg-black/55 px-3 py-1.5 text-sm">{p.name} · {cardPrice(p).soldOut ? ctx.t("Sold out") : ctx.money(cardPrice(p).min)}</span>
      </a>
    );
  }
  if (b.type === "collection") {
    const h = s(b.settings.collection) || "all";
    const name = h === "all" ? ctx.t("All products") : (ctx.data.collections.find((c) => c.handle === h)?.name ?? "Collection");
    const img = s(b.settings.image) || ctx.data.products.find((p) => (h === "all" || p.handle === h) && p.image)?.image || "";
    return (
      <a href={href(ctx, `/collections/${h}`)} className={tile} style={{ background: img ? `linear-gradient(transparent 50%, rgba(0,0,0,.55)), ${cssUrl(img)} center/cover` : "var(--gradient)", color: "#fff" }}>
        <span className="text-xl" style={HEAD_STYLE}>{name} →</span>
      </a>
    );
  }
  const img = s(b.settings.image);
  const inner = (
    <>
      {s(b.settings.caption) && <span className="relative z-[1] self-start rounded-full bg-black/55 px-3 py-1.5 text-sm text-white">{s(b.settings.caption)}</span>}
    </>
  );
  const style = { background: img ? `${cssUrl(img)} center/cover` : "var(--surface)" };
  return s(b.settings.link) ? <a href={href(ctx, s(b.settings.link))} className={tile} style={style}>{inner}</a> : <div className={tile} style={style} role={img ? "img" : undefined} aria-label={img ? s(b.settings.caption) || "Photo" : undefined}>{inner}</div>;
}

function VideoPlayer({ url, cover, label, editor }: { url: string; cover: string; label: string; editor: boolean }) {
  const [play, setPlay] = useState(false);
  const v = parseVideo(url);
  if (!v) return editor ? <div className="flex aspect-video items-center justify-center text-sm opacity-60" style={{ border: "1px dashed var(--border)" }}>Paste a YouTube, Vimeo or .mp4 link in this section</div> : null;
  if (v.kind === "file") return <video src={v.url} poster={cover || undefined} controls preload="metadata" className="aspect-video w-full bg-black" aria-label={label} />;
  if (cover && !play)
    return (
      <button type="button" onClick={() => setPlay(true)} aria-label={`Play video: ${label}`} className="relative flex aspect-video w-full items-center justify-center border-0 p-0" style={{ background: `${cssUrl(cover)} center/cover` }}>
        <span className="flex size-16 items-center justify-center rounded-full bg-black/60 text-2xl text-white">▶</span>
      </button>
    );
  const src = v.kind === "youtube" ? `https://www.youtube-nocookie.com/embed/${v.id}${play ? "?autoplay=1" : ""}` : `https://player.vimeo.com/video/${v.id}${play ? "?autoplay=1" : ""}`;
  return <iframe src={src} title={label} loading="lazy" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen className="aspect-video w-full border-0" />;
}

function StoreForm({ sec, ctx }: { sec: Section; ctx: Ctx }) {
  const st = sec.settings;
  const news = sec.type === "newsletter";
  const [f, setF] = useState({ name: "", email: "", phone: "", company: "", country: "", message: "", website: "" });
  const [state, setState] = useState<"idle" | "sending" | "done">("idle");
  const [err, setErr] = useState("");
  const token = ctx.base.startsWith("/c/") ? ctx.base.slice(3) : (ctx.data.token ?? "");
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (ctx.editor) return setErr("Forms send on your live store, not in the editor.");
    setState("sending");
    setErr("");
    try {
      const res = await fetch(`/api/public/store/${token}/form`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...f, kind: news ? "newsletter" : "contact", page: typeof window !== "undefined" ? window.location.pathname : "" }) });
      const b = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(b?.error ?? ctx.t("Something went wrong. Please try again."));
      setState("done");
    } catch (x) {
      setErr(x instanceof Error ? x.message : String(x));
      setState("idle");
    }
  };
  const field = "min-h-12 w-full border px-3 text-base outline-none focus:ring-2";
  const fieldStyle = { background: "var(--bg)", color: "var(--text)", borderColor: "var(--border)", borderRadius: "calc(var(--btn-radius) / 4)" };
  const a = ALIGN[s(st.align)] ?? (news ? ALIGN.Center : ALIGN.Left);
  return (
    <Wrap>
      <div id={news ? "newsletter" : "contact"} className={`mx-auto flex max-w-2xl flex-col gap-4 ${news ? `${a.items} ${a.text}` : ""}`}>
        <Heading text={s(st.heading)} size="Medium" />
        <Rich text={s(st.text)} ctx={ctx} className="opacity-85" />
        {state === "done" ? (
          <p role="status" className="m-0 flex items-center gap-3 p-4 text-base" style={{ background: "var(--surface)", border: "1px solid var(--border)" }}>{ctx.doc.theme.polish && <Tick size={26} />}{s(st.thanks) || ctx.t("Thank you!")}</p>
        ) : (
          <form onSubmit={submit} className={`flex w-full flex-col gap-3 ${news ? "@xl:flex-row" : ""}`} noValidate>
            <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" value={f.website} onChange={(e) => setF({ ...f, website: e.target.value })} className="absolute -left-[9999px] h-0 w-0 opacity-0" />
            {!news && (
              <label className="flex flex-col gap-1 text-sm">{ctx.t("Name")}<input required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoComplete="name" className={field} style={fieldStyle} /></label>
            )}
            <label className={`flex flex-col gap-1 text-sm ${news ? "flex-1 text-left" : ""}`}>
              {ctx.t("Email")}
              <input type="email" required={news} value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} autoComplete="email" className={field} style={fieldStyle} />
            </label>
            {!news && st.ask_phone !== false && (
              <label className="flex flex-col gap-1 text-sm">{ctx.t("WhatsApp number (with country code)")}<input type="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} autoComplete="tel" className={field} style={fieldStyle} /></label>
            )}
            {!news && st.ask_company === true && (
              <label className="flex flex-col gap-1 text-sm">{ctx.t("Company")}<input value={f.company} onChange={(e) => setF({ ...f, company: e.target.value })} autoComplete="organization" className={field} style={fieldStyle} /></label>
            )}
            {!news && st.ask_country !== false && (
              <label className="flex flex-col gap-1 text-sm">{ctx.t("Country")}<input value={f.country} onChange={(e) => setF({ ...f, country: e.target.value })} autoComplete="country-name" className={field} style={fieldStyle} /></label>
            )}
            {!news && (
              <label className="flex flex-col gap-1 text-sm">{ctx.t("Message")}<textarea rows={4} value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} className={`${field} py-2`} style={fieldStyle} /></label>
            )}
            <button type="submit" disabled={state === "sending"} className={`inline-flex min-h-12 items-center justify-center gap-2 border-0 px-6 text-sm font-semibold disabled:opacity-60 ${news ? "self-stretch @xl:self-end" : "self-start"} ${state === "sending" ? "ob-sending" : ""}`} style={{ background: "var(--btn)", color: "var(--btn-text)", borderRadius: "var(--btn-radius)" }}>
              {ctx.doc.theme.polish && <Plane />}{state === "sending" ? ctx.t("Sending…") : s(st.button) || ctx.t("Send")}
            </button>
          </form>
        )}
        {err && <p role="alert" className="m-0 text-sm" style={{ color: "#e5484d" }}>{err}</p>}
        {news && st.whatsapp === true && waLink(ctx, "Hi!") && (
          <p className="m-0 text-sm opacity-85">
            {ctx.t("Prefer chat?")}{" "}
            <a href={waLink(ctx, "Hi!")!} target="_blank" rel="noopener noreferrer" className="font-semibold underline underline-offset-4" style={{ color: "inherit" }}>{ctx.t("Message us on WhatsApp")}</a>
          </p>
        )}
      </div>
    </Wrap>
  );
}

// Scroll-in animation without JavaScript: sections fade up as they enter
// the screen, where the browser supports scroll-driven animations.
const SITE_CSS = `@keyframes site-fade{from{opacity:.0;transform:translateY(24px)}to{opacity:1;transform:none}}
@supports (animation-timeline: view()){@media (prefers-reduced-motion: no-preference){.site-anim > section{animation:site-fade linear both;animation-timeline:view();animation-range:entry 0% entry 55%}}}`;


// ---------- buyer-guide sections ----------

function Eyebrow({ text }: { text: string }) {
  if (!text) return null;
  return <span className="text-xs font-semibold uppercase tracking-[0.2em] opacity-70">{text}</span>;
}

/** Textures, finishes or styles side by side: cards, circles or a scrolling strip. */
function StyleGuide({ sec, ctx }: { sec: Section; ctx: Ctx }) {
  const st = sec.settings;
  const items = sec.blocks.filter((b) => b.on && (s(b.settings.title) || ctx.editor));
  if (!items.length) return null;
  const layout = s(st.layout) || "Cards";
  const tile = (b: Block) => {
    const img = s(b.settings.image);
    const tag = s(b.settings.tag);
    if (layout === "Circles") {
      return (
        <a key={b.id} href={href(ctx, s(b.settings.link) || "/collections/all")} className="group flex flex-col items-center gap-3 text-center no-underline" style={{ color: "var(--text)" }}>
          <span className="relative block aspect-square w-full max-w-44 overflow-hidden rounded-full" style={{ background: img ? `${cssUrl(img)} center/cover` : "var(--gradient)", boxShadow: "0 0 0 1px var(--border), 0 0 0 6px var(--bg), 0 0 0 7px var(--btn)" }}>
            {tag && <span className="absolute bottom-3 left-1/2 -translate-x-1/2 whitespace-nowrap px-2 py-0.5 text-[10px] font-semibold uppercase" style={{ background: "var(--btn)", color: "var(--btn-text)", borderRadius: "var(--btn-radius)" }}>{tag}</span>}
          </span>
          <span className="text-base font-semibold group-hover:underline" style={HEAD_STYLE}>{s(b.settings.title)}</span>
          {s(b.settings.text) && <span className="max-w-48 text-sm opacity-75">{s(b.settings.text)}</span>}
        </a>
      );
    }
    return (
      <a key={b.id} href={href(ctx, s(b.settings.link) || "/collections/all")} className={`group relative flex flex-col overflow-hidden no-underline ${layout === "Strip" ? "w-64 shrink-0 snap-start" : ""}`} style={{ color: "var(--text)", background: "var(--surface)", border: "1px solid var(--border)", borderRadius: "var(--radius)" }}>
        <span className="block aspect-[4/5] w-full overflow-hidden" style={{ background: "var(--gradient)" }}>
          {img && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={img} alt="" loading="lazy" className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105" />
          )}
        </span>
        {tag && <span className="absolute left-3 top-3 px-2 py-1 text-[11px] font-semibold uppercase" style={{ background: "var(--btn)", color: "var(--btn-text)", borderRadius: "var(--btn-radius)" }}>{tag}</span>}
        <span className="flex flex-col gap-1 p-4">
          <span className="flex items-center justify-between gap-2 text-lg" style={HEAD_STYLE}>{s(b.settings.title)}<span aria-hidden className="text-sm transition-transform group-hover:translate-x-1">→</span></span>
          {s(b.settings.text) && <span className="text-sm opacity-75">{s(b.settings.text)}</span>}
        </span>
      </a>
    );
  };
  return (
    <Wrap>
      <div className="flex flex-col gap-8">
        <div className="flex flex-col items-center gap-2 text-center">
          <Eyebrow text={s(st.eyebrow)} />
          <Heading text={s(st.heading)} size="Medium" />
          <Rich text={s(st.text)} ctx={ctx} className="max-w-2xl opacity-80" />
        </div>
        {layout === "Strip" ? (
          <div className="-mx-4 flex snap-x gap-4 overflow-x-auto px-4 pb-2">{items.map(tile)}</div>
        ) : (
          <div className={`grid gap-6 ${layout === "Circles" ? "grid-cols-2 @3xl:grid-cols-4 justify-items-center" : "grid-cols-2 @3xl:[grid-template-columns:repeat(var(--cols),minmax(0,1fr))]"}`} style={{ "--cols": Math.min(5, items.length) } as CSSProperties}>
            {items.map(tile)}
          </div>
        )}
      </div>
    </Wrap>
  );
}

/** Numbered steps: a timeline, cards or big numbers, with an optional photo. */
function ProcessSteps({ sec, ctx }: { sec: Section; ctx: Ctx }) {
  const st = sec.settings;
  const steps = sec.blocks.filter((b) => b.on && (s(b.settings.title) || ctx.editor));
  if (!steps.length) return null;
  const layout = s(st.layout) || "Timeline";
  const img = s(st.image);
  const num = (i: number) => String(i + 1).padStart(2, "0");
  const list =
    layout === "Cards" ? (
      <ol className="m-0 grid list-none grid-cols-1 gap-4 p-0 @2xl:grid-cols-2 @4xl:[grid-template-columns:repeat(var(--cols),minmax(0,1fr))]" style={{ "--cols": img ? 2 : Math.min(4, steps.length) } as CSSProperties}>
        {steps.map((b, i) => (
          <li key={b.id} className="flex flex-col gap-3 p-6" style={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: "var(--radius)" }}>
            <span className="grid h-10 w-10 place-items-center text-sm font-semibold" style={{ background: "var(--btn)", color: "var(--btn-text)", borderRadius: "999px" }}>{i + 1}</span>
            <h3 className="m-0 text-lg" style={HEAD_STYLE}>{s(b.settings.title)}</h3>
            <Rich text={s(b.settings.text)} ctx={ctx} className="text-sm opacity-80" />
          </li>
        ))}
      </ol>
    ) : layout === "Big numbers" ? (
      <ol className="m-0 grid list-none grid-cols-1 gap-8 p-0 @2xl:[grid-template-columns:repeat(var(--cols),minmax(0,1fr))]" style={{ "--cols": img ? 1 : Math.min(4, steps.length) } as CSSProperties}>
        {steps.map((b, i) => (
          <li key={b.id} className="flex flex-col gap-2 pt-4" style={{ borderTop: "2px solid var(--btn)" }}>
            <span className="text-5xl leading-none opacity-90" style={HEAD_STYLE}>{num(i)}</span>
            <h3 className="m-0 text-lg" style={HEAD_STYLE}>{s(b.settings.title)}</h3>
            <Rich text={s(b.settings.text)} ctx={ctx} className="text-sm opacity-80" />
          </li>
        ))}
      </ol>
    ) : (
      <ol className="relative m-0 flex list-none flex-col gap-8 p-0 pl-10">
        <span aria-hidden className="absolute bottom-2 left-[15px] top-2 w-px" style={{ background: "var(--border)" }} />
        {steps.map((b, i) => (
          <li key={b.id} className="relative flex flex-col gap-1">
            <span className="absolute -left-10 top-0 grid h-8 w-8 place-items-center text-xs font-semibold" style={{ background: "var(--btn)", color: "var(--btn-text)", borderRadius: "999px" }}>{i + 1}</span>
            <h3 className="m-0 text-lg" style={HEAD_STYLE}>{s(b.settings.title)}</h3>
            <Rich text={s(b.settings.text)} ctx={ctx} className="text-sm opacity-80" />
          </li>
        ))}
      </ol>
    );
  return (
    <Wrap>
      <div className={`grid items-center gap-10 ${img ? "@3xl:grid-cols-2" : ""}`}>
        {img && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={img} alt="" loading="lazy" className="aspect-[4/5] w-full object-cover" style={{ borderRadius: "var(--radius)" }} />
        )}
        <div className="flex flex-col gap-8">
          <div className={`flex flex-col gap-2 ${img ? "" : "items-center text-center"}`}>
            <Eyebrow text={s(st.eyebrow)} />
            <Heading text={s(st.heading)} size="Medium" />
            <Rich text={s(st.text)} ctx={ctx} className="max-w-2xl opacity-80" />
          </div>
          {list}
        </div>
      </div>
    </Wrap>
  );
}

/** Invite trade buyers: the store's wholesale page when it has one, else WhatsApp. */
function WholesaleInvite({ sec, ctx }: { sec: Section; ctx: Ctx }) {
  const st = sec.settings;
  const wa = waLink(ctx, "Hi, I'd like to buy wholesale.");
  const target = ctx.data.wholesale ? href(ctx, "/wholesale") : wa ?? href(ctx, "/pages/contact");
  const perks = s(st.perks).split("\n").map((x) => x.trim()).filter(Boolean).slice(0, 6);
  const layout = s(st.layout) || "Band";
  const img = s(st.image);
  const ext = !ctx.data.wholesale && !!wa;
  const cta = (
    <a href={target} {...(ext ? { target: "_blank", rel: "noopener noreferrer" } : {})} className="inline-flex min-h-12 items-center justify-center gap-2 self-start px-7 text-sm font-semibold no-underline" style={{ background: "var(--btn)", color: "var(--btn-text)", borderRadius: "var(--btn-radius)" }}>
      {s(st.button) || ctx.t("Apply for wholesale")} <span aria-hidden>→</span>
    </a>
  );
  const words = (
    <div className="flex flex-col gap-4">
      <Eyebrow text={s(st.eyebrow)} />
      <Heading text={s(st.heading)} size="Large" />
      <Rich text={s(st.text)} ctx={ctx} className="max-w-xl opacity-85" />
      {perks.length > 0 && (
        <ul className="m-0 flex list-none flex-col gap-2 p-0 text-sm">
          {perks.map((x) => <li key={x} className="flex items-center gap-2"><span aria-hidden className="grid h-5 w-5 shrink-0 place-items-center text-[10px]" style={{ background: "var(--btn)", color: "var(--btn-text)", borderRadius: "999px" }}>✓</span>{x}</li>)}
        </ul>
      )}
      {cta}
    </div>
  );
  if (layout === "Split") {
    return (
      <Wrap>
        <div className="grid items-center gap-10 @3xl:grid-cols-2">
          <div className="aspect-[5/4] w-full overflow-hidden" style={{ background: img ? `${cssUrl(img)} center/cover` : "var(--gradient)", borderRadius: "var(--radius)" }} />
          {words}
        </div>
      </Wrap>
    );
  }
  if (layout === "Card") {
    return (
      <Wrap>
        <div className="grid gap-8 p-8 @3xl:grid-cols-[1.3fr_1fr] @3xl:p-12" style={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: "calc(var(--radius) * 2)" }}>
          {words}
          <div className="hidden items-center justify-center @3xl:flex">
            <span className="text-[7rem] leading-none opacity-15" style={HEAD_STYLE} aria-hidden>B2B</span>
          </div>
        </div>
      </Wrap>
    );
  }
  return (
    <Wrap>
      <div className="flex flex-col items-start justify-between gap-8 @3xl:flex-row @3xl:items-center">
        <div className="flex max-w-2xl flex-col gap-3">
          <Eyebrow text={s(st.eyebrow)} />
          <Heading text={s(st.heading)} size="Large" />
          <Rich text={s(st.text)} ctx={ctx} className="opacity-85" />
          {perks.length > 0 && <p className="m-0 flex flex-wrap gap-x-5 gap-y-1 text-sm opacity-90">{perks.map((x) => <span key={x}>✓ {x}</span>)}</p>}
        </div>
        {cta}
      </div>
    </Wrap>
  );
}

/** Products from a few collections, with tabs. */
function CollectionTabs({ sec, ctx }: { sec: Section; ctx: Ctx }) {
  const st = sec.settings;
  const fromBlocks = sec.blocks.filter((b) => b.on).map((b) => ({ handle: s(b.settings.collection) || "all", label: s(b.settings.label) }));
  const tabs = (fromBlocks.length ? fromBlocks : [{ handle: "all", label: "" }, ...ctx.data.collections.filter((c) => c.handle !== "all").slice(0, 4).map((c) => ({ handle: c.handle, label: "" }))])
    .map((t) => ({ ...t, label: t.label || (t.handle === "all" ? ctx.t("All") : ctx.data.collections.find((c) => c.handle === t.handle)?.name ?? t.handle) }))
    .filter((t) => t.handle === "all" || ctx.data.products.some((p) => p.handle === t.handle));
  const [at, setAt] = useState(0);
  if (!tabs.length) return null;
  const cur = tabs[Math.min(at, tabs.length - 1)];
  const list = ctx.data.products.filter((p) => cur.handle === "all" || p.handle === cur.handle).slice(0, n(st.count, 4));
  return (
    <Wrap>
      <div className="flex flex-col gap-6">
        <div className="flex flex-col items-center gap-4 text-center">
          <Heading text={s(st.heading)} size="Medium" />
          {tabs.length > 1 && (
            <div role="tablist" className="flex flex-wrap justify-center gap-2">
              {tabs.map((t, i) => (
                <button key={t.handle + i} type="button" role="tab" aria-selected={t === cur} onClick={() => setAt(i)} className="min-h-10 px-4 text-sm" style={t === cur ? { background: "var(--btn)", color: "var(--btn-text)", borderRadius: "var(--btn-radius)", border: "1px solid var(--btn)" } : { border: "1px solid var(--border)", color: "var(--text)", background: "transparent", borderRadius: "var(--btn-radius)" }}>
                  {t.label}
                </button>
              ))}
            </div>
          )}
        </div>
        <Grid cols={n(st.columns, 4)} className="gap-x-4 gap-y-8">
          {list.map((p) => <ProductCard key={p.id} p={p} ctx={ctx} />)}
        </Grid>
        <div className="flex justify-center"><Btn label="View all" link={`/collections/${cur.handle}`} outline ctx={ctx} /></div>
      </div>
    </Wrap>
  );
}

// ---------- page ----------

/** Is a section inside its show-from / hide-after dates (store's own day, UTC)? Bad dates are ignored. */
export function scheduledOn(st: Record<string, unknown>, now = new Date()): boolean {
  const day = now.toISOString().slice(0, 10);
  const ok = (v: unknown) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
  if (ok(st.adv_show_from) && day < (st.adv_show_from as string)) return false;
  if (ok(st.adv_show_until) && day > (st.adv_show_until as string)) return false;
  return true;
}

const ADV_WIDTH: Record<string, string> = { Narrow: "760px", Wide: "1600px", "Full width": "100%" };

/** Wrapper styles from a section's Advanced settings. */
export function advancedStyle(st: Record<string, unknown>, sc: string[]): CSSProperties {
  const out: Record<string, string | number> = {};
  const w = ADV_WIDTH[String(st.adv_width)];
  if (w) out["--page-width"] = w;
  if (Number(st.adv_margin_top)) out.marginTop = Number(st.adv_margin_top);
  if (Number(st.adv_margin_bottom)) out.marginBottom = Number(st.adv_margin_bottom);
  if (Number(st.adv_radius)) out.borderRadius = Number(st.adv_radius);
  const line = `1px solid color-mix(in srgb, ${sc[1]} 18%, transparent)`;
  if (st.adv_border === "Top" || st.adv_border === "Top and bottom") out.borderTop = line;
  if (st.adv_border === "Bottom" || st.adv_border === "Top and bottom") out.borderBottom = line;
  const img = typeof st.adv_bg_image === "string" ? st.adv_bg_image : "";
  if (img) {
    const o = Math.min(90, Math.max(0, Number(st.adv_overlay ?? 40))) / 100;
    out.background = `linear-gradient(rgba(0,0,0,${o}),rgba(0,0,0,${o})), ${cssUrl(img)} center/cover no-repeat, ${sc[0]}`;
  }
  return out as CSSProperties;
}

/** Sections with an "Animation on scroll" setting fade or move in when they come into view. */
function useReveal() {
  useEffect(() => {
    if (typeof window === "undefined" || !("IntersectionObserver" in window)) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const els = Array.from(document.querySelectorAll<HTMLElement>("[data-reveal]"));
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) { e.target.classList.remove("rv-out"); io.unobserve(e.target); }
    }, { rootMargin: "0px 0px -10% 0px" });
    for (const el of els) {
      const r = el.getBoundingClientRect();
      if (r.top < window.innerHeight) continue;
      el.classList.add("rv-out");
      io.observe(el);
    }
    return () => io.disconnect();
  }, []);
}

/** Headers set to "On scroll up": hide while the shopper scrolls down, show when they scroll up. */
function useScrollUpHeaders() {
  useEffect(() => {
    if (typeof window === "undefined") return;
    let last = window.scrollY;
    const onScroll = () => {
      const y = window.scrollY;
      const down = y > last && y > 120;
      document.querySelectorAll<HTMLElement>("[data-scroll-up]").forEach((el) => (el.style.transform = down ? "translateY(-100%)" : ""));
      last = y;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
}

export function Storefront(props: StorefrontProps) {
  const m = props.data.content.markets;
  useScrollUpHeaders();
  useReveal();
  return (
    <StoreI18nProvider lang={props.data.lang ?? "en"} ui={props.data.ui ?? null} currencies={m?.currencies ?? []} storeKey={props.base}>
      <StoreBody {...props} />
    </StoreI18nProvider>
  );
}

function SearchForm({ ctx, big = false }: { ctx: Ctx; big?: boolean }) {
  return (
    <form action={href(ctx, "/search")} method="get" role="search" className="flex gap-2">
      <label className="sr-only" htmlFor={big ? "store-q" : "store-q-menu"}>{ctx.t("Search")}</label>
      <input id={big ? "store-q" : "store-q-menu"} name="q" type="search" defaultValue={ctx.query ?? ""} placeholder={ctx.t("Search products")} className={`${big ? "min-h-12 max-w-xl text-base" : "min-h-11 text-sm"} w-full flex-1 px-3`} style={{ background: "var(--bg)", color: "var(--text)", border: "1px solid var(--border)", borderRadius: "var(--btn-radius)" }} />
      <button type="submit" className="min-h-11 px-4 text-sm font-semibold" style={{ background: "var(--btn)", color: "var(--btn-text)", borderRadius: "var(--btn-radius)" }}>{ctx.t("Search")}</button>
    </form>
  );
}

interface StorefrontProps {
  data: StoreData;
  template: TemplateId;
  base: string;
  page?: StorePage;
  post?: BlogPost;
  product?: StoreProduct;
  collection?: string;
  query?: string;
  editor?: EditorHooks;
  doc?: SiteDoc;
}

function StoreBody({
  data,
  template,
  base,
  product,
  collection = "all",
  query,
  editor,
  doc: docOverride,
  page,
  post,
}: StorefrontProps) {
  const { t, money } = useStoreI18n();
  const doc = docOverride ?? data.doc;
  const theme = doc.theme;
  const schemes = theme.schemes;
  const font =
    theme.heading_font === "Serif" ? SERIF_STACK : theme.heading_font === "Sans" ? SANS_STACK : theme.heading_font === "Classic" ? "Georgia, 'Times New Roman', serif" : PRESET_FONTS[theme.preset].heading;
  const serif = theme.heading_font === "Serif" || theme.heading_font === "Classic" || (theme.heading_font === "Theme default" && PRESET_FONTS[theme.preset].serif);
  const saved = useSavedIds();
  const trade = useTrade(data, !!editor);
  const ctx: Ctx = { data, doc, base, editor, product, collection, query, page, post, t, money, saved, trade };
  usePolish(theme.polish);
  const language = languageOf(data.lang);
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
      className={`site-root @container min-h-full pb-28 ${theme.animations ? "site-anim" : ""} ${theme.polish ? "ob-polish" : ""}`}
      style={root}
      lang={language?.code ?? "en"}
      dir={language?.rtl ? "rtl" : undefined}
      onClickCapture={editor ? (e) => { if ((e.target as HTMLElement).closest("a")) e.preventDefault(); } : undefined}
    >
      {data.previewTheme && !editor && (
        <div className="sticky top-0 z-[60] flex items-center justify-center gap-3 bg-[#1a1a1a] px-4 py-2 text-xs text-white">
          Previewing the draft theme &ldquo;{doc.theme.name}&rdquo;. Buyers still see your live theme.
          <a href={base || "/"} className="underline" style={{ color: "#fff" }}>Exit preview</a>
        </div>
      )}
      <style>{SITE_CSS + HEART_CSS + (theme.polish ? POLISH_CSS : "") + (theme.custom_css ? `.site-root{${cleanCss(theme.custom_css)}}` : "")}</style>
      <BasketProvider whatsapp={data.whatsapp} accent={schemes[0][2]} accentText={schemes[0][3]} contained={!!editor} enabled={theme.basket} checkoutToken={data.checkout && !editor && data.token ? data.token : null} storeToken={!editor && data.token ? data.token : null}>
        {groups.map(({ list, key }) =>
          list.filter((x) => x.on).map((sec) => {
            const sc = schemes[typeof sec.settings.scheme === "number" ? sec.settings.scheme : 0] ?? schemes[0];
            const isFirst = key === "template" && firstTemplate;
            if (key === "template") firstTemplate = false;
            const body = renderSection(sec, ctx, isFirst);
            if (body === null && !editor) return null;
            const st = sec.settings;
            if (!editor && !scheduledOn(st)) return null;
            const selected = editor?.selected === sec.id;
            const pad = sec.type === "announcement_bar" ? {} : { paddingTop: Math.round(Number(sec.settings.pad_top ?? 0) * spacing), paddingBottom: Math.round(Number(sec.settings.pad_bottom ?? 0) * spacing) };
            const extra: CSSProperties = {
              ...(sec.settings.separator === true ? { borderBottom: `1px solid color-mix(in srgb, ${sc[1]} 18%, transparent)` } : {}),
              ...advancedStyle(st, sc),
            };
            const hideCls = editor ? "" : `${st.adv_desktop === false ? "@3xl:hidden" : ""} ${st.adv_mobile === false ? "@max-3xl:hidden" : ""}`;
            const anchor = typeof st.adv_anchor === "string" ? st.adv_anchor.toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "") : "";
            const reveal = !editor && typeof st.adv_animation === "string" && st.adv_animation !== "None" ? st.adv_animation : undefined;
            const css = typeof sec.settings.custom_css === "string" && sec.settings.custom_css.trim() ? scopeCss(sec.settings.custom_css, `#s-${sec.id}`) : "";
            const stick = sec.type === "header" && sec.settings.sticky !== false;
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
                className={`relative ${stick ? "sticky top-0 z-30 transition-transform duration-300" : ""} ${sec.type === "announcement_bar" && sec.settings.large_only === true && !editor ? "@max-3xl:hidden" : ""} ${hideCls} ${Number(st.adv_radius) ? "overflow-hidden" : ""}`}
                data-reveal={reveal}
                data-scroll-up={stick && sec.settings.sticky_mode === "On scroll up" && !editor ? "" : undefined}
                style={{ ...vars, ...extra, ...(selected ? { outline: "2px solid #5b3df0", outlineOffset: "-2px", zIndex: 31 } : {}) }}
              >
                {css && <style>{css}</style>}
                {anchor && <span id={anchor} className="absolute -top-20" aria-hidden="true" />}
                {editor && (st.adv_desktop === false || st.adv_mobile === false || Boolean(st.adv_show_from) || Boolean(st.adv_show_until)) && (
                  <span className="absolute left-2 top-2 z-10 rounded bg-[#140f22]/80 px-2 py-0.5 text-[10px] font-semibold text-white">
                    {[st.adv_desktop === false ? "Hidden on desktop" : "", st.adv_mobile === false ? "Hidden on mobile" : "", st.adv_show_from || st.adv_show_until ? "Scheduled" : ""].filter(Boolean).join(" · ")}
                  </span>
                )}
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
        <WhatsAppFloat ctx={ctx} />
        {!editor && <InstallApp />}
      </BasketProvider>
      <Analytics ctx={ctx} />
    </div>
  );
}
