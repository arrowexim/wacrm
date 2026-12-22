"use client";

// The store's wholesale page, in the store's own colours. Not signed in:
// what trade buyers get and a sign-in button. Signed in: apply; waiting;
// approved (their discount, and a quote request with samples and
// private-label packing). Prices here are list prices; the owner quotes.

import { useCallback, useEffect, useMemo, useState, type CSSProperties } from "react";
import { SERIF_STACK } from "@/lib/site/doc";

interface Opt { id: string; name: string; price: number }
interface Prod { id: string; name: string; image: string | null; options: Opt[] }
interface Trade { status: "none" | "pending" | "approved" | "declined"; discount: number; company: string | null }
interface Data { customer?: { email: string; name: string | null } | null; wholesale?: Trade | null }
type Scheme = [string, string, string, string, string];

export function StoreWholesale({ token, store, home, intro, whatsapp, bulk, types, products, colors, serif }: {
  token: string; store: string; home: string; intro: string; whatsapp: string | null; bulk: { min: number; pct: number }[]; types: string[]; products: Prod[]; colors: Scheme; serif: boolean;
}) {
  const [bg, text, btnBg, btnText, surface] = colors;
  const api = `/api/public/store/${token}/account`;
  const [data, setData] = useState<Data | null>(null);
  const load = useCallback(async () => {
    setData((await fetch(api, { cache: "no-store" }).then((r) => r.json()).catch(() => ({}))) as Data);
  }, [api]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- first load
    void load();
  }, [load]);
  const root = { background: bg, color: text, "--btn": btnBg, "--btn-text": btnText, "--surface": surface, "--border": `color-mix(in srgb, ${text} 16%, transparent)` } as CSSProperties;
  const head: CSSProperties = { fontFamily: serif ? SERIF_STACK : undefined, fontWeight: serif ? 400 : 650, letterSpacing: serif ? "-0.01em" : "-0.02em" };
  const prefix = home.replace(/\/$/, "");
  const trade = data?.wholesale ?? null;

  return (
    <main className="min-h-screen px-4 py-8 font-sans sm:py-12" style={root}>
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-8">
        <nav className="flex items-center justify-between text-sm">
          <a href={home} className="font-semibold underline" style={{ color: text }}>← {store}</a>
          {data?.customer && <a href={`${prefix}/account`} className="underline" style={{ color: text }}>Your account</a>}
        </nav>

        <header className="grid gap-6 rounded-[28px] p-6 sm:p-10 md:grid-cols-[1.4fr_1fr]" style={{ background: surface, border: "1px solid var(--border)" }}>
          <div className="flex flex-col gap-4">
            <span className="text-xs font-semibold uppercase tracking-[0.2em] opacity-70">Wholesale &amp; trade</span>
            <h1 className="m-0 text-4xl leading-tight sm:text-5xl" style={head}>Stock {store} for your business</h1>
            <p className="m-0 max-w-xl text-base opacity-80">{intro}</p>
          </div>
          <ul className="m-0 flex list-none flex-col gap-3 p-0 text-sm">
            {[["Trade prices", "Your own discount on every product once approved."], ["Samples first", "Try the quality before a bulk order."], ["Private label", "Packed under your brand on request."], ["Quotes in writing", "Tell us what you need; we reply with a quote."]].map(([t, d]) => (
              <li key={t} className="flex gap-3">
                <span aria-hidden className="mt-1 grid h-5 w-5 shrink-0 place-items-center rounded-full text-[11px] font-bold" style={{ background: btnBg, color: btnText }}>✓</span>
                <span><b className="block">{t}</b><span className="opacity-75">{d}</span></span>
              </li>
            ))}
          </ul>
        </header>

        {bulk.length > 0 && (
          <section className="flex flex-col gap-3">
            <h2 className="m-0 text-xl" style={head}>Volume pricing for everyone</h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {bulk.map((b) => (
                <div key={b.min} className="rounded-2xl p-4 text-center" style={{ border: "1px solid var(--border)" }}>
                  <div className="text-2xl font-semibold">{b.pct}% off</div>
                  <div className="text-sm opacity-70">{b.min}+ pieces</div>
                </div>
              ))}
            </div>
          </section>
        )}

        {!data ? (
          <p className="text-sm opacity-70">Loading…</p>
        ) : !data.customer ? (
          <Panel>
            <h2 className="m-0 text-2xl" style={head}>Apply for a trade account</h2>
            <p className="m-0 opacity-80">Sign in with your email first (we send a code, no password). Then tell us about your business.</p>
            <a href={`${prefix}/account?next=wholesale`} className={btnCls} style={btnStyle}>Sign in to apply</a>
            {whatsapp && <a href={`https://wa.me/${whatsapp}?text=${encodeURIComponent("Hi, I'd like to buy wholesale.")}`} target="_blank" rel="noopener noreferrer" className="text-sm underline" style={{ color: text }}>Or ask us on WhatsApp</a>}
          </Panel>
        ) : !trade || trade.status === "none" || trade.status === "declined" ? (
          <Apply api={api} types={types} declined={trade?.status === "declined"} head={head} done={load} />
        ) : trade.status === "pending" ? (
          <Panel>
            <h2 className="m-0 text-2xl" style={head}>Thanks, {trade.company}. We&apos;re reviewing your application</h2>
            <p className="m-0 opacity-80">We check every trade account by hand and reply by email{whatsapp ? " or WhatsApp" : ""}. You can still ask for a quote below.</p>
            <Quote api={api} products={products} head={head} />
          </Panel>
        ) : (
          <Panel>
            <span className="self-start rounded-full px-3 py-1 text-xs font-semibold" style={{ background: btnBg, color: btnText }}>Approved · {trade.discount}% off</span>
            <h2 className="m-0 text-2xl" style={head}>Welcome, {trade.company}</h2>
            <p className="m-0 opacity-80">Your trade price shows on every product while you&apos;re signed in, and checkout charges it. For big orders, samples or your own packing, ask for a quote.</p>
            <a href={`${prefix}/collections/all`} className={btnCls} style={btnStyle}>Shop at trade prices</a>
            <Quote api={api} products={products} head={head} />
          </Panel>
        )}
      </div>
    </main>
  );
}

