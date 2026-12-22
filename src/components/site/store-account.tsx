"use client";

// A store buyer's account page: email → 6-digit code → orders and address.

import { useCallback, useEffect, useMemo, useState } from "react";
import { COUNTRY_CODES } from "@/lib/store/checkout";

interface Order { id: string; number: string; status: string; fulfillment: string; tracking: string | null; total: number; currency: string; lines: { description: string; qty: number }[]; created_at: string }
interface Customer { email: string; name: string | null; phone: string | null; address: Record<string, string>; accepts_marketing: boolean }
interface Trade { status: "none" | "pending" | "approved" | "declined"; discount: number; company: string | null }
interface Data { mode: "off" | "optional" | "required"; store: string; welcome?: string; marketingDefault?: boolean; customer?: Customer | null; orders?: Order[]; wholesaleOn?: boolean; wholesale?: Trade | null }

const input = "min-h-[46px] w-full rounded-xl border border-[#ddd5c8] bg-white px-3 text-[15px] text-[#1b1722] outline-none focus:border-[#1b1722]";
const btn = "inline-flex min-h-[48px] items-center justify-center rounded-xl bg-[#1b1722] px-5 text-[15px] font-semibold text-white disabled:opacity-50";
const STATUS: Record<string, string> = { paid: "Paid", pending: "Not paid", refunded: "Refunded" };
const SHIP: Record<string, string> = { unfulfilled: "Preparing", packed: "Packed", shipped: "Shipped", delivered: "Delivered" };

export function StoreAccount({ token, store, home, next }: { token: string; store: string; home: string; next: "checkout" | "wholesale" | null }) {
  const api = `/api/public/store/${token}/account`;
  const [data, setData] = useState<Data | null>(null);
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [marketing, setMarketing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    const d = (await fetch(api, { cache: "no-store" }).then((r) => r.json()).catch(() => null)) as Data | null;
    setData(d ?? { mode: "off", store });
    if (d?.marketingDefault) setMarketing(true);
  }, [api, store]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- first load
    void load();
  }, [load]);

  async function post(body: Record<string, unknown>) {
    setBusy(true);
    setMsg(null);
    const r = await fetch(api, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) setMsg({ ok: false, text: d.error || "Something went wrong. Please try again." });
    return r.ok;
  }

  async function sendCode(e?: React.FormEvent) {
    e?.preventDefault();
    if (await post({ action: "code", email })) {
      setStep("code");
      setMsg({ ok: true, text: `We emailed a 6-digit code to ${email}.` });
    }
  }
  async function verify(e: React.FormEvent) {
    e.preventDefault();
    if (await post({ action: "verify", email, code, name, marketing })) {
      if (next === "checkout") {
        window.location.href = home;
        return;
      }
      if (next === "wholesale") {
        window.location.href = `${home.replace(/\/$/, "")}/wholesale`;
        return;
      }
      await load();
    }
  }

  return (
    <main className="min-h-screen bg-[#fbf8f3] px-4 py-10 font-sans text-[#1b1722]">
      <div className="mx-auto flex w-full max-w-xl flex-col gap-6">
        <div className="flex items-center justify-between">
          <a href={home} className="text-sm font-semibold underline">← {store}</a>
          {data?.customer && (
            <button type="button" className="text-sm underline" onClick={async () => { await post({ action: "logout" }); setStep("email"); setCode(""); await load(); }}>
              Sign out
            </button>
          )}
        </div>
        {!data ? (
          <p className="text-sm text-[#5a5270]">Loading…</p>
        ) : data.mode === "off" ? (
          <Card><h1 className="m-0 text-2xl font-semibold">Accounts are not open</h1><p className="m-0 text-[#4a4452]">{store} takes orders without an account. Go back to the store to shop.</p></Card>
        ) : data.customer ? (
          <Signed customer={data.customer} orders={data.orders ?? []} post={post} reload={load} busy={busy} msg={msg} prefix={home.replace(/\/$/, "")} trade={data.wholesaleOn ? data.wholesale ?? { status: "none", discount: 0, company: null } : null} />
        ) : (
          <Card>
            <h1 className="m-0 text-2xl font-semibold">{step === "email" ? "Sign in" : "Check your email"}</h1>
            <p className="m-0 text-[#4a4452]">{step === "email" ? data.welcome : `Enter the code we sent to ${email}.`}</p>
            {step === "email" ? (
              <form onSubmit={sendCode} className="flex flex-col gap-3">
                <label className="flex flex-col gap-1 text-sm font-medium">Email<input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className={input} /></label>
                <button type="submit" className={btn} disabled={busy || !email}>{busy ? "Sending…" : "Email me a code"}</button>
                <p className="m-0 text-xs text-[#5a5270]">No password needed. New here? The same code makes your account.</p>
              </form>
            ) : (
              <form onSubmit={verify} className="flex flex-col gap-3">
                <label className="flex flex-col gap-1 text-sm font-medium">6-digit code
                  <input inputMode="numeric" autoComplete="one-time-code" maxLength={6} required value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} className={`${input} text-center text-2xl tracking-[0.4em]`} />
                </label>
                <label className="flex flex-col gap-1 text-sm font-medium">Your name (new accounts)<input autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} className={input} /></label>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={marketing} onChange={(e) => setMarketing(e.target.checked)} />Email me news and offers</label>
                <button type="submit" className={btn} disabled={busy || code.length !== 6}>{busy ? "Checking…" : "Sign in"}</button>
                <button type="button" className="text-sm underline" onClick={() => sendCode()} disabled={busy}>Send a new code</button>
              </form>
            )}
            {msg && <p role={msg.ok ? "status" : "alert"} className={`m-0 rounded-xl p-3 text-sm ${msg.ok ? "bg-[#eef6ee] text-[#1d5b2a]" : "bg-[#fde8e8] text-[#8a1c1c]"}`}>{msg.text}</p>}
          </Card>
        )}
      </div>
    </main>
  );
}

