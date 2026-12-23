"use client";

// Stores → Domains: search and buy a new domain (Name.com through OrchidBird),
// the domains bought, and, for the OrchidBird owner, the reseller connection.

import { DomainDns } from "./domain-dns";
import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Loader2, Search, ShoppingCart, X } from "lucide-react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";

interface Hit { domain: string; available: boolean; premium: boolean; price: number | null; renewal: number | null }
interface Order { id: string; domain: string; years: number; price_usd: number; renewal_usd: number | null; status: string; expires_at: string | null; autorenew: boolean; error: string | null; mode: string; created_at: string }

const card = "rounded-3xl border bg-white p-5 shadow-[0_1px_2px_rgba(20,15,34,.04),0_12px_32px_-16px_rgba(20,15,34,.12)]";
const input = "h-10 w-full rounded-xl border bg-white px-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#4f46e5]/40";
const usd = (n: number | null | undefined) => (typeof n === "number" ? `$${n.toFixed(2)}` : "—");
const STATUS: Record<string, { t: string; c: string }> = {
  registered: { t: "Active", c: "bg-emerald-50 text-emerald-700" },
  paid: { t: "Registering…", c: "bg-sky-50 text-sky-700" },
  pending_payment: { t: "Waiting for payment", c: "bg-amber-50 text-amber-800" },
  failed: { t: "Needs help", c: "bg-red-50 text-red-700" },
  cancelled: { t: "Cancelled", c: "bg-[#f4f2fa] text-[#6b6280]" },
};

const COUNTRIES = [["IN", "India"], ["US", "United States"], ["GB", "United Kingdom"], ["AE", "UAE"], ["NG", "Nigeria"], ["ZA", "South Africa"], ["CA", "Canada"], ["AU", "Australia"], ["SG", "Singapore"], ["DE", "Germany"], ["FR", "France"]] as const;

