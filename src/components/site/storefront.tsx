"use client";

// The themed storefront. Pure render from StoreData, so the public page
// and the editor's live preview show exactly the same thing.

import type { CSSProperties } from "react";
import { themeTokens, type SectionId } from "@/lib/site/config";
import type { StoreData } from "@/lib/site/data";
import { BasketProvider, PriceList, ProductGrid } from "./basket";

export function Storefront({ data, preview = false }: { data: StoreData; preview?: boolean }) {
  const { site } = data;
  const t = themeTokens(site.theme, site.accent);
  const vars = {
    "--bg": t.bg,
    "--surface": t.surface,
    "--text": t.text,
    "--muted": t.muted,
    "--border": t.border,
    "--accent": t.accent,
    "--accent-text": t.accentText,
    "--gradient": t.gradient,
    "--radius": t.radius,
    background: t.bg,
    color: t.text,
    fontFamily: t.body,
  } as CSSProperties;
  const h = { fontFamily: t.heading } as CSSProperties;
  const wa = data.whatsapp ? `https://wa.me/${data.whatsapp}?text=${encodeURIComponent("Hi, I saw your website and would like to order.")}` : null;
  const headline = site.headline || data.title;
  const years = site.sinceYear ? new Date().getFullYear() - Number(site.sinceYear) : 0;

  const render: Record<SectionId, () => React.ReactNode> = {
    hero: () => (
      <section
        key="hero"
        className="relative overflow-hidden"
        style={
          site.theme === "lustre"
            ? { background: site.heroImage ? `linear-gradient(90deg, rgba(18,12,32,.92), rgba(18,12,32,.35)), url("${site.heroImage}") center/cover` : t.gradient }
            : site.theme === "maison"
              ? { background: site.heroImage ? `linear-gradient(90deg, rgba(250,248,244,.95), rgba(250,248,244,.55)), url("${site.heroImage}") center/cover` : t.surface }
              : { background: t.surface, borderBottom: `1px solid ${t.border}` }
        }
      >
        <div className={`mx-auto flex max-w-5xl flex-col gap-4 px-5 ${site.theme === "wholesale" ? "py-10" : "py-16 md:py-24"}`}>
          {site.theme === "wholesale" && <span className="text-xs font-semibold uppercase tracking-wider" style={{ color: t.accent }}>Wholesale price list</span>}
          <h1 className={`max-w-2xl font-semibold leading-tight ${site.theme === "wholesale" ? "text-3xl" : "text-4xl md:text-6xl"}`} style={{ ...h, color: site.theme === "lustre" ? "#fff" : t.text }}>
            {headline}
          </h1>
          {(site.tagline || data.note) && (
            <p className="max-w-xl whitespace-pre-wrap text-base md:text-lg" style={{ color: site.theme === "lustre" ? "rgba(255,255,255,.85)" : t.muted }}>
              {site.tagline || data.note}
            </p>
          )}
          <div className="flex flex-wrap gap-2 pt-2">
            <a href="#prices" className="inline-flex min-h-[48px] items-center rounded-full px-6 text-sm font-semibold" style={{ background: site.theme === "lustre" ? "#fff" : t.accent, color: site.theme === "lustre" ? "#120c20" : "#fff" }}>
              See prices
            </a>
            {wa && (
              <a href={wa} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[48px] items-center rounded-full bg-[#25D366] px-6 text-sm font-semibold text-[#062b14]">
                Chat on WhatsApp
              </a>
            )}
          </div>
        </div>
      </section>
    ),
    trust: () => {
      const items = [
        years > 0 ? { n: `${years}+`, l: "years exporting" } : null,
        site.countries ? { n: site.countries, l: "countries served" } : null,
        { n: `${data.priceRows.length}`, l: "textures & lengths" },
        { n: "100%", l: "raw human hair" },
      ].filter(Boolean) as { n: string; l: string }[];
      return (
        <section key="trust" className="mx-auto grid max-w-5xl grid-cols-2 gap-3 px-5 py-8 md:grid-cols-4">
          {items.map((i) => (
            <div key={i.l} className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-4 text-center">
              <div className="text-2xl font-semibold" style={h}>{i.n}</div>
              <div className="text-xs text-[var(--muted)]">{i.l}</div>
            </div>
          ))}
        </section>
      );
    },
    prices: () => (
      <section key="prices" id="prices" className="mx-auto max-w-5xl scroll-mt-4 space-y-3 px-5 py-8">
        <h2 className="text-2xl font-semibold" style={h}>Bundle prices</h2>
        <p className="text-sm text-[var(--muted)]">US dollars per 100 g bundle. Shipping is added to your invoice.</p>
        <PriceList rows={data.priceRows} dense={site.theme === "wholesale"} />
        <p className="text-sm">
          {data.sampleKit.label}: <span className="font-semibold">${data.sampleKit.price}</span>
        </p>
      </section>
    ),
    products: () =>
      data.products.length ? (
        <section key="products" className="mx-auto max-w-5xl space-y-3 px-5 py-8">
          <h2 className="text-2xl font-semibold" style={h}>Wigs, closures & more</h2>
          <ProductGrid products={data.products} />
        </section>
      ) : null,
    gallery: () =>
      data.gallery.length ? (
        <section key="gallery" className="mx-auto max-w-5xl space-y-3 px-5 py-8">
          <h2 className="text-2xl font-semibold" style={h}>Photos</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
            {data.gallery.map((g) => (
              <a key={g.key} href={g.url} target="_blank" rel="noopener noreferrer" className="overflow-hidden rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={g.image} alt={g.caption} className="aspect-square w-full object-cover" loading="lazy" />
                <div className="p-2 text-xs font-medium">{g.caption}</div>
              </a>
            ))}
          </div>
        </section>
      ) : null,
    shipping: () =>
      site.shipping ? (
        <section key="shipping" className="mx-auto max-w-5xl space-y-2 px-5 py-8">
          <h2 className="text-2xl font-semibold" style={h}>Shipping & payment</h2>
          <p className="whitespace-pre-wrap text-sm leading-relaxed text-[var(--muted)]">{site.shipping}</p>
        </section>
      ) : null,
    faq: () =>
      site.faq.length ? (
        <section key="faq" className="mx-auto max-w-5xl space-y-2 px-5 py-8">
          <h2 className="text-2xl font-semibold" style={h}>Questions</h2>
          {site.faq.map((f, i) => (
            <details key={i} className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-4">
              <summary className="cursor-pointer font-medium">{f.q}</summary>
              <p className="mt-2 whitespace-pre-wrap text-sm text-[var(--muted)]">{f.a}</p>
            </details>
          ))}
        </section>
      ) : null,
    contact: () => (
      <footer key="contact" className="mt-6 border-t border-[var(--border)] bg-[var(--surface)]">
        <div className="mx-auto grid max-w-5xl gap-4 px-5 py-10 text-sm md:grid-cols-2">
          <div className="space-y-1">
            <div className="text-lg font-semibold" style={h}>{data.title}</div>
            {site.about && <p className="whitespace-pre-wrap text-[var(--muted)]">{site.about}</p>}
          </div>
          <div className="space-y-1 text-[var(--muted)]">
            {site.address && <p>{site.address}</p>}
            {site.hours && <p>{site.hours}</p>}
            {site.email && (
              <p>
                <a href={`mailto:${site.email}`} className="underline">{site.email}</a>
              </p>
            )}
            {site.instagram && (
              <p>
                <a href={`https://instagram.com/${site.instagram}`} target="_blank" rel="noopener noreferrer" className="underline">@{site.instagram}</a>
              </p>
            )}
            {wa && (
              <p>
                <a href={wa} target="_blank" rel="noopener noreferrer" className="underline">WhatsApp +{data.whatsapp}</a>
              </p>
            )}
          </div>
        </div>
      </footer>
    ),
  };

  return (
    <div style={vars} className={preview ? "min-h-full pb-28" : "min-h-screen pb-28"}>
      <BasketProvider whatsapp={data.whatsapp} accent={t.accent} accentText={t.accentText} contained={preview}>
        {site.sections.filter((s) => s.on).map((s) => render[s.id]())}
      </BasketProvider>
    </div>
  );
}
