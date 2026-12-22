"use client";

// Checkout panel for the storefront basket: shipping, buyer details and
// the server's price breakdown, a choice of how to pay (PayPal, card,
// UPI, cash on delivery, transfer: whatever the store turned on), then off
// to the provider's page or straight to the order confirmation. The buyer's
// details are remembered on this device, so the next order is one tap.

import { useEffect, useMemo, useRef, useState } from "react";
import { COUNTRY_CODES } from "@/lib/store/checkout";
import { useStoreI18n } from "./i18n";

interface PayOption { id: string; label: string; note: string }

const APP_ORIGIN = (process.env.NEXT_PUBLIC_APP_URL || "https://orchidbird.com").replace(/\/+$/, "");
const CARDS = ["visa", "mastercard", "americanexpress"];
/** Brand marks shown beside each way to pay. */
const PAY_MARKS: Record<string, string[]> = {
  stripe: [...CARDS, "applepay", "googlepay"],
  razorpay: ["razorpay", "visa", "mastercard"],
  paypal: ["paypal", "visa", "mastercard"],
  cashfree: ["visa", "mastercard"],
  mollie: CARDS,
  flutterwave: ["visa", "mastercard"],
  paystack: ["visa", "mastercard"],
  airwallex: [...CARDS, "applepay", "googlepay"],
  checkoutcom: [...CARDS, "applepay", "googlepay"],
  adyen: [...CARDS, "applepay", "googlepay"],
  square: [...CARDS, "applepay", "googlepay"],
};
const PAY_ICON: Record<string, string> = { paypal: "🅿️", stripe: "💳", razorpay: "⚡", cod: "💵", manual: "🏦" };

interface Quote {
  lines: { description: string; qty: number; unitPrice: number; lineTotal: number }[];
  subtotal: number;
  discountPct: number;
  wholesale?: boolean;
  discount: number;
  shipping: number;
  weightKg: number;
  feePct: number;
  fee: number;
  total: number;
  code?: string;
  codeDiscount?: number;
  rates?: { id: string; name: string; price: number; days: string; pickup?: boolean }[];
  shippingRateId?: string | null;
  shippingName?: string;
  shipError?: string | null;
  tax?: number;
  taxIncluded?: boolean;
  taxName?: string;
  taxRate?: number;
  duties?: number;
  dutiesMode?: "ddu" | "ddp";
  dutiesNote?: string;
  processing?: string;
}
interface AccountInfo {
  mode: "optional" | "required";
  signedIn: boolean;
  welcome: string;
  customer: { email: string; name: string | null; phone: string | null; address: Record<string, string> } | null;
}
interface BuyerForm {
  name: string;
  email: string;
  phone: string;
  line1: string;
  line2: string;
  city: string;
  state: string;
  postcode: string;
  country: string;
}
const EMPTY: BuyerForm = { name: "", email: "", phone: "", line1: "", line2: "", city: "", state: "", postcode: "", country: "" };
const SAVE_KEY = "orchidra-buyer";

function loadSaved(): BuyerForm | null {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as Partial<BuyerForm>;
    return { ...EMPTY, ...Object.fromEntries(Object.entries(v).filter(([k, x]) => k in EMPTY && typeof x === "string")) };
  } catch {
    return null;
  }
}

