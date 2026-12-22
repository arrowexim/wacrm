"use client";

// Online store → Orders and Payments: website orders paid by PayPal, and
// the PayPal connection that turns checkout on.

import { useCallback, useEffect, useState } from "react";
import { GATEWAYS, GATEWAY_IDS, type GatewayId } from "@/lib/store/gateways-info";
import { REGION_LABEL, isRegional } from "@/lib/store/regions";

interface Order {
  id: string;
  number: string;
  status: "pending" | "paid" | "cancelled" | "failed" | "refunded";
  fulfillment: "unfulfilled" | "packed" | "shipped" | "delivered";
  tracking: string | null;
  lines: { description: string; qty: number; unitPrice: number; lineTotal: number }[];
  subtotal: number;
  discount: number;
  shipping: number;
  shipping_method: string | null;
  fee: number;
  total: number;
  buyer_name: string | null;
  buyer_email: string | null;
  buyer_phone: string | null;
  country: string | null;
  ship_to: { line1?: string; line2?: string; city?: string; state?: string; postcode?: string; country?: string };
  note: string | null;
  paid_at: string | null;
  created_at: string;
}

const STATUS: Record<Order["status"], string> = {
  paid: "bg-emerald-100 text-emerald-800",
  pending: "bg-amber-100 text-amber-800",
  cancelled: "bg-zinc-100 text-zinc-700",
  failed: "bg-red-100 text-red-800",
  refunded: "bg-zinc-100 text-zinc-700",
};
const usd = (n: number) => `$${Number(n).toFixed(2)}`;
const when = (s: string) => new Date(s).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export function StoreOrders() {
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [missing, setMissing] = useState(false);
  const [filter, setFilter] = useState<"all" | "paid" | "pending">("paid");
  const [open, setOpen] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    const r = await fetch(`/api/site/orders${filter === "all" ? "" : `?status=${filter}`}`);
    const d = await r.json().catch(() => ({}));
    setMissing(!!d.missing);
    setOrders(d.orders ?? []);
  }, [filter]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load orders for the chosen filter
    void load();
  }, [load]);

  async function patch(id: string, body: Record<string, unknown>) {
    setMsg(null);
    const r = await fetch(`/api/site/orders/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) setMsg(d.error || "Could not save.");
    else if (body.action === "check") setMsg(d.status === "paid" ? "PayPal confirmed the payment." : `PayPal says: ${d.status}`);
    await load();
  }

  if (missing) return <p className="text-sm text-muted-foreground">Website orders need migration 105. Run it in Supabase, then come back.</p>;
  return (
    <div className="flex w-full max-w-4xl flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Website orders</h2>
          <p className="text-sm text-muted-foreground">Baskets buyers paid for on your store with PayPal.</p>
        </div>
        <div className="flex gap-1 rounded-lg border p-1" role="group" aria-label="Filter">
          {(["paid", "pending", "all"] as const).map((f) => (
            <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)} className={`min-h-9 rounded-md px-3 text-sm ${filter === f ? "bg-foreground text-background" : ""}`}>
              {f === "paid" ? "Paid" : f === "pending" ? "Not paid yet" : "All"}
            </button>
          ))}
        </div>
      </div>
      {msg && <p role="status" className="rounded-lg bg-muted p-3 text-sm">{msg}</p>}
      {orders === null ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : orders.length === 0 ? (
        <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">No {filter === "all" ? "" : filter === "paid" ? "paid " : "unpaid "}website orders yet.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {orders.map((o) => (
            <li key={o.id} className="rounded-xl border bg-card">
              <button type="button" onClick={() => setOpen(open === o.id ? null : o.id)} aria-expanded={open === o.id} className="flex w-full flex-wrap items-center gap-3 p-3 text-left">
                <span className="font-semibold">{o.number}</span>
                <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATUS[o.status]}`}>{o.status === "pending" ? "not paid yet" : o.status}</span>
                {o.status === "paid" && <span className="rounded-full bg-muted px-2 py-0.5 text-xs">{o.fulfillment}</span>}
                <span className="flex-1 truncate text-sm text-muted-foreground">{o.buyer_name}{o.country ? ` · ${o.country}` : ""}</span>
                <span className="text-sm text-muted-foreground">{when(o.created_at)}</span>
                <span className="font-semibold tabular-nums">{usd(o.total)}</span>
              </button>
              {open === o.id && (
                <div className="flex flex-col gap-3 border-t p-3 text-sm">
                  <ul className="flex flex-col gap-1">
                    {o.lines.map((l, i) => (
                      <li key={i} className="flex justify-between gap-3">
                        <span>{l.qty} × {l.description}</span>
                        <span className="tabular-nums">{usd(l.lineTotal)}</span>
                      </li>
                    ))}
                  </ul>
                  <div className="grid grid-cols-[1fr_auto] gap-x-3 text-muted-foreground">
                    {o.discount > 0 && (<><span>Volume discount</span><span className="text-right tabular-nums">−{usd(o.discount)}</span></>)}
                    <span>Shipping ({o.shipping_method})</span><span className="text-right tabular-nums">{usd(o.shipping)}</span>
                    <span>Payment fee</span><span className="text-right tabular-nums">{usd(o.fee)}</span>
                    <span className="font-semibold text-foreground">Total</span><span className="text-right font-semibold tabular-nums text-foreground">{usd(o.total)}</span>
                  </div>
                  <div>
                    <div className="font-medium">Ship to</div>
                    <div className="text-muted-foreground">
                      {o.buyer_name}
                      <br />
                      {[o.ship_to.line1, o.ship_to.line2, o.ship_to.city, o.ship_to.state, o.ship_to.postcode, o.ship_to.country].filter(Boolean).join(", ")}
                      <br />
                      {o.buyer_email}{o.buyer_phone ? ` · ${o.buyer_phone}` : ""}
                    </div>
                    {o.note && <p className="mt-2 rounded-lg bg-muted p-2">{o.note}</p>}
                  </div>
                  {o.status === "paid" ? (
                    <div className="flex flex-wrap items-end gap-2">
                      <label className="flex flex-col gap-1 text-xs font-medium">
                        Fulfilment
                        <select value={o.fulfillment} onChange={(e) => patch(o.id, { fulfillment: e.target.value })} className="min-h-10 rounded-lg border bg-background px-2 text-sm">
                          <option value="unfulfilled">Not packed</option>
                          <option value="packed">Packed</option>
                          <option value="shipped">Shipped</option>
                          <option value="delivered">Delivered</option>
                        </select>
                      </label>
                      <label className="flex flex-1 flex-col gap-1 text-xs font-medium">
                        Tracking number
                        <input defaultValue={o.tracking ?? ""} onBlur={(e) => e.target.value !== (o.tracking ?? "") && patch(o.id, { tracking: e.target.value })} className="min-h-10 rounded-lg border bg-background px-2 text-sm" placeholder="DHL / FedEx tracking" />
                      </label>
                    </div>
                  ) : o.status === "pending" ? (
                    <button type="button" onClick={() => patch(o.id, { action: "check" })} className="min-h-10 self-start rounded-lg border px-3 text-sm font-medium">
                      Check payment with PayPal
                    </button>
                  ) : null}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

interface PaySettings {
  enabled: boolean;
  needs118?: boolean;
  missing?: boolean;
  needs120?: boolean;
  regions?: Record<string, string>;
  paypal: { connected: boolean; on: boolean; hint: string | null; env: string; test?: boolean | null };
  stripe: { connected: boolean; on: boolean; test?: boolean | null };
  razorpay: { connected: boolean; on: boolean; hint: string | null; test?: boolean | null };
  gateways?: Record<GatewayId, GwState>;
  cod: { on: boolean; note: string };
  manual: { on: boolean; title: string; details: string };
}

type GwState = { connected: boolean; on: boolean; hint: string | null; currency: string; test: boolean | null; env?: string; extra?: string };

const field = "min-h-10 w-full rounded-xl border bg-background px-3 text-sm";

function Badge({ on, connected }: { on: boolean; connected: boolean }) {
  return on && connected ? (
    <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-800">Active</span>
  ) : connected ? (
    <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-xs font-semibold text-zinc-700">Connected, off</span>
  ) : (
    <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-xs text-zinc-600">Not set up</span>
  );
}

function Toggle({ on, disabled, onChange, label }: { on: boolean; disabled?: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)}
      className={`relative h-6 w-11 flex-none rounded-full transition disabled:opacity-40 ${on ? "bg-gradient-to-r from-indigo-600 to-violet-600" : "bg-zinc-300"}`}>
      <span className={`absolute top-0.5 size-5 rounded-full bg-white shadow transition-all ${on ? "left-[22px]" : "left-0.5"}`} />
    </button>
  );
}

/** A gateway's mark: its own logo when we ship one, else its website icon, else its initial on its colour. */
function Logo({ src, site, letter, color }: { src?: string; site?: string; letter: string; color: string }) {
  const [failed, setFailed] = useState(false);
  const url = src ?? (site ? `https://www.google.com/s2/favicons?domain=${site}&sz=128` : null);
  return url && !failed ? (
    <span className="grid size-11 flex-none place-items-center rounded-xl border bg-white p-2 shadow-sm">
      {/* eslint-disable-next-line @next/next/no-img-element -- small brand mark */}
      <img src={url} alt="" onError={() => setFailed(true)} className="size-full rounded object-contain" />
    </span>
  ) : (
    <span className="grid size-11 flex-none place-items-center rounded-xl text-base font-black text-white shadow-sm" style={{ background: color }} aria-hidden="true">{letter}</span>
  );
}

const TEST_TIPS: Record<string, string> = {
  stripe: "Use card 4242 4242 4242 4242, any future date and any CVC.",
  razorpay: "Pick UPI and use success@razorpay, or a test card from Razorpay's docs.",
  paypal: "Sign in with a Sandbox personal account from developer.paypal.com → Sandbox accounts.",
  cashfree: "Use a test card or UPI ID from Cashfree's test data page.",
  mollie: "Pick any method and choose Paid on Mollie's test screen.",
  flutterwave: "Use a test card from Flutterwave's testing helpers page.",
  paystack: "Use card 4084 0840 8408 4081, any future date, CVV 408.",
  airwallex: "Use a test card from Airwallex's test card numbers page.",
  checkoutcom: "Use card 4242 4242 4242 4242, any future date and CVV 100.",
  adyen: "Use a test card from Adyen's test card numbers page.",
  square: "Use card 4111 1111 1111 1111, any future date and any CVV.",
};

/** Send a small payment through a gateway and check that it arrived. */
function TestPayment({ method, name, test }: { method: string; name: string; test: boolean | null | undefined }) {
  const [step, setStep] = useState<"idle" | "confirm" | "open" | "checking">("idle");
  const [pay, setPay] = useState<{ id: string; amount: number; currency: string } | null>(null);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

  async function start() {
    setResult(null);
    setStep("checking");
    const r = await fetch("/api/site/payments/test", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ method }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || !d.url) {
      setStep("idle");
      return setResult({ ok: false, text: d.error || `${name} did not open a test payment.` });
    }
    setPay({ id: d.id, amount: d.amount, currency: d.currency });
    setStep("open");
    window.open(d.url, "_blank", "noopener");
  }
  const check = useCallback(async () => {
    if (!pay) return;
    setStep("checking");
    const r = await fetch(`/api/site/payments/test?method=${method}&id=${encodeURIComponent(pay.id)}`);
    const d = await r.json().catch(() => ({}));
    setStep("open");
    if (!r.ok) return setResult({ ok: false, text: d.error || "Could not check the payment." });
    if (d.paid) {
      setResult({ ok: true, text: `It works. ${name} received ${d.currency ?? pay.currency} ${Number(d.amount ?? pay.amount).toFixed(2)} and OrchidBird read it back.${test ? "" : ` Refund it in your ${name} dashboard.`}` });
      setStep("idle");
      setPay(null);
    } else if (d.cancelled) {
      setResult({ ok: false, text: "That test payment was cancelled or expired. Send a new one." });
      setStep("idle");
      setPay(null);
    } else setResult({ ok: false, text: "Not paid yet. Finish the payment in the other tab, then check again." });
  }, [pay, method, name, test]);

  useEffect(() => {
    if (step !== "open") return;
    const onFocus = () => void check();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [step, check]);

  return (
    <div className="flex flex-col gap-2 rounded-xl border border-dashed p-3">
      <div className="text-sm font-semibold">Test it</div>
      <p className="m-0 text-xs text-muted-foreground">
        {test
          ? `Your keys are in test mode, so no real money moves. ${TEST_TIPS[method] ?? ""}`
          : test === false
            ? `Your keys are live: a test is a real payment of a small amount (about 1 USD, or ₹10). Refund it afterwards in your ${name} dashboard. To test without real money, save test keys first.`
            : "Send a small payment through this gateway and check it arrives."}
      </p>
      {step === "confirm" ? (
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={start} className="min-h-10 rounded-xl bg-amber-600 px-4 text-sm font-semibold text-white">Yes, make a real small payment</button>
          <button type="button" onClick={() => setStep("idle")} className="min-h-10 rounded-xl border px-4 text-sm">Cancel</button>
        </div>
      ) : step === "idle" ? (
        <button type="button" onClick={() => (test ? start() : setStep("confirm"))} className="min-h-10 self-start rounded-xl border px-4 text-sm font-medium hover:bg-muted">Send a test payment</button>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" disabled={step === "checking"} onClick={check} className="min-h-10 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 text-sm font-semibold text-white disabled:opacity-50">{step === "checking" ? "Checking…" : "Check if it arrived"}</button>
          <span className="text-xs text-muted-foreground">Pay {pay ? `${pay.currency} ${pay.amount}` : ""} in the tab that opened.</span>
        </div>
      )}
      {result && <p role="status" className={`m-0 rounded-lg p-2 text-sm ${result.ok ? "bg-emerald-50 text-emerald-900" : "bg-amber-50 text-amber-900"}`}>{result.text}</p>}
    </div>
  );
}

function Provider({ name, logo, logoSrc, logoSite, color, blurb, fees, connected, on, hint, test, region, method, countries, onCountries, children, onToggle, onDisconnect, busy }: {
  name: string; logo: string; logoSrc?: string; logoSite?: string; color: string; blurb: string; fees: string; connected: boolean; on: boolean; hint?: string | null; test?: boolean | null; region?: string; method: string;
  countries?: string; onCountries?: (v: string) => void;
  children: React.ReactNode; onToggle: (v: boolean) => void; onDisconnect: () => void; busy: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <section className="rounded-2xl border bg-card shadow-sm">
      <div className="flex flex-wrap items-center gap-3 p-4">
        <Logo src={logoSrc} site={logoSite} letter={logo} color={color} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold">{name}</span>
            <Badge on={on} connected={connected} />
            {connected && test === true && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900">Test mode</span>}
            {connected && test === false && <span className="rounded-full bg-sky-100 px-2 py-0.5 text-xs font-semibold text-sky-900">Live</span>}
            {region && <span className="text-xs text-muted-foreground">· {region}</span>}
          </div>
          <p className="m-0 text-sm text-muted-foreground">{blurb}</p>
          <p className="m-0 text-xs text-muted-foreground">{connected && hint ? `${hint} · ` : ""}{fees}</p>
        </div>
        <button type="button" onClick={() => setOpen(!open)} className="min-h-10 rounded-xl border px-4 text-sm font-medium hover:bg-muted">{connected ? (open ? "Close" : "Manage") : open ? "Close" : "Set up"}</button>
        <Toggle on={on && connected} disabled={!connected || busy} onChange={onToggle} label={`${name} on`} />
      </div>
      {open && (
        <div className="flex flex-col gap-3 border-t p-4">
          {children}
          {isRegional(method) && onCountries && (
            <label className="flex flex-col gap-1 text-xs font-medium">Show to buyers in
              <select value={countries === "all" ? "all" : "region"} disabled={busy} onChange={(e) => onCountries(e.target.value)} className={field}>
                <option value="region">{REGION_LABEL[method] ?? "Its region"} only (recommended)</option>
                <option value="all">All countries</option>
              </select>
            </label>
          )}
          {connected && <TestPayment method={method} name={name} test={test} />}
          {connected && <button type="button" onClick={onDisconnect} className="self-start text-sm text-red-700 underline">Disconnect {name}</button>}
        </div>
      )}
    </section>
  );
}

/** One of the newer gateways: keys, the currency it charges in, and its own steps. */
function GatewayCard({ id, st, busy, f, set, save, disconnect, countries }: {
  id: GatewayId;
  countries?: string;
  st: GwState;
  busy: boolean;
  f: Record<string, string>;
  set: (k: string) => (e: { target: { value: string } }) => void;
  save: (body: Record<string, unknown>, done: string, clear?: string[]) => Promise<void>;
  disconnect: (method: string, name: string) => Promise<void>;
}) {
  const g = GATEWAYS[id];
  const kid = `${id}_id`, ksec = `${id}_secret`, kex = `${id}_extra`, kenv = `${id}_env`;
  const env = f[kenv] ?? st.env ?? "live";
  const can = !!f[ksec]?.trim() && (!g.keyIdLabel || !!f[kid]?.trim());
  return (
    <Provider method={id} name={g.name} logo={g.name[0]} logoSrc={g.logo} logoSite={g.site} color={g.color} region={g.region} blurb={g.tagline} fees={g.fees} connected={st.connected} on={st.on} hint={st.hint} test={st.test} busy={busy}
      countries={countries} onCountries={(v) => save({ method: id, countries: v }, v === "all" ? `${g.name} shows in every country.` : `${g.name} shows in ${REGION_LABEL[id] ?? "its region"} only.`)}
      onToggle={(v) => save({ method: id, on: v }, v ? `${g.name} is on.` : `${g.name} is off.`)} onDisconnect={() => disconnect(id, g.name)}>
      <ol className="m-0 list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
        <li>Sign in to {g.name} and open the <a href={g.keysUrl} target="_blank" rel="noopener noreferrer" className="font-medium text-primary underline">API keys page</a>.</li>
        <li>Copy {g.keyIdLabel ? `the ${g.keyIdLabel} and ` : "the "}{g.secretLabel.toLowerCase()}. Use test keys first to try it safely.</li>
        <li>Paste {g.keyIdLabel ? "them" : "it"} here. {g.keyIdLabel ? "They are" : "It is"} checked with {g.name} and the secret is never shown again.</li>
      </ol>
      <div className="grid gap-3 sm:grid-cols-3">
        {g.keyIdLabel && <label className="flex flex-col gap-1 text-xs font-medium">{g.keyIdLabel}<input value={f[kid] ?? ""} onChange={set(kid)} autoComplete="off" spellCheck={false} placeholder={st.hint ?? `Paste your ${g.keyIdLabel}`} className={field} /></label>}
        <label className={`flex flex-col gap-1 text-xs font-medium ${g.keyIdLabel && !g.secretIsKeyFile ? "" : "sm:col-span-2"}`}>{g.secretLabel}{g.secretIsKeyFile ? <textarea value={f[ksec] ?? ""} onChange={set(ksec)} autoComplete="off" spellCheck={false} rows={4} placeholder={st.connected ? "Saved, paste to replace" : g.secretHint} className={`${field} font-mono text-[11px] [-webkit-text-security:disc]`} /> : <input type="password" value={f[ksec] ?? ""} onChange={set(ksec)} autoComplete="new-password" placeholder={st.connected ? "Saved, paste to replace" : g.secretHint} className={field} />}</label>
        <label className="flex flex-col gap-1 text-xs font-medium">Charge buyers in
          <select value={st.currency} disabled={busy} onChange={(e) => save({ method: id, currency: e.target.value }, `${g.name} charges in ${e.target.value}.`)} className={field}>
            {g.currencies.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </label>
      </div>
      {(g.extraLabel || g.envChoice) && (
        <div className="grid gap-3 sm:grid-cols-2">
          {g.extraLabel && <label className="flex flex-col gap-1 text-xs font-medium">{g.extraLabel}<input value={f[kex] ?? st.extra ?? ""} onChange={set(kex)} autoComplete="off" spellCheck={false} placeholder={g.extraHint} className={field} /></label>}
          {g.envChoice && (
            <label className="flex flex-col gap-1 text-xs font-medium">These keys are for
              <select value={env} onChange={set(kenv)} className={field}><option value="live">Live: real payments</option><option value="test">Test (sandbox): no real money</option></select>
            </label>
          )}
        </div>
      )}
      <p className="m-0 text-xs text-muted-foreground">
        {g.buyerCurrency
          ? `Buyers pay in the currency they pick on your store when ${g.name} takes it and you have a rate for it in Markets; otherwise in ${st.currency}.`
          : st.currency !== "USD"
            ? `Prices are in US dollars, so set a ${st.currency} rate in Markets before buyers pay in ${st.currency}.`
            : ""}
      </p>
      {g.requiresPhone && <p className="m-0 text-xs text-muted-foreground">{g.name} asks buyers for a phone number.</p>}
      <button type="button" disabled={busy || !can} onClick={() => save({ method: id, key_id: f[kid], secret: f[ksec], ...(g.extraLabel ? { extra: f[kex] ?? st.extra ?? "" } : {}), ...(g.envChoice ? { env } : {}) }, `${g.name} connected and on.`, [kid, ksec, kex, kenv])} className="min-h-10 self-start rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 text-sm font-semibold text-white disabled:opacity-50">
        {busy ? `Checking with ${g.name}…` : st.connected ? "Replace keys" : `Connect ${g.name}`}
      </button>
    </Provider>
  );
}

const MARKS = [
  ["visa", "Visa"], ["mastercard", "Mastercard"], ["americanexpress", "American Express"], ["applepay", "Apple Pay"], ["googlepay", "Google Pay"], ["paypal", "PayPal"],
] as const;

export function StorePayments() {
  const [s, setS] = useState<PaySettings | null>(null);
  const [f, setF] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const set = (k: string) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));

  const load = useCallback(async () => {
    const r = await fetch("/api/site/payments");
    const d = await r.json().catch(() => ({}));
    if (d.missing) setS({ missing: true } as PaySettings);
    else if (r.ok) {
      setS(d);
      setF((x) => ({ ...x, cod_note: d.cod.note, manual_title: d.manual.title, manual_details: d.manual.details, paypal_env: d.paypal.env }));
    }
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load once
    void load();
  }, [load]);

  async function save(body: Record<string, unknown>, done: string, clear: string[] = []) {
    setBusy(true);
    setMsg(null);
    const r = await fetch("/api/site/payments", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    setMsg(r.ok ? { ok: true, text: done } : { ok: false, text: d.error || "Could not save." });
    if (r.ok) {
      setF((x) => Object.fromEntries(Object.entries(x).filter(([k]) => !clear.includes(k))));
      await load();
    }
  }
  async function disconnect(method: string, name: string) {
    if (!confirm(`Disconnect ${name}? Buyers can't pay with it until you connect it again.`)) return;
    await fetch(`/api/site/payments?method=${method}`, { method: "DELETE" });
    await load();
  }

  if (!s) return <p className="text-sm text-muted-foreground">Loading…</p>;
  if (s.missing) return <p className="text-sm text-muted-foreground">Checkout needs migration 105. Run it in Supabase, then come back.</p>;
  const anyOn = (s.paypal.connected && s.paypal.on) || (s.stripe.connected && s.stripe.on) || (s.razorpay.connected && s.razorpay.on) || s.cod.on || s.manual.on || GATEWAY_IDS.some((id) => s.gateways?.[id]?.connected && s.gateways?.[id]?.on);

  return (
    <div className="flex w-full max-w-3xl flex-col gap-5">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight">Payments</h1>
        <p className="text-sm text-muted-foreground">Choose how buyers pay on your store. Money goes straight to your own accounts; OrchidBird takes no cut.</p>
      </div>

      {s.needs118 && <p className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">Run migration 118 in Supabase to add cards, UPI, cash on delivery and bank transfer. PayPal works now.</p>}

      <section className="flex flex-wrap items-center gap-4 rounded-2xl border bg-gradient-to-r from-indigo-50 to-violet-50 p-4 shadow-sm dark:from-indigo-500/10 dark:to-violet-500/10">
        <div className="min-w-0 flex-1">
          <div className="font-semibold">Checkout on your store</div>
          <div className="text-sm text-muted-foreground">{s.enabled ? "Open: buyers can pay on your store." : anyOn ? "Closed: buyers send their basket on WhatsApp instead." : "Turn on at least one way to pay below, then open checkout."}</div>
        </div>
        <Toggle on={s.enabled} disabled={busy || (!anyOn && !s.enabled)} onChange={(v) => save({ enabled: v }, v ? "Checkout is open." : "Checkout is closed.")} label="Checkout open" />
      </section>

      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-medium text-muted-foreground">Buyers can pay with</span>
        {MARKS.map(([f, label]) => (
          <span key={f} title={label} className="grid h-8 w-12 place-items-center rounded-md border bg-white px-1.5 shadow-sm">
            {/* eslint-disable-next-line @next/next/no-img-element -- small static brand mark */}
            <img src={`/pay/${f}.svg`} alt={label} className="max-h-5 w-full object-contain" />
          </span>
        ))}
        <span className="grid h-8 place-items-center rounded-md border bg-white px-2 text-[11px] font-black italic tracking-tight text-[#097939] shadow-sm">UPI</span>
        <span className="text-xs text-muted-foreground">and more, depending on what you turn on.</span>
      </div>
      {s.needs120 && <p className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">Run migration 120 in Supabase to add Airwallex, Checkout.com, Adyen, Square, Mollie, Cashfree, Flutterwave and Paystack.</p>}

      <h2 className="-mb-2 text-sm font-bold uppercase tracking-[0.12em] text-muted-foreground">Online payments</h2>

      <Provider method="razorpay" countries={s.regions?.razorpay} onCountries={s.needs120 ? undefined : (v) => save({ method: "razorpay", countries: v }, v === "all" ? "Razorpay shows in every country." : "Razorpay shows in India only.")} name="Razorpay" logo="R" logoSrc="/pay/razorpay.svg" region="India" test={s.razorpay.test} color="#0c2451" blurb="UPI, cards, net banking and wallets. Best for buyers in India." fees="Razorpay's own fees apply (about 2% in India)." connected={s.razorpay.connected} on={s.razorpay.on} hint={s.razorpay.hint} busy={busy}
        onToggle={(v) => save({ method: "razorpay", on: v }, v ? "Razorpay is on." : "Razorpay is off.")} onDisconnect={() => disconnect("razorpay", "Razorpay")}>
        <ol className="m-0 list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
          <li>Sign in at dashboard.razorpay.com and open <b>Account &amp; Settings → API Keys</b>.</li>
          <li>Click <b>Generate key</b> (Live mode for real payments) and copy the Key ID and Key Secret.</li>
          <li>Paste them here. They are checked with Razorpay and the secret is never shown again.</li>
        </ol>
        <p className="m-0 text-xs text-muted-foreground">Buyers are charged in rupees when your store has an INR rate in Markets; otherwise in US dollars (turn on international payments in Razorpay for that).</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-xs font-medium">Key ID<input value={f.rz_id ?? ""} onChange={set("rz_id")} autoComplete="off" spellCheck={false} placeholder={s.razorpay.hint ?? "rzp_live_…"} className={field} /></label>
          <label className="flex flex-col gap-1 text-xs font-medium">Key Secret<input type="password" value={f.rz_secret ?? ""} onChange={set("rz_secret")} autoComplete="new-password" placeholder={s.razorpay.connected ? "Saved, paste to replace" : "Paste the Key Secret"} className={field} /></label>
        </div>
        <button type="button" disabled={busy || !f.rz_id?.trim() || !f.rz_secret?.trim()} onClick={() => save({ method: "razorpay", key_id: f.rz_id, secret: f.rz_secret }, "Razorpay connected and on.", ["rz_id", "rz_secret"])} className="min-h-10 self-start rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 text-sm font-semibold text-white disabled:opacity-50">
          {busy ? "Checking with Razorpay…" : s.razorpay.connected ? "Replace keys" : "Connect Razorpay"}
        </button>
      </Provider>

      <Provider method="stripe" name="Stripe" logo="S" logoSrc="/pay/stripe.svg" region="40+ countries" test={s.stripe.test} color="#635bff" blurb="Cards, Apple Pay and Google Pay, in 40+ countries." fees="Stripe's own fees apply (about 2.9% + 30¢ in the US)." connected={s.stripe.connected} on={s.stripe.on} busy={busy}
        onToggle={(v) => save({ method: "stripe", on: v }, v ? "Stripe is on." : "Stripe is off.")} onDisconnect={() => disconnect("stripe", "Stripe")}>
        <ol className="m-0 list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
          <li>Sign in at dashboard.stripe.com and open <b>Developers → API keys</b>.</li>
          <li>Copy the <b>Secret key</b> (sk_live_…). A restricted key with Checkout Sessions write access also works.</li>
          <li>Paste it here. It is checked with Stripe and never shown again.</li>
        </ol>
        <label className="flex flex-col gap-1 text-xs font-medium">Secret key<input type="password" value={f.st_secret ?? ""} onChange={set("st_secret")} autoComplete="new-password" placeholder={s.stripe.connected ? "Saved, paste to replace" : "sk_live_…"} className={field} /></label>
        <button type="button" disabled={busy || !f.st_secret?.trim()} onClick={() => save({ method: "stripe", secret: f.st_secret }, "Stripe connected and on.", ["st_secret"])} className="min-h-10 self-start rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 text-sm font-semibold text-white disabled:opacity-50">
          {busy ? "Checking with Stripe…" : s.stripe.connected ? "Replace key" : "Connect Stripe"}
        </button>
      </Provider>

      <Provider method="paypal" name="PayPal" logo="P" logoSrc="/pay/paypal.svg" region="Worldwide" test={s.paypal.test} color="#003087" blurb="PayPal balance and cards, trusted by buyers worldwide." fees="PayPal's own fees apply." connected={s.paypal.connected} on={s.paypal.on} hint={s.paypal.hint ? `${s.paypal.hint} · ${s.paypal.env === "sandbox" ? "test mode" : "live"}` : null} busy={busy}
        onToggle={(v) => save({ method: "paypal", on: v }, v ? "PayPal is on." : "PayPal is off.")} onDisconnect={() => disconnect("paypal", "PayPal")}>
        <ol className="m-0 list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
          <li>Open developer.paypal.com, sign in with your business PayPal, and go to Apps &amp; Credentials.</li>
          <li>Pick Live (or Sandbox to test), create an app, and copy its Client ID and Secret.</li>
          <li>Paste them here. They are checked with PayPal and the secret is never shown again.</li>
        </ol>
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="flex flex-col gap-1 text-xs font-medium">Client ID<input value={f.pp_id ?? ""} onChange={set("pp_id")} autoComplete="off" spellCheck={false} placeholder={s.paypal.hint ?? "Paste your Client ID"} className={field} /></label>
          <label className="flex flex-col gap-1 text-xs font-medium">Secret<input type="password" value={f.pp_secret ?? ""} onChange={set("pp_secret")} autoComplete="new-password" placeholder={s.paypal.connected ? "Saved, paste to replace" : "Paste your Secret"} className={field} /></label>
          <label className="flex flex-col gap-1 text-xs font-medium">Mode
            <select value={f.paypal_env ?? "live"} onChange={set("paypal_env")} className={field}><option value="live">Live: real payments</option><option value="sandbox">Sandbox: test payments</option></select>
          </label>
        </div>
        <button type="button" disabled={busy || !f.pp_id?.trim() || !f.pp_secret?.trim()} onClick={() => save({ method: "paypal", client_id: f.pp_id, secret: f.pp_secret, env: f.paypal_env, on: true }, "PayPal connected and on.", ["pp_id", "pp_secret"])} className="min-h-10 self-start rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 text-sm font-semibold text-white disabled:opacity-50">
          {busy ? "Checking with PayPal…" : s.paypal.connected ? "Replace keys" : "Connect PayPal"}
        </button>
      </Provider>

      {s.gateways && !s.needs120 && (
        <>
          <h2 className="-mb-2 mt-2 text-sm font-bold uppercase tracking-[0.12em] text-muted-foreground">International gateways</h2>
          <p className="-mt-2 m-0 text-sm text-muted-foreground">Cards, Apple Pay, Google Pay and local methods for buyers anywhere, charged in their own currency.</p>
          {GATEWAY_IDS.filter((id) => GATEWAYS[id].region === "Worldwide" || id === "square").map((id) => s.gateways?.[id] && <GatewayCard key={id} id={id} countries={s.regions?.[id]} st={s.gateways[id]} busy={busy} f={f} set={set} save={save} disconnect={disconnect} />)}
          <h2 className="-mb-2 mt-2 text-sm font-bold uppercase tracking-[0.12em] text-muted-foreground">Regional gateways</h2>
          {GATEWAY_IDS.filter((id) => GATEWAYS[id].region !== "Worldwide" && id !== "square").map((id) => s.gateways?.[id] && <GatewayCard key={id} id={id} countries={s.regions?.[id]} st={s.gateways[id]} busy={busy} f={f} set={set} save={save} disconnect={disconnect} />)}
        </>
      )}

      <h2 className="-mb-2 mt-2 text-sm font-bold uppercase tracking-[0.12em] text-muted-foreground">Manual payment methods</h2>
      <p className="-mt-2 m-0 text-sm text-muted-foreground">Orders paid this way wait as <b>Awaiting payment</b> in Orders until you mark them paid. Cash-on-delivery orders can be packed and shipped straight away.</p>

      <section className="flex flex-col gap-3 rounded-2xl border bg-card p-4 shadow-sm">
        <div className="flex items-center gap-3">
          <span className="grid size-11 flex-none place-items-center rounded-xl bg-emerald-600 text-lg text-white">💵</span>
          <div className="min-w-0 flex-1"><div className="font-semibold">Cash on delivery</div><p className="m-0 text-sm text-muted-foreground">Buyers pay the courier when the order arrives.</p></div>
          <Toggle on={s.cod.on} disabled={busy || !!s.needs118} onChange={(v) => save({ method: "cod", on: v, note: f.cod_note ?? "" }, v ? "Cash on delivery is on." : "Cash on delivery is off.")} label="Cash on delivery on" />
        </div>
        <label className="flex flex-col gap-1 text-xs font-medium">Note for buyers (optional)
          <input value={f.cod_note ?? ""} onChange={set("cod_note")} onBlur={() => (f.cod_note ?? "") !== s.cod.note && save({ method: "cod", note: f.cod_note ?? "" }, "Saved.")} maxLength={500} placeholder="e.g. Available in India only. Please keep exact change." className={field} />
        </label>
      </section>

      <section className="flex flex-col gap-3 rounded-2xl border bg-card p-4 shadow-sm">
        <div className="flex items-center gap-3">
          <span className="grid size-11 flex-none place-items-center rounded-xl bg-sky-700 text-lg text-white">🏦</span>
          <div className="min-w-0 flex-1"><div className="font-semibold">Bank or UPI transfer</div><p className="m-0 text-sm text-muted-foreground">Buyers see your details after they order, and pay you directly.</p></div>
          <Toggle on={s.manual.on} disabled={busy || !!s.needs118} onChange={(v) => save({ method: "manual", on: v, title: f.manual_title ?? "", details: f.manual_details ?? "" }, v ? "Transfer is on." : "Transfer is off.")} label="Bank or UPI transfer on" />
        </div>
        <label className="flex flex-col gap-1 text-xs font-medium">Name buyers see
          <input value={f.manual_title ?? ""} onChange={set("manual_title")} maxLength={80} placeholder="Bank or UPI transfer" className={field} />
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium">Payment details
          <textarea value={f.manual_details ?? ""} onChange={set("manual_details")} rows={4} maxLength={1000} placeholder={"UPI ID: yourname@okbank\nBank: … · Account: … · IFSC: …"} className="w-full rounded-xl border bg-background p-3 text-sm" />
        </label>
        <button type="button" disabled={busy} onClick={() => save({ method: "manual", title: f.manual_title ?? "", details: f.manual_details ?? "" }, "Transfer details saved.")} className="min-h-10 self-start rounded-xl border px-4 text-sm font-medium hover:bg-muted">Save details</button>
      </section>

      {msg && <p role="status" className={`rounded-xl p-3 text-sm ${msg.ok ? "bg-emerald-50 text-emerald-900" : "bg-red-50 text-red-800"}`}>{msg.text}</p>}
    </div>
  );
}