function BuyDialog({ hit, test, owner, onClose, onDone }: { hit: Hit; test: boolean; owner: boolean; onClose: () => void; onDone: () => void }) {
  const [years, setYears] = useState(1);
  const [quotes, setQuotes] = useState<{ years: number; price: number; cost?: number }[] | null>(null);
  // The owner can look at the dialog as a customer sees it.
  const [asCustomer, setAsCustomer] = useState(false);
  const mine = owner && !asCustomer;
  const [use, setUse] = useState<"store" | "app">("store");
  const [f, setF] = useState({ firstName: "", lastName: "", companyName: "", address1: "", city: "", state: "", zip: "", country: "IN", email: "", phone: "+91" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => {
    let on = true;
    void fetch("/api/site/domains/shop", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "quote", domain: hit.domain }) })
      .then(async (r) => ({ ok: r.ok, d: await r.json().catch(() => ({})) }))
      .then(({ ok, d }) => { if (!on) return; if (ok) { setQuotes(d.quotes); if (!d.quotes.some((x: { years: number }) => x.years === 1)) setYears(d.quotes[0].years); } else { setQuotes([]); setErr(d.error || "Could not get the price."); } })
      .catch(() => { if (on) { setQuotes([]); setErr("Could not get the price. Check your connection."); } });
    return () => { on = false; };
  }, [hit.domain]);
  const amount = (x: { price: number; cost?: number } | undefined) => (x ? (mine ? x.cost ?? x.price : x.price) : null);
  const total = amount(quotes?.find((x) => x.years === years));
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF((v) => ({ ...v, [k]: e.target.value }));
  async function pay() {
    setBusy(true);
    setErr("");
    const r = await fetch("/api/site/domains/shop", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "buy", domain: hit.domain, years, contact: f, use, shown: total }) });
    const d = await r.json().catch(() => ({}));
    if (r.ok && d.registered) { toast.success(`${d.domain} is registered${d.test ? " (test)" : ""}. Cost $${Number(d.cost).toFixed(2)} from your Name.com account.`); onDone(); return; }
    if (!r.ok || !d.approveUrl) { setBusy(false); setErr(d.error || "Could not start the payment."); return; }
    window.location.href = d.approveUrl;
  }
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-label={`Buy ${hit.domain}`} onClick={onClose}>
      <div className="flex max-h-[92vh] w-full max-w-xl flex-col overflow-y-auto rounded-t-3xl bg-white p-5 sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-xs uppercase tracking-wider text-[#6b6280]">Buy domain</p>
            <p className="font-display text-3xl leading-tight">{hit.domain}</p>
          </div>
          <button type="button" aria-label="Close" onClick={onClose} className="rounded-lg p-2 hover:bg-[#f4f2fa]"><X className="size-4" /></button>
        </div>
        {test && <p className="mb-3 rounded-xl bg-amber-50 p-3 text-xs text-amber-900">Test mode: this is a practice purchase. The domain is not registered for real.</p>}
        <div className="mb-4 flex flex-wrap gap-2">
          {quotes === null && <p className="flex items-center gap-2 text-sm text-[#6b6280]"><Loader2 className="size-4 animate-spin" /> Getting the price</p>}
          {quotes?.map(({ years: y, ...x }) => (
            <button key={y} type="button" onClick={() => setYears(y)} aria-pressed={years === y} className={`rounded-xl border px-4 py-2 text-sm ${years === y ? "border-[#140f22] bg-[#140f22] text-white" : "hover:bg-[#f4f2fa]"}`}>
              {y} year{y > 1 ? "s" : ""} · {usd(amount(x))}
            </button>
          ))}
        </div>
        {owner && (
          <label className="mb-3 flex items-center gap-2 text-sm"><input type="checkbox" checked={asCustomer} onChange={(e) => setAsCustomer(e.target.checked)} /> See this as a customer</label>
        )}
        {mine && (
          <div className="mb-4 rounded-2xl border border-[#4f46e5]/30 bg-[#f6f3ff] p-3 text-sm">
            <p className="font-semibold">OrchidBird owner purchase</p>
            <p className="mb-2 text-xs text-[#6b6280]">Only you see this box. No PayPal: Name.com charges your reseller account at cost. Customers pay the full price with PayPal.</p>
            <div className="flex gap-2">
              {(["store", "app"] as const).map((u) => (
                <button key={u} type="button" onClick={() => setUse(u)} aria-pressed={use === u} className={`rounded-xl border px-3 py-1.5 text-xs ${use === u ? "border-[#140f22] bg-[#140f22] text-white" : "bg-white"}`}>
                  {u === "store" ? "Connect to my store" : "For the OrchidBird app (don't connect a store)"}
                </button>
              ))}
            </div>
          </div>
        )}
        <p className="mb-2 text-sm font-semibold">Owner details</p>
        <p className="mb-3 text-xs text-[#6b6280]">The registry needs the real owner. A verification email goes to this address: confirm it within 15 days or the domain is paused.</p>
        <div className="grid grid-cols-2 gap-2">
          <input className={input} placeholder="First name" aria-label="First name" value={f.firstName} onChange={set("firstName")} />
          <input className={input} placeholder="Last name" aria-label="Last name" value={f.lastName} onChange={set("lastName")} />
          <input className={`${input} col-span-2`} placeholder="Company (optional)" aria-label="Company" value={f.companyName} onChange={set("companyName")} />
          <input className={`${input} col-span-2`} placeholder="Street address" aria-label="Street address" value={f.address1} onChange={set("address1")} />
          <input className={input} placeholder="City" aria-label="City" value={f.city} onChange={set("city")} />
          <input className={input} placeholder="State" aria-label="State" value={f.state} onChange={set("state")} />
          <input className={input} placeholder="Postcode" aria-label="Postcode" value={f.zip} onChange={set("zip")} />
          <select className={input} aria-label="Country" value={f.country} onChange={set("country")}>{COUNTRIES.map(([c, n]) => <option key={c} value={c}>{n}</option>)}</select>
          <input className={input} type="email" placeholder="Email" aria-label="Email" value={f.email} onChange={set("email")} />
          <input className={input} inputMode="tel" placeholder="+919876543210" aria-label="Phone with country code" value={f.phone} onChange={set("phone")} />
        </div>
        {err && <p role="alert" className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-800">{err}</p>}
        <div className="mt-4 flex items-center gap-3 border-t pt-4">
          <div className="flex-1 text-sm"><p className="font-semibold">{usd(total)}{years > 1 ? ` for ${years} years` : " for the first year"}</p><p className="text-xs text-[#6b6280]">Renews at {usd(hit.renewal)}/year after that · WHOIS privacy included where the extension allows</p></div>
          <button type="button" onClick={() => void pay()} disabled={busy || total === null || (owner && asCustomer)} className="flex h-11 items-center gap-2 rounded-xl bg-[#4f46e5] px-5 text-sm font-semibold text-white disabled:opacity-60">
            {busy ? <Loader2 className="size-4 animate-spin" /> : <ShoppingCart className="size-4" />} {mine ? "Register now" : "Pay with PayPal"}
          </button>
        </div>
        <p className="mt-2 text-[11px] text-[#6b6280]">Domains can&apos;t be refunded once registered. After payment the domain is connected to your store automatically.</p>
      </div>
    </div>
  );
}