function Card({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-col gap-4 rounded-3xl bg-white p-6 shadow-[0_12px_40px_rgba(27,23,34,.08)]">{children}</div>;
}

function Signed({ customer, orders, post, reload, busy, msg, prefix, trade }: { customer: Customer; orders: Order[]; post: (b: Record<string, unknown>) => Promise<boolean>; reload: () => Promise<void>; busy: boolean; msg: { ok: boolean; text: string } | null; prefix: string; trade: Trade | null }) {
  const [f, setF] = useState({ name: customer.name ?? "", phone: customer.phone ?? "", line1: customer.address.line1 ?? "", line2: customer.address.line2 ?? "", city: customer.address.city ?? "", state: customer.address.state ?? "", postcode: customer.address.postcode ?? "", country: customer.address.country ?? "" });
  const [marketing, setMarketing] = useState(customer.accepts_marketing);
  const [saved, setSaved] = useState(false);
  const countries = useMemo(() => {
    let names: Intl.DisplayNames | null = null;
    try { names = new Intl.DisplayNames(["en"], { type: "region" }); } catch { names = null; }
    return COUNTRY_CODES.map((c) => ({ code: c, name: names?.of(c) ?? c })).sort((a, b) => a.name.localeCompare(b.name));
  }, []);
  const money = (n: number, c: string) => new Intl.NumberFormat(undefined, { style: "currency", currency: c || "USD" }).format(Number(n));
  return (
    <>
      <Card>
        <h1 className="m-0 text-2xl font-semibold">Hi{customer.name ? `, ${customer.name.split(" ")[0]}` : ""}</h1>
        <p className="m-0 text-[#4a4452]">{customer.email}</p>
        <div className="flex flex-wrap gap-2 text-sm">
          <a href={`${prefix}/saved`} className="rounded-full border border-[#ddd5c8] px-4 py-2 font-medium">Saved items</a>
          <a href={`${prefix}/collections/all`} className="rounded-full border border-[#ddd5c8] px-4 py-2 font-medium">Shop</a>
        </div>
      </Card>
      {trade && (
        <Card>
          <h2 className="m-0 text-lg font-semibold">Wholesale</h2>
          <p className="m-0 text-sm text-[#4a4452]">
            {trade.status === "approved" ? `Approved${trade.company ? ` for ${trade.company}` : ""}: ${trade.discount}% off every product while you're signed in.` : trade.status === "pending" ? "Your trade application is being reviewed." : trade.status === "declined" ? "Your last application wasn't approved. You can apply again with more detail." : "Buying for a salon, shop or brand? Apply for trade prices."}
          </p>
          <a href={`${prefix}/wholesale`} className={`${btn} self-start`}>{trade.status === "approved" ? "Ask for a quote" : trade.status === "pending" ? "See your application" : "Apply for wholesale"}</a>
        </Card>
      )}
      <Card>
        <h2 className="m-0 text-lg font-semibold">Your orders</h2>
        {orders.length === 0 ? (
          <p className="m-0 text-sm text-[#5a5270]">No orders yet.</p>
        ) : (
          <ul className="m-0 flex list-none flex-col divide-y divide-[#efe9df] p-0">
            {orders.map((o) => (
              <li key={o.id} className="flex flex-col gap-1 py-3">
                <div className="flex items-center justify-between gap-3">
                  <span className="font-semibold">{o.number}</span>
                  <span className="tabular-nums font-semibold">{money(o.total, o.currency)}</span>
                </div>
                <div className="text-sm text-[#5a5270]">
                  {new Date(o.created_at).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })} · {STATUS[o.status] ?? o.status}
                  {o.status === "paid" ? ` · ${SHIP[o.fulfillment] ?? o.fulfillment}` : ""}
                </div>
                <div className="text-sm">{(o.lines ?? []).map((l) => `${l.qty} × ${l.description}`).join(", ")}</div>
                {o.status === "paid" && <Progress step={o.fulfillment} />}
                {o.tracking && (
                  <div className="text-sm">
                    Tracking: <b>{o.tracking}</b>{" "}
                    <a href={trackingUrl(o.tracking)} target="_blank" rel="noopener noreferrer" className="underline">Track parcel</a>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
      <Card>
        <h2 className="m-0 text-lg font-semibold">Delivery address</h2>
        <form
          className="grid grid-cols-2 gap-3"
          onSubmit={async (e) => {
            e.preventDefault();
            setSaved(false);
            if (await post({ action: "save", name: f.name, phone: f.phone, marketing, address: { line1: f.line1, line2: f.line2, city: f.city, state: f.state, postcode: f.postcode, country: f.country } })) {
              setSaved(true);
              await reload();
            }
          }}
        >
          {([["name", "Full name", true], ["phone", "Phone / WhatsApp", true], ["line1", "Street address", true], ["line2", "Apartment, suite", true], ["city", "City", false], ["state", "State or region", false], ["postcode", "Postcode", false]] as const).map(([k, label, wide]) => (
            <label key={k} className={`flex flex-col gap-1 text-sm font-medium ${wide ? "col-span-2" : ""}`}>
              {label}
              <input value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} className={input} />
            </label>
          ))}
          <label className="flex flex-col gap-1 text-sm font-medium">Country
            <select value={f.country} onChange={(e) => setF({ ...f, country: e.target.value })} className={input}>
              <option value="">Choose</option>
              {countries.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
            </select>
          </label>
          <label className="col-span-2 flex items-center gap-2 text-sm"><input type="checkbox" checked={marketing} onChange={(e) => setMarketing(e.target.checked)} />Email me news and offers</label>
          <button type="submit" className={`${btn} col-span-2`} disabled={busy}>{busy ? "Saving…" : "Save"}</button>
          {saved && <p className="col-span-2 m-0 text-sm text-[#1d5b2a]">Saved.</p>}
          {msg && !msg.ok && <p role="alert" className="col-span-2 m-0 text-sm text-[#8a1c1c]">{msg.text}</p>}
        </form>
      </Card>
    </>
  );
}

const STEPS = ["unfulfilled", "packed", "shipped", "delivered"];
function Progress({ step }: { step: string }) {
  const at = Math.max(0, STEPS.indexOf(step));
  return (
    <ol className="m-0 mt-1 grid list-none grid-cols-4 gap-1 p-0" aria-label="Order progress">
      {STEPS.map((s, i) => (
        <li key={s} className="flex flex-col gap-1">
          <span className={`h-1.5 rounded-full ${i <= at ? "bg-[#1b1722]" : "bg-[#e6dfd3]"}`} />
          <span className={`text-[11px] ${i <= at ? "font-semibold" : "text-[#8a8294]"}`}>{SHIP[s]}</span>
        </li>
      ))}
    </ol>
  );
}

/** A tracking number or link: links open as they are; numbers open the courier's page when we can tell which, else a universal tracker. */
export function trackingUrl(t: string): string {
  const v = t.trim();
  if (/^https?:\/\//i.test(v)) return v;
  const n = v.replace(/\s+/g, "");
  if (/^\d{10}$/.test(n)) return `https://www.dhl.com/global-en/home/tracking.html?tracking-id=${n}`;
  if (/^\d{12}$|^\d{15}$/.test(n)) return `https://www.fedex.com/fedextrack/?trknbr=${n}`;
  if (/^1Z[0-9A-Z]{16}$/i.test(n)) return `https://www.ups.com/track?tracknum=${n}`;
  if (/^(94|93|92|95)\d{20}$|^[A-Z]{2}\d{9}US$/i.test(n)) return `https://tools.usps.com/go/TrackConfirmAction?tLabels=${n}`;
  return `https://t.17track.net/en#nums=${encodeURIComponent(n)}`;
}