const btnCls = "inline-flex min-h-12 items-center justify-center self-start rounded-full px-6 text-[15px] font-semibold no-underline disabled:opacity-50";
const btnStyle: CSSProperties = { background: "var(--btn)", color: "var(--btn-text)" };
const field = "min-h-12 w-full rounded-xl px-3 text-[15px] outline-none";
const fieldStyle: CSSProperties = { background: "transparent", color: "inherit", border: "1px solid var(--border)" };

function Panel({ children }: { children: React.ReactNode }) {
  return <section className="flex flex-col gap-4 rounded-[28px] p-6 sm:p-8" style={{ background: "var(--surface)", border: "1px solid var(--border)" }}>{children}</section>;
}

async function send(api: string, body: Record<string, unknown>): Promise<{ ok: boolean; error?: string }> {
  const r = await fetch(api, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  return r.ok ? { ok: true } : { ok: false, error: d.error || "Something went wrong. Please try again." };
}

function Apply({ api, types, declined, head, done }: { api: string; types: string[]; declined: boolean; head: CSSProperties; done: () => Promise<void> }) {
  const [f, setF] = useState({ company: "", business_type: "", country: "", website: "", whatsapp: "", volume: "", note: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const countries = useMemo(() => {
    let names: Intl.DisplayNames | null = null;
    try { names = new Intl.DisplayNames(["en"], { type: "region" }); } catch { names = null; }
    const codes = "US GB CA AU NG GH ZA KE AE SA FR DE IT ES NL BE IE SE NO DK PL PT CH AT GR TR IL IN PK BD LK SG MY ID PH TH VN JP KR CN HK TW NZ BR MX AR CL CO PE JM TT BS BB HT DO PR CI SN CM CD UG TZ RW ET EG MA DZ TN QA KW BH OM JO LB".split(" ");
    return codes.map((c) => names?.of(c) ?? c).sort((a, b) => a.localeCompare(b));
  }, []);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  return (
    <Panel>
      <h2 className="m-0 text-2xl" style={head}>{declined ? "Apply again" : "Tell us about your business"}</h2>
      {declined && <p className="m-0 opacity-80">We couldn&apos;t approve your last application. Add a website or social link and more detail, and we&apos;ll look again.</p>}
      <form
        className="grid gap-3 sm:grid-cols-2"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setErr(null);
          const r = await send(api, { action: "apply", ...f });
          setBusy(false);
          if (!r.ok) setErr(r.error ?? null);
          else await done();
        }}
      >
        <label className="flex flex-col gap-1 text-sm font-medium">Business name *<input required value={f.company} onChange={set("company")} className={field} style={fieldStyle} autoComplete="organization" /></label>
        <label className="flex flex-col gap-1 text-sm font-medium">Type of business
          <select value={f.business_type} onChange={set("business_type")} className={field} style={fieldStyle}>
            <option value="">Choose</option>
            {types.map((t) => <option key={t}>{t}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium">Country *
          <select required value={f.country} onChange={set("country")} className={field} style={fieldStyle}>
            <option value="">Choose</option>
            {countries.map((c) => <option key={c}>{c}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium">WhatsApp (with country code)<input inputMode="tel" value={f.whatsapp} onChange={set("whatsapp")} placeholder="+1 555 123 4567" className={field} style={fieldStyle} autoComplete="tel" /></label>
        <label className="flex flex-col gap-1 text-sm font-medium">Website or Instagram<input value={f.website} onChange={set("website")} placeholder="instagram.com/yourbrand" className={field} style={fieldStyle} /></label>
        <label className="flex flex-col gap-1 text-sm font-medium">How much do you buy a month?<input value={f.volume} onChange={set("volume")} placeholder="e.g. 50 bundles" className={field} style={fieldStyle} /></label>
        <label className="flex flex-col gap-1 text-sm font-medium sm:col-span-2">Anything else<textarea rows={3} value={f.note} onChange={set("note")} className={`${field} py-2`} style={fieldStyle} /></label>
        <button type="submit" className={btnCls} style={btnStyle} disabled={busy}>{busy ? "Sending…" : "Send application"}</button>
        {err && <p role="alert" className="m-0 text-sm sm:col-span-2" style={{ color: "#c0392b" }}>{err}</p>}
      </form>
    </Panel>
  );
}

function Quote({ api, products, head }: { api: string; products: Prod[]; head: CSSProperties }) {
  const [q, setQ] = useState("");
  const [lines, setLines] = useState<{ id: string; label: string; qty: number }[]>([]);
  const [sample, setSample] = useState(false);
  const [privateLabel, setPrivateLabel] = useState(false);
  const [packaging, setPackaging] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const found = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    return products.flatMap((p) => p.options.map((o) => ({ id: o.id, label: o.name && !["default", "standard"].includes(o.name.toLowerCase()) ? `${p.name} - ${o.name}` : p.name })))
      .filter((x) => words.every((w) => x.label.toLowerCase().includes(w)))
      .slice(0, 12);
  }, [q, products]);
  const add = (x: { id: string; label: string }) => {
    setLines((ls) => (ls.some((l) => l.id === x.id) ? ls : [...ls, { ...x, qty: 10 }]));
    setQ("");
  };
  return (
    <div className="mt-2 flex flex-col gap-3 pt-4" style={{ borderTop: "1px solid var(--border)" }}>
      <h3 className="m-0 text-xl" style={head}>Ask for a quote</h3>
      <div className="relative">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search products to add (e.g. wavy 18)" className={field} style={fieldStyle} aria-label="Search products" />
        {found.length > 0 && (
          <ul className="absolute left-0 right-0 z-10 m-0 mt-1 max-h-72 list-none overflow-y-auto rounded-xl p-1 shadow-lg" style={{ background: "var(--surface)", border: "1px solid var(--border)" }}>
            {found.map((x) => (
              <li key={x.id}><button type="button" onClick={() => add(x)} className="w-full rounded-lg px-3 py-2 text-left text-sm" style={{ background: "transparent", color: "inherit" }}>{x.label}</button></li>
            ))}
          </ul>
        )}
      </div>
      {lines.length > 0 && (
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {lines.map((l) => (
            <li key={l.id} className="flex items-center gap-3 text-sm">
              <span className="min-w-0 flex-1">{l.label}</span>
              <input type="number" min={1} max={100000} value={l.qty} onChange={(e) => setLines(lines.map((x) => (x.id === l.id ? { ...x, qty: Math.max(1, Math.floor(Number(e.target.value) || 1)) } : x)))} className="min-h-10 w-24 rounded-lg px-2 text-right" style={fieldStyle} aria-label={`Quantity of ${l.label}`} />
              <button type="button" onClick={() => setLines(lines.filter((x) => x.id !== l.id))} className="min-h-10 px-2 text-lg" style={{ background: "transparent", color: "inherit" }} aria-label={`Remove ${l.label}`}>×</button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap gap-4 text-sm">
        <label className="flex items-center gap-2"><input type="checkbox" checked={sample} onChange={(e) => setSample(e.target.checked)} />Samples first</label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={privateLabel} onChange={(e) => setPrivateLabel(e.target.checked)} />Private label (my brand)</label>
      </div>
      {privateLabel && <input value={packaging} onChange={(e) => setPackaging(e.target.value)} placeholder="Packaging you want (tags, bags, boxes)" className={field} style={fieldStyle} />}
      <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Delivery country, timing, anything else" className={`${field} py-2`} style={fieldStyle} />
      <button
        type="button"
        className={btnCls}
        style={btnStyle}
        disabled={busy || !lines.length}
        onClick={async () => {
          setBusy(true);
          setMsg(null);
          const r = await send(api, { action: "quote", items: lines.map((l) => ({ variantId: l.id, qty: l.qty })), sample, privateLabel, packaging, note });
          setBusy(false);
          if (r.ok) {
            setLines([]);
            setNote("");
            setMsg({ ok: true, text: "Sent. We'll reply with your quote soon." });
          } else setMsg({ ok: false, text: r.error ?? "" });
        }}
      >
        {busy ? "Sending…" : "Send quote request"}
      </button>
      {msg && <p role={msg.ok ? "status" : "alert"} className="m-0 text-sm" style={{ color: msg.ok ? undefined : "#c0392b" }}>{msg.text}</p>}
    </div>
  );
}
