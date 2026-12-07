"use client";

import { useMemo, useState } from "react";
import { CheckCircle2, Loader2, Minus, Plus, Search, Trash2 } from "lucide-react";
import type { CatalogueProduct } from "@/lib/leads/capture-data";

interface Props {
  token: string;
  mode: "form" | "quote";
  business: string;
  title: string;
  intro: string;
  thankYou: string;
  askCompany: boolean;
  askCountry: boolean;
  quoteHref: string | null;
  catalogue: CatalogueProduct[];
  currency: string;
  prefill?: { name: string; phone: string } | null;
  conversationId?: string | null;
}

interface Line {
  productId: string;
  optionId: string;
  qty: number;
}

const field = "h-11 w-full rounded-xl border bg-background px-3 text-[15px] outline-none focus:border-primary";
const money = (n: number, c: string) => {
  try {
    return new Intl.NumberFormat("en", { style: "currency", currency: c, maximumFractionDigits: 2 }).format(n);
  } catch {
    return `${c} ${n.toFixed(2)}`;
  }
};

export function CaptureForm(p: Props) {
  const [form, setForm] = useState({ name: p.prefill?.name ?? "", phone: p.prefill?.phone ?? "", email: "", company: "", country: "", message: "", website: "" });
  const [lines, setLines] = useState<Line[]>([]);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const byId = useMemo(() => new Map(p.catalogue.map((c) => [c.id, c])), [p.catalogue]);
  const found = useMemo(() => {
    const t = q.trim().toLowerCase();
    const list = t ? p.catalogue.filter((c) => c.name.toLowerCase().includes(t)) : p.catalogue;
    return list.slice(0, 30);
  }, [q, p.catalogue]);

  const priced = lines.map((l) => {
    const prod = byId.get(l.productId);
    const opt = prod?.options.find((o) => o.id === l.optionId);
    return { ...l, prod, opt, total: opt?.price ? opt.price * l.qty : 0 };
  });
  const total = priced.reduce((a, l) => a + l.total, 0);

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    setForm((f) => ({ ...f, [k]: e.target.value }));
    setError(null);
  };

  const add = (c: CatalogueProduct) => {
    setLines((ls) => [...ls, { productId: c.id, optionId: c.options[0].id, qty: 1 }]);
    setQ("");
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return setError("Please enter your name.");
    if (!form.phone.trim() && !form.email.trim()) return setError("Please give a WhatsApp number or an email so we can reply.");
    if (p.mode === "quote" && !lines.length) return setError("Please add at least one product.");
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/public/capture/${p.token}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          kind: p.mode,
          conversationId: p.conversationId ?? null,
          page: typeof document !== "undefined" ? document.referrer || null : null,
          ref: typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("ref") : null,
          items: lines.map((l) => ({ variantId: l.optionId, qty: l.qty })),
        }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error ?? "Something went wrong. Please try again.");
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return (
      <main className="mx-auto flex min-h-screen max-w-lg flex-col items-center justify-center gap-3 p-6 text-center">
        <CheckCircle2 className="size-12 text-emerald-500" aria-hidden="true" />
        <h1 className="text-xl font-bold">{p.thankYou}</h1>
        {p.mode === "quote" && total > 0 && <p className="text-muted-foreground">Your estimate: {money(total, p.currency)}</p>}
        <p className="text-sm text-muted-foreground">{p.business}</p>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-lg p-4 pb-12 md:py-10">
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <header className="flex flex-col gap-1">
          <p className="text-xs font-semibold uppercase tracking-wide text-primary">{p.business}</p>
          <h1 className="text-2xl font-bold tracking-tight">{p.title}</h1>
          <p className="text-sm text-muted-foreground">{p.intro}</p>
        </header>

        {p.mode === "quote" && (
          <section className="flex flex-col gap-2 rounded-2xl border bg-card p-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <label htmlFor="q" className="sr-only">Search products</label>
              <input id="q" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search products" className={`${field} pl-9`} />
            </div>
            {(q || !lines.length) && (
              <ul className="flex max-h-72 flex-col gap-1 overflow-y-auto">
                {found.map((c) => (
                  <li key={c.id}>
                    <button type="button" onClick={() => add(c)} className="flex w-full items-center gap-3 rounded-xl p-2 text-left hover:bg-muted">
                      {c.image ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={c.image} alt="" className="size-11 flex-none rounded-lg object-cover" />
                      ) : (
                        <span className="size-11 flex-none rounded-lg bg-muted" />
                      )}
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{c.name}</span>
                        <span className="text-xs text-muted-foreground">from {money(Math.min(...c.options.map((o) => o.price ?? Infinity)), p.currency)}</span>
                      </span>
                      <Plus className="size-4 flex-none text-primary" aria-hidden="true" />
                    </button>
                  </li>
                ))}
                {!found.length && <li className="p-2 text-sm text-muted-foreground">No products match.</li>}
              </ul>
            )}
            {priced.map((l, i) => (
              <div key={i} className="flex flex-col gap-2 rounded-xl border p-2.5">
                <div className="flex items-start gap-2">
                  <span className="min-w-0 flex-1 text-sm font-medium">{l.prod?.name}</span>
                  <button type="button" aria-label="Remove" onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))} className="text-muted-foreground">
                    <Trash2 className="size-4" />
                  </button>
                </div>
                <div className="flex items-center gap-2">
                  {l.prod && l.prod.options.length > 1 && (
                    <select
                      aria-label="Option"
                      value={l.optionId}
                      onChange={(e) => setLines((ls) => ls.map((x, j) => (j === i ? { ...x, optionId: e.target.value } : x)))}
                      className="h-9 min-w-0 flex-1 rounded-lg border bg-background px-2 text-sm"
                    >
                      {l.prod.options.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.name} · {money(o.price ?? 0, p.currency)}
                        </option>
                      ))}
                    </select>
                  )}
                  <div className="ml-auto flex items-center rounded-lg border">
                    <button type="button" aria-label="Less" className="flex size-9 items-center justify-center" onClick={() => setLines((ls) => ls.map((x, j) => (j === i ? { ...x, qty: Math.max(1, x.qty - 1) } : x)))}>
                      <Minus className="size-4" />
                    </button>
                    <input
                      aria-label="Quantity"
                      inputMode="numeric"
                      value={l.qty}
                      onChange={(e) => setLines((ls) => ls.map((x, j) => (j === i ? { ...x, qty: Math.max(1, Math.min(100000, Number(e.target.value.replace(/\D/g, "")) || 1)) } : x)))}
                      className="h-9 w-12 bg-transparent text-center text-sm"
                    />
                    <button type="button" aria-label="More" className="flex size-9 items-center justify-center" onClick={() => setLines((ls) => ls.map((x, j) => (j === i ? { ...x, qty: x.qty + 1 } : x)))}>
                      <Plus className="size-4" />
                    </button>
                  </div>
                </div>
                <div className="text-right text-sm font-semibold">{money(l.total, p.currency)}</div>
              </div>
            ))}
            {lines.length > 0 && (
              <div className="flex items-baseline justify-between border-t pt-2">
                <span className="text-sm text-muted-foreground">Estimate (shipping not included)</span>
                <span className="text-lg font-bold">{money(total, p.currency)}</span>
              </div>
            )}
          </section>
        )}

        <div className="grid gap-3">
          <Field label="Your name" id="name">
            <input id="name" autoComplete="name" value={form.name} onChange={set("name")} className={field} />
          </Field>
          <Field label="WhatsApp number (with country code)" id="phone">
            <input id="phone" type="tel" autoComplete="tel" placeholder="+1 555 123 4567" value={form.phone} onChange={set("phone")} className={field} />
          </Field>
          <Field label="Email" id="email">
            <input id="email" type="email" autoComplete="email" value={form.email} onChange={set("email")} className={field} />
          </Field>
          {(p.askCompany || p.askCountry) && (
            <div className="grid grid-cols-2 gap-3">
              {p.askCompany && (
                <Field label="Company (optional)" id="company">
                  <input id="company" autoComplete="organization" value={form.company} onChange={set("company")} className={field} />
                </Field>
              )}
              {p.askCountry && (
                <Field label="Country" id="country">
                  <input id="country" autoComplete="country-name" value={form.country} onChange={set("country")} className={field} />
                </Field>
              )}
            </div>
          )}
          <Field label={p.mode === "quote" ? "Anything else? (optional)" : "How can we help?"} id="message">
            <textarea id="message" rows={4} value={form.message} onChange={set("message")} className="w-full rounded-xl border bg-background p-3 text-[15px] outline-none focus:border-primary" />
          </Field>
          <input tabIndex={-1} autoComplete="off" aria-hidden="true" value={form.website} onChange={set("website")} className="absolute -left-[9999px] size-px opacity-0" name="website" />
        </div>

        {error && (
          <p role="alert" className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive">
            {error}
          </p>
        )}
        <button type="submit" disabled={busy} className="flex h-12 items-center justify-center gap-2 rounded-xl bg-primary text-base font-semibold text-primary-foreground disabled:opacity-60">
          {busy && <Loader2 className="size-4 animate-spin" />}
          {p.mode === "quote" ? "Send my quote request" : "Send"}
        </button>
        {p.quoteHref && (
          <a href={p.quoteHref} className="text-center text-sm font-semibold text-primary">
            Want prices? Get an instant quote →
          </a>
        )}
        <p className="text-center text-xs text-muted-foreground">We use your details only to reply to you.</p>
      </form>
    </main>
  );
}

function Field({ label, id, children }: { label: string; id: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      {children}
    </div>
  );
}