function RegistrarAdmin() {
  const [st, setSt] = useState<{ username: string; has_token: boolean; mode: "test" | "live"; markup_pct: number; min_margin_usd: number; enabled: boolean; balance: number | null; error: string | null } | null>(null);
  const [show, setShow] = useState(false);
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    const r = await fetch("/api/platform/registrar");
    if (!r.ok) return;
    const d = await r.json();
    if (!d.missing) setSt(d);
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load once
    void load();
  }, [load]);
  if (!st) return null;
  async function save(extra: Record<string, unknown> = {}) {
    if (!st) return;
    setBusy(true);
    const r = await fetch("/api/platform/registrar", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username: st.username, mode: st.mode, markup_pct: st.markup_pct, min_margin_usd: st.min_margin_usd, enabled: st.enabled, ...(token ? { token } : {}), ...extra }) });
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    setToken("");
    if (!r.ok) { toast.error(d.error || "Could not save"); return; }
    if (d.error) toast.error(d.error); else toast.success(d.balance !== null ? `Connected. Name.com balance $${Number(d.balance).toFixed(2)}` : "Saved");
    void load();
  }
  return (
    <div className={`${card} border-[#4f46e5]/30`}>
      <button type="button" onClick={() => setShow((v) => !v)} className="flex w-full items-center gap-2 text-left">
        <span className="rounded-full bg-[#f1edff] px-2 py-0.5 text-[11px] font-semibold text-[#4b32c8]">OrchidBird owner</span>
        <span className="flex-1 font-semibold">Domain sales: Name.com reseller</span>
        <span className={`rounded-full px-2 py-0.5 text-xs ${st.enabled ? "bg-emerald-50 text-emerald-700" : "bg-[#f4f2fa] text-[#6b6280]"}`}>{st.enabled ? `On · ${st.mode}` : "Off"}</span>
      </button>
      {show && (
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-sm">Name.com username<input className={input} value={st.username} onChange={(e) => setSt({ ...st, username: e.target.value })} autoComplete="off" /></label>
          <label className="flex flex-col gap-1 text-sm">API token {st.mode === "test" ? "(test token)" : "(production token)"}<input className={input} type="password" value={token} onChange={(e) => setToken(e.target.value)} placeholder={st.has_token ? "Saved. Paste a new one to replace it" : "Paste the token"} autoComplete="new-password" /></label>
          <label className="flex flex-col gap-1 text-sm">Mode
            <select className={input} value={st.mode} onChange={(e) => setSt({ ...st, mode: e.target.value as "test" | "live" })}><option value="test">Test (sandbox, no real domains)</option><option value="live">Live (real domains, real charges)</option></select>
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-sm">Markup %<input className={input} type="number" min={0} max={500} value={st.markup_pct} onChange={(e) => setSt({ ...st, markup_pct: Number(e.target.value) })} /></label>
            <label className="flex flex-col gap-1 text-sm">Min margin $<input className={input} type="number" min={0} step="0.5" value={st.min_margin_usd} onChange={(e) => setSt({ ...st, min_margin_usd: Number(e.target.value) })} /></label>
          </div>
          <div className="flex items-center gap-3 rounded-2xl border p-3 sm:col-span-2">
            <div className="flex-1 text-sm"><p className="font-medium">Sell domains to businesses</p><p className="text-xs text-[#6b6280]">{st.balance !== null ? `Name.com balance: $${st.balance.toFixed(2)}. ` : ""}{st.error ? `Connection: ${st.error}` : "Buyers pay OrchidBird by PayPal; Name.com is charged from your balance."}</p></div>
            <Switch checked={st.enabled} onCheckedChange={(v) => setSt({ ...st, enabled: v })} aria-label="Sell domains" />
          </div>
          <button type="button" onClick={() => void save()} disabled={busy} className="h-10 rounded-xl bg-[#140f22] text-sm font-semibold text-white disabled:opacity-60 sm:col-span-2">{busy ? "Saving…" : "Save and test connection"}</button>
        </div>
      )}
    </div>
  );
}