export function CheckoutPanel({ token, lines, onClose }: { token: string; lines: { key: string; qty: number; label: string }[]; onClose: () => void }) {
  const { t, money, currency } = useStoreI18n();
  const shipping = "express";
  const [rate, setRate] = useState<string | null>(null);
  const [account, setAccount] = useState<AccountInfo | null>(null);
  const [buyer, setBuyer] = useState<BuyerForm>(EMPTY);
  const [saved, setSaved] = useState(false);
  const [editing, setEditing] = useState(true);
  const [remember, setRemember] = useState(true);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [codeInput, setCodeInput] = useState("");
  const [code, setCode] = useState("");
  const [codeError, setCodeError] = useState<string | null>(null);
  const [methods, setMethods] = useState<PayOption[]>([]);
  const [method, setMethod] = useState<string>("");
  const dialog = useRef<HTMLDivElement>(null);
  const body = useMemo(() => lines.map(({ key, qty }) => ({ key, qty })), [lines]);
  const api = `/api/public/store/${token}/checkout`;

  useEffect(() => {
    const s = loadSaved();
    if (s?.name && s.email && s.line1 && s.country) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- read saved details once, after hydration
      setBuyer(s);
      setSaved(true);
      setEditing(false);
    }
    dialog.current?.focus();
  }, []);

  useEffect(() => {
    let live = true;
    // A short pause so typing the state or region does not ask for a price on every key.
    const timer = setTimeout(() => {
    fetch(api, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "quote", lines: body, shipping, code, rate, country: buyer.country, state: buyer.state }) })
      .then(async (r) => {
        const d = await r.json().catch(() => ({}));
        if (!live) return;
        if (!r.ok) {
          setQuote(null);
          setError(d.error || t("This basket could not be priced."));
        } else {
          setQuote(d.quote);
          setCodeError(d.codeError ?? null);
          if (Array.isArray(d.methods)) {
            setMethods(d.methods);
            setMethod((m) => (d.methods.some((x: PayOption) => x.id === m) ? m : d.methods[0]?.id ?? ""));
          }
          setAccount(d.account ?? null);
          setError(null);
        }
      })
      .catch(() => live && setError(t("No connection. Please try again.")));
    }, 350);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [api, body, shipping, code, t, rate, buyer.country, buyer.state]);

  // Signed-in buyers: fill the form from their account once.
  const filled = useRef(false);
  useEffect(() => {
    const c = account?.customer;
    if (!c || filled.current) return;
    filled.current = true;
    const a = c.address ?? {};
    // eslint-disable-next-line react-hooks/set-state-in-effect -- prefill once from the account
    setBuyer((b) => ({
      ...b,
      name: b.name || c.name || a.name || "",
      email: c.email,
      phone: b.phone || c.phone || "",
      line1: b.line1 || a.line1 || "",
      line2: b.line2 || a.line2 || "",
      city: b.city || a.city || "",
      state: b.state || a.state || "",
      postcode: b.postcode || a.postcode || "",
      country: b.country || a.country || "",
    }));
  }, [account]);
  const accountHref = typeof window !== "undefined" && window.location.pathname.startsWith(`/c/${token}`) ? `/c/${token}/account` : "/account";

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const countries = useMemo(() => {
    let names: Intl.DisplayNames | null = null;
    try {
      names = new Intl.DisplayNames([typeof navigator !== "undefined" ? navigator.language : "en"], { type: "region" });
    } catch {
      names = null;
    }
    return COUNTRY_CODES.map((c) => ({ code: c, name: names?.of(c) ?? c })).sort((a, b) => a.name.localeCompare(b.name));
  }, []);

  async function pay() {
    setBusy(true);
    setError(null);
    try {
      const r = await fetch(api, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "pay", lines: body, shipping, rate: quote?.shippingRateId ?? rate, buyer, code: codeError ? "" : code, method, currency }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.url) {
        setError(d.error || t("Something went wrong. Please try again."));
        if (d.signIn) window.location.href = `${accountHref}?next=checkout`;
        setEditing(true);
        return;
      }
      try {
        if (remember) localStorage.setItem(SAVE_KEY, JSON.stringify(buyer));
        else localStorage.removeItem(SAVE_KEY);
      } catch {
        /* storage blocked */
      }
      window.location.href = d.url;
    } catch {
      setError(t("No connection. Please try again."));
    } finally {
      setBusy(false);
    }
  }

  const field = (k: keyof BuyerForm, label: string, opts: { type?: string; auto?: string; required?: boolean; wide?: boolean } = {}) => (
    <label className={`flex flex-col gap-1 text-xs font-medium text-[#4a4452] ${opts.wide ? "col-span-2" : ""}`}>
      {t(label)}
      {opts.required ? "" : ` (${t("optional")})`}
      <input
        type={opts.type ?? "text"}
        autoComplete={opts.auto}
        required={opts.required}
        value={buyer[k]}
        onChange={(e) => setBuyer({ ...buyer, [k]: e.target.value })}
        className="min-h-[44px] rounded-xl border border-[#ddd5c8] bg-white px-3 text-sm font-normal text-[#1b1722]"
      />
    </label>
  );
  const ready = buyer.name.trim() && buyer.email.trim() && buyer.line1.trim() && buyer.city.trim() && buyer.country && quote && !quote.shipError && quote.shippingRateId;
  const mustSignIn = account?.mode === "required" && !account.signedIn;

  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4" onClick={onClose}>
      <div
        ref={dialog}
        role="dialog"
        aria-modal="true"
        aria-label={t("Checkout")}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92vh] w-full max-w-lg flex-col gap-4 overflow-y-auto rounded-t-3xl bg-[#fbf8f3] p-5 text-[#1b1722] shadow-2xl outline-none sm:rounded-3xl"
      >
        <div className="flex items-center justify-between">
          <h2 className="m-0 text-xl font-semibold">{t("Checkout")}</h2>
          <button type="button" onClick={onClose} aria-label={t("Close")} className="inline-flex size-11 items-center justify-center rounded-full bg-[#f0ebe3] text-lg">
            ×
          </button>
        </div>

        <ul className="m-0 flex list-none flex-col gap-1 p-0 text-sm">
          {lines.map((l) => (
            <li key={l.key} className="flex justify-between gap-3">
              <span>{l.qty} × {t(l.label)}</span>
            </li>
          ))}
        </ul>

        {account && (
          <div className="flex items-center justify-between gap-3 rounded-xl bg-[#f0ebe3] px-3 py-2.5 text-sm">
            {account.signedIn && account.customer ? (
              <span>{t("Signed in as")} <b>{account.customer.email}</b></span>
            ) : (
              <span>{t(account.welcome)}</span>
            )}
            <a href={`${accountHref}${account.signedIn ? "" : "?next=checkout"}`} className="shrink-0 font-semibold underline">
              {account.signedIn ? t("My account") : t("Sign in")}
            </a>
          </div>
        )}

        <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
          <legend className="mb-2 text-sm font-semibold">{t("Delivery")}</legend>
          {quote?.rates?.length ? (
            quote.rates.map((r) => {
              const on = (quote.shippingRateId ?? rate) === r.id;
              return (
                <label key={r.id} className={`flex min-h-[52px] cursor-pointer items-center gap-3 rounded-xl border px-3 text-sm ${on ? "border-[#1b1722] bg-white" : "border-[#ddd5c8]"}`}>
                  <input type="radio" name="ship" checked={on} onChange={() => setRate(r.id)} />
                  <span className="flex-1">
                    <span className="block font-medium">{t(r.name)}</span>
                    {r.days && <span className="block text-xs text-[#5a5270]">{r.pickup ? r.days : `${t(r.days)}`}</span>}
                  </span>
                  <span className="tabular-nums font-semibold">{r.price > 0 ? money(r.price) : t("Free")}</span>
                </label>
              );
            })
          ) : quote?.shipError ? (
            <p role="alert" className="m-0 rounded-xl bg-[#fde8e8] p-3 text-sm text-[#8a1c1c]">{t(quote.shipError)}</p>
          ) : (
            <p className="m-0 text-xs text-[#5a5270]">{t("Enter your country to see delivery options.")}</p>
          )}
          <p className="m-0 text-xs text-[#5a5270]">
            {quote?.processing ? `${t("Ready to ship in")} ${t(quote.processing)}. ` : ""}
            {t("Transit times don't include customs clearance.")}
          </p>
        </fieldset>

        {saved && !editing ? (
          <div className="flex items-start justify-between gap-3 rounded-xl border border-[#ddd5c8] bg-white p-3 text-sm">
            <div>
              <div className="font-semibold">{buyer.name}</div>
              <div className="text-[#4a4452]">{buyer.email}</div>
              <div className="text-[#4a4452]">
                {[buyer.line1, buyer.city, buyer.postcode, buyer.country].filter(Boolean).join(", ")}
              </div>
            </div>
            <button type="button" onClick={() => setEditing(true)} className="min-h-[36px] rounded-lg px-2 text-xs underline">
              {t("Change")}
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            {field("name", "Full name", { auto: "name", required: true, wide: true })}
            {field("email", "Email", { type: "email", auto: "email", required: true })}
            {field("phone", "WhatsApp or phone", { type: "tel", auto: "tel" })}
            {field("line1", "Street address", { auto: "address-line1", required: true, wide: true })}
            {field("line2", "Apartment, suite", { auto: "address-line2", wide: true })}
            {field("city", "City", { auto: "address-level2", required: true })}
            {field("state", "State or region", { auto: "address-level1" })}
            {field("postcode", "Postcode", { auto: "postal-code" })}
            <label className="flex flex-col gap-1 text-xs font-medium text-[#4a4452]">
              {t("Country")}
              <select required autoComplete="country" value={buyer.country} onChange={(e) => setBuyer({ ...buyer, country: e.target.value })} className="min-h-[44px] rounded-xl border border-[#ddd5c8] bg-white px-2 text-sm font-normal text-[#1b1722]">
                <option value="">{t("Choose")}</option>
                {countries.map((c) => (
                  <option key={c.code} value={c.code}>{c.name}</option>
                ))}
              </select>
            </label>
            <label className="col-span-2 flex items-center gap-2 text-xs text-[#4a4452]">
              <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
              {t("Remember my details on this device for one-tap checkout")}
            </label>
          </div>
        )}

        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            setCode(codeInput.trim().toUpperCase());
          }}
        >
          <label className="sr-only" htmlFor="discount-code">{t("Discount code")}</label>
          <input id="discount-code" value={codeInput} onChange={(e) => setCodeInput(e.target.value)} placeholder={t("Discount code")} autoComplete="off" className="min-h-[44px] flex-1 rounded-xl border border-[#ddd5c8] bg-white px-3 text-sm uppercase" />
          <button type="submit" disabled={!codeInput.trim()} className="min-h-[44px] rounded-xl border border-[#1b1722] px-4 text-sm font-semibold disabled:opacity-50">{t("Apply")}</button>
        </form>
        {code && codeError && <p role="alert" className="m-0 text-sm text-[#8a1c1c]">{codeError}</p>}
        {quote && (
          <dl className="m-0 grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 text-sm">
            <dt>{t("Subtotal")}</dt>
            <dd className="m-0 text-right tabular-nums">{money(quote.subtotal)}</dd>
            {quote.discount - (quote.codeDiscount ?? 0) > 0.001 && (
              <>
                <dt>{quote.wholesale ? t("Wholesale price") : t("Volume discount")} {quote.discountPct}%</dt>
                <dd className="m-0 text-right tabular-nums">−{money(quote.discount - (quote.codeDiscount ?? 0))}</dd>
              </>
            )}
            {quote.code && quote.codeDiscount ? (
              <>
                <dt>{t("Discount code")} {quote.code}</dt>
                <dd className="m-0 text-right tabular-nums">−{money(quote.codeDiscount)}</dd>
              </>
            ) : null}
            <dt>{t("Shipping")}{quote.shippingName ? ` · ${t(quote.shippingName)}` : ""}</dt>
            <dd className="m-0 text-right tabular-nums">{quote.shipping > 0 ? money(quote.shipping) : t("Free")}</dd>
            {quote.tax && !quote.taxIncluded ? (
              <>
                <dt>{quote.taxName || t("Tax")} {quote.taxRate}%</dt>
                <dd className="m-0 text-right tabular-nums">{money(quote.tax)}</dd>
              </>
            ) : null}
            {quote.duties ? (
              <>
                <dt>{t("Import duties (paid now)")}</dt>
                <dd className="m-0 text-right tabular-nums">{money(quote.duties)}</dd>
              </>
            ) : null}
            {quote.fee > 0 && (
              <>
                <dt>{t("Payment fee")} {quote.feePct}%</dt>
                <dd className="m-0 text-right tabular-nums">{money(quote.fee)}</dd>
              </>
            )}
            <dt className="text-base font-semibold">{t("Total")}</dt>
            <dd className="m-0 text-right text-base font-semibold tabular-nums">{money(quote.total)}</dd>
          </dl>
        )}
        {quote && <p className="m-0 text-xs text-[#5a5270]">{t("You pay in US dollars")}: ${quote.total.toFixed(2)}</p>}
        {quote?.tax && quote.taxIncluded ? <p className="m-0 text-xs text-[#5a5270]">{t("Includes")} {quote.taxName || t("tax")} {quote.taxRate}%: {money(quote.tax)}</p> : null}
        {quote?.dutiesNote ? <p className="m-0 text-xs text-[#5a5270]">{t(quote.dutiesNote)}</p> : null}
        {methods.length > 0 && !mustSignIn && (
          <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
            <legend className="mb-1 text-sm font-semibold">{t("Payment")}</legend>
            {methods.map((m) => (
              <label key={m.id} className={`flex min-h-[52px] cursor-pointer items-center gap-3 rounded-2xl border px-4 py-2 text-sm transition ${method === m.id ? "border-[#1b1722] bg-[#f7f5fb] ring-1 ring-[#1b1722]" : "border-[#e5e0ee] hover:border-[#c9c0dc]"}`}>
                <input type="radio" name="pay-method" value={m.id} checked={method === m.id} onChange={() => setMethod(m.id)} className="size-4 accent-[#1b1722]" />
                <span aria-hidden className="text-lg">{PAY_ICON[m.id] ?? "💳"}</span>
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{t(m.label)}</span>
                  {m.note && <span className="block text-xs text-[#5a5270]">{t(m.note)}</span>}
                </span>
                {PAY_MARKS[m.id] && (
                  <span aria-hidden className="hidden flex-none items-center gap-1 sm:flex">
                    {PAY_MARKS[m.id].map((f) => (
                      // eslint-disable-next-line @next/next/no-img-element -- small static brand mark
                      <img key={f} src={`${APP_ORIGIN}/pay/${f}.svg`} alt="" className="h-5 w-8 rounded border border-[#e5e0ee] bg-white object-contain p-0.5" />
                    ))}
                  </span>
                )}
              </label>
            ))}
            <p className="m-0 flex items-center gap-1.5 text-xs text-[#5a5270]">🔒 {t("Payments are processed securely. We never see your card details.")}</p>
          </fieldset>
        )}
        {error && <p role="alert" className="m-0 rounded-xl bg-[#fde8e8] p-3 text-sm text-[#8a1c1c]">{error}</p>}

        {mustSignIn ? (
          <a href={`${accountHref}?next=checkout`} className="flex min-h-[52px] items-center justify-center rounded-2xl bg-[#1b1722] text-base font-bold text-white">
            {t("Sign in to check out")}
          </a>
        ) : (
        <button
          type="button"
          disabled={!ready || busy}
          onClick={pay}
          className={`min-h-[52px] rounded-2xl text-base font-bold disabled:opacity-50 ${method === "paypal" ? "bg-[#ffc439] text-[#111]" : "bg-[#1b1722] text-white"}`}
        >
          {busy
            ? t("Please wait…")
            : method === "cod" || method === "manual"
              ? t("Place order")
              : method === "stripe"
                ? t("Pay by card")
                : method === "razorpay" || method === "cashfree"
                  ? t("Pay with UPI or card")
                  : method === "mollie" || method === "flutterwave" || method === "paystack" || method === "airwallex" || method === "checkoutcom" || method === "adyen" || method === "square"
                    ? t("Continue to payment")
                    : method !== "paypal"
                      ? t("Continue to payment")
                      : saved && !editing ? t("Pay in one tap with PayPal") : t("Pay with PayPal or card")}
        </button>
        )}
      </div>
    </div>
  );
}