export function DomainShop({ onBought }: { onBought?: () => void }) {
  const [info, setInfo] = useState<{ enabled: boolean; test: boolean; owner?: boolean; orders: Order[] } | null>(null);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Hit[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [buy, setBuy] = useState<Hit | null>(null);
  const [dnsFor, setDnsFor] = useState<string | null>(null);
  const load = useCallback(async () => {
    const d = await fetch("/api/site/domains/shop").then((r) => (r.ok ? r.json() : null)).catch(() => null);
    if (d) setInfo(d);
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load once
    void load();
    const p = new URLSearchParams(window.location.search);
    const b = p.get("bought");
    if (b === "failed") toast.error(`Payment received but ${p.get("domain") ?? "the domain"} could not be registered. We'll sort it out or refund you.`);
    else if (b === "unpaid") toast.error("The payment didn't go through. Nothing was charged.");
    else if (b === "error") toast.error("Something went wrong with that order.");
    else if (b) { toast.success(`${b} is yours and connected to your store.`); onBought?.(); }
    if (b || p.get("cancelled")) window.history.replaceState(null, "", "/store/domains");
  }, [load, onBought]);

  async function search(e?: React.FormEvent) {
    e?.preventDefault();
    if (q.trim().length < 2) return;
    setBusy(true);
    const r = await fetch("/api/site/domains/shop", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "search", keyword: q }) });
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { toast.error(d.error || "Search failed"); return; }
    setHits(d.results ?? []);
  }

  return (
    <div className="flex flex-col gap-4">
      {info?.owner && <RegistrarAdmin />}
      {info?.enabled && (
        <div className={card}>
          <div className="mb-3 flex items-center gap-2">
            <h2 className="flex-1 font-semibold">Buy a new domain</h2>
            {info.test && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800">Test mode</span>}
          </div>
          <form onSubmit={(e) => void search(e)} className="flex gap-2">
            <label className="relative flex-1">
              <span className="sr-only">Search for a domain</span>
              <Search className="pointer-events-none absolute left-3 top-3 size-4 text-[#6b6280]" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search a name, like velvettresses" className={`${input} h-11 pl-9`} autoComplete="off" spellCheck={false} />
            </label>
            <button type="submit" disabled={busy || q.trim().length < 2} className="flex h-11 items-center gap-2 rounded-xl bg-[#140f22] px-5 text-sm font-semibold text-white disabled:opacity-50">{busy ? <Loader2 className="size-4 animate-spin" /> : "Search"}</button>
          </form>
          {hits && (
            <ul className="mt-4 divide-y rounded-2xl border">
              {hits.length === 0 && <li className="p-4 text-sm text-[#6b6280]">No names found. Try another word.</li>}
              {hits.map((h) => (
                <li key={h.domain} className="flex items-center gap-3 px-4 py-3">
                  <span className="min-w-0 flex-1 truncate font-medium">{h.domain}{h.premium && <span className="ml-2 rounded-full bg-[#f1edff] px-2 py-0.5 text-[11px] text-[#4b32c8]">Premium</span>}</span>
                  {h.available ? (
                    <>
                      <span className="text-right text-sm"><b>{usd(h.price)}</b><span className="text-[#6b6280]"> first year</span>{h.renewal !== null && <span className="block text-xs text-[#6b6280]">then {usd(h.renewal)}/yr</span>}</span>
                      <button type="button" onClick={() => setBuy(h)} className="h-9 rounded-xl bg-[#4f46e5] px-4 text-sm font-semibold text-white">Buy</button>
                    </>
                  ) : <span className="text-xs text-[#6b6280]">Taken</span>}
                </li>
              ))}
            </ul>
          )}
          <p className="mt-3 text-xs text-[#6b6280]">Prices in USD, excluding taxes. Includes free WHOIS privacy where the extension allows, HTTPS and automatic connection to your store.</p>
        </div>
      )}
      {info && info.orders.length > 0 && (
        <div className={card}>
          <h2 className="mb-3 font-semibold">Domains bought through OrchidBird</h2>
          <ul className="divide-y">
            {info.orders.map((o) => (
              <li key={o.id} className="flex flex-wrap items-center gap-2 py-3 text-sm">
                {o.status === "registered" && <CheckCircle2 className="size-4 text-emerald-600" />}
                <span className="font-medium">{o.domain}</span>
                <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${STATUS[o.status]?.c ?? ""}`}>{STATUS[o.status]?.t ?? o.status}</span>
                {o.mode === "test" && <span className="text-[11px] text-amber-700">test</span>}
                <span className="flex-1" />
                <span className="text-xs text-[#6b6280]">{o.expires_at ? `Renews ${new Date(o.expires_at).toLocaleDateString()} · ${usd(o.renewal_usd)}` : `${usd(o.price_usd)} · ${o.years} yr`}</span>
                {o.status === "registered" && (
                  <button type="button" onClick={() => setDnsFor(dnsFor === o.domain ? null : o.domain)} className="min-h-8 rounded-lg border px-2.5 text-xs font-medium">
                    {dnsFor === o.domain ? "Close DNS" : "DNS records"}
                  </button>
                )}
                {o.error && <p className="w-full text-xs text-amber-800">{o.error}</p>}
                {dnsFor === o.domain && <DomainDns domain={o.domain} />}
              </li>
            ))}
          </ul>
        </div>
      )}
      {buy && info && <BuyDialog hit={buy} test={info.test} owner={!!info.owner} onClose={() => setBuy(null)} onDone={() => { setBuy(null); setHits(null); void load(); onBought?.(); }} />}
    </div>
  );
}
