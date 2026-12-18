"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, Copy, CreditCard, ExternalLink, Gift, Loader2, Mail, MessageCircle, Plus, Trash2, UserRound } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { isSelloraApp, whatsappHref } from "@/lib/wa-link";
import { mailtoHref } from "@/lib/leads/workflow";

interface Line { name: string; qty: string; price: string }
interface Offer {
  id: string;
  items: { name: string; qty: number; price: number }[];
  total: number;
  currency: string;
  status: string;
  payment_url: string | null;
  paid_at: string | null;
  created_at: string;
}
export interface LeadRequest {
  lines?: { label: string; qty: number; unit: number | null }[];
  currency?: string | null;
}

const card = "flex flex-col gap-3 rounded-2xl border bg-card p-4";
const input = "h-9 min-w-0 rounded-lg border bg-background px-2 text-sm";
const money = (n: number, c: string) => {
  try {
    return new Intl.NumberFormat("en", { style: "currency", currency: c }).format(n);
  } catch {
    return `${c} ${n.toFixed(2)}`;
  }
};

/** Quote with a payment link, and the buyer's own page, from a lead. */
export function LeadQuoteCard({
  leadId,
  name,
  phone,
  email,
  contactId,
  defaultCurrency,
  request,
  onChange,
}: {
  leadId: string;
  name: string;
  phone: string | null;
  email: string | null;
  contactId: string | null;
  defaultCurrency: string;
  request: LeadRequest | null;
  onChange: () => void;
}) {
  const [offers, setOffers] = useState<Offer[] | null>(null);
  const [open, setOpen] = useState(false);
  const [lines, setLines] = useState<Line[]>([{ name: "", qty: "1", price: "" }]);
  const [currency, setCurrency] = useState(request?.currency || defaultCurrency || "USD");
  const [shipping, setShipping] = useState("");
  const [discount, setDiscount] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [portal, setPortal] = useState<string | null>(null);
  const [referral, setReferral] = useState<{ url: string; reward: string | null } | null>(null);
  const makeReferral = async () => {
    setBusy(true);
    try {
      const res = await fetch(`/api/leads/${leadId}/referral`, { method: "POST" });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error ?? "Could not make the link");
      setReferral(j);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const inApp = isSelloraApp();

  const load = useCallback(async () => {
    const res = await fetch(`/api/leads/${leadId}/offers`);
    const j = await res.json().catch(() => ({}));
    setOffers(res.ok ? j.offers : []);
  }, [leadId]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const fillFromRequest = () => {
    if (!request?.lines?.length) return;
    setLines(request.lines.map((l) => ({ name: l.label, qty: String(l.qty), price: l.unit != null ? String(l.unit) : "" })));
    if (request.currency) setCurrency(request.currency);
    setOpen(true);
  };

  const n = (s: string) => (Number.isFinite(Number(s)) ? Number(s) : 0);
  const goods = lines.reduce((a, l) => a + n(l.qty) * n(l.price), 0);
  const total = Math.max(0, goods - n(discount) + n(shipping));

  const create = async () => {
    setBusy(true);
    try {
      const res = await fetch(`/api/leads/${leadId}/offers`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lines: lines.map((l) => ({ name: l.name, qty: n(l.qty), price: n(l.price) })), shipping: n(shipping), discount: n(discount), currency, note }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error ?? "Could not make the quote");
      if (j.linkError) toast.warning(`Quote saved without a payment link: ${j.linkError}`);
      else toast.success("Quote and payment link ready");
      setOpen(false);
      await load();
      onChange();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const message = (o: Offer) =>
    [
      `Hi ${name.split(" ")[0] || ""}, here is your quote:`,
      ...o.items.map((i) => `• ${i.qty} × ${i.name} — ${money(i.price * i.qty, o.currency)}`),
      `Total: ${money(o.total, o.currency)}`,
      o.payment_url ? `Pay securely here: ${o.payment_url}` : null,
    ]
      .filter(Boolean)
      .join("\n");

  const makePortal = async () => {
    if (!contactId) return;
    setBusy(true);
    try {
      let res = await fetch(`/api/buyers/${contactId}/portal`);
      let j = await res.json();
      if (!j.link?.token || !j.link.enabled) {
        await fetch(`/api/buyers/${contactId}/portal`, { method: "POST" });
        res = await fetch(`/api/buyers/${contactId}/portal`);
        j = await res.json();
      }
      if (!j.link?.token) throw new Error(j.error ?? "Could not make the page");
      const o = await fetch("/api/site/buyer-origin").then((r) => r.json()).catch(() => null);
      setPortal(`${o?.origin ?? window.location.origin}/p/${j.link.token}`);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={card}>
      <div className="flex items-center gap-2">
        <CreditCard className="size-4 text-primary" aria-hidden="true" />
        <span className="font-semibold">Quote and payment</span>
        {!open && (
          <button onClick={() => setOpen(true)} className="ml-auto flex h-8 items-center gap-1 rounded-lg border px-2.5 text-xs font-semibold">
            <Plus className="size-3.5" /> New quote
          </button>
        )}
      </div>

      {request?.lines?.length ? (
        <div className="rounded-xl bg-muted/50 p-3 text-sm">
          <div className="mb-1 text-xs font-semibold text-muted-foreground">They asked for</div>
          {request.lines.map((l, i) => (
            <div key={i}>
              {l.qty} × {l.label}
              {l.unit != null && <span className="text-muted-foreground"> · {money(l.unit * l.qty, request.currency || currency)}</span>}
            </div>
          ))}
          {!open && (
            <button onClick={fillFromRequest} className="mt-2 text-xs font-semibold text-primary">
              Make a quote from this →
            </button>
          )}
        </div>
      ) : null}

      {open && (
        <div className="flex flex-col gap-2">
          {lines.map((l, i) => (
            <div key={i} className="grid grid-cols-[minmax(0,1fr)_3.5rem_5.5rem_auto] gap-1.5">
              <input aria-label="Item" placeholder="Item" value={l.name} onChange={(e) => setLines((ls) => ls.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} className={input} />
              <input aria-label="Quantity" inputMode="numeric" value={l.qty} onChange={(e) => setLines((ls) => ls.map((x, j) => (j === i ? { ...x, qty: e.target.value.replace(/[^\d]/g, "") } : x)))} className={cn(input, "text-center")} />
              <input aria-label="Unit price" inputMode="decimal" placeholder="Price" value={l.price} onChange={(e) => setLines((ls) => ls.map((x, j) => (j === i ? { ...x, price: e.target.value.replace(/[^\d.]/g, "") } : x)))} className={cn(input, "text-right")} />
              <button aria-label="Remove item" onClick={() => setLines((ls) => (ls.length > 1 ? ls.filter((_, j) => j !== i) : ls))} className="flex size-9 items-center justify-center text-muted-foreground">
                <Trash2 className="size-4" />
              </button>
            </div>
          ))}
          <button onClick={() => setLines((ls) => [...ls, { name: "", qty: "1", price: "" }])} className="self-start text-xs font-semibold text-primary">
            + Add item
          </button>
          <div className="grid grid-cols-3 gap-1.5 text-xs">
            <label className="flex flex-col gap-1">
              Currency
              <select value={currency} onChange={(e) => setCurrency(e.target.value)} className={input}>
                {["USD", "EUR", "GBP", "INR", "AED", "AUD", "CAD"].map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1">
              Shipping
              <input inputMode="decimal" value={shipping} onChange={(e) => setShipping(e.target.value.replace(/[^\d.]/g, ""))} className={input} />
            </label>
            <label className="flex flex-col gap-1">
              Discount
              <input inputMode="decimal" value={discount} onChange={(e) => setDiscount(e.target.value.replace(/[^\d.]/g, ""))} className={input} />
            </label>
          </div>
          <input placeholder="Note for the buyer (optional)" value={note} onChange={(e) => setNote(e.target.value)} className={cn(input, "w-full")} />
          <div className="flex items-center gap-2">
            <span className="text-sm text-muted-foreground">Total</span>
            <span className="text-lg font-bold">{money(total, currency)}</span>
            <button onClick={() => setOpen(false)} className="ml-auto h-9 rounded-lg px-3 text-sm text-muted-foreground">
              Cancel
            </button>
            <button disabled={busy || !(total > 0)} onClick={() => void create()} className="flex h-9 items-center gap-1.5 rounded-lg bg-primary px-3 text-sm font-semibold text-primary-foreground disabled:opacity-50">
              {busy && <Loader2 className="size-3.5 animate-spin" />} Make quote and pay link
            </button>
          </div>
        </div>
      )}

      {offers?.map((o) => (
        <div key={o.id} className="flex flex-col gap-2 rounded-xl border p-3">
          <div className="flex items-center gap-2">
            <span className="font-semibold">{money(o.total, o.currency)}</span>
            <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-bold uppercase", o.status === "paid" ? "bg-emerald-500/15 text-emerald-600" : "bg-amber-500/15 text-amber-600")}>
              {o.status === "paid" ? "Paid" : "Waiting for payment"}
            </span>
            <span className="ml-auto text-xs text-muted-foreground">{new Date(o.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</span>
          </div>
          <div className="text-xs text-muted-foreground">{o.items.map((i) => `${i.qty} × ${i.name}`).join(", ")}</div>
          {o.status !== "paid" && (
            <div className="flex flex-wrap gap-1.5">
              {phone && (
                <a href={whatsappHref(phone, message(o))} target={inApp ? undefined : "_blank"} rel="noreferrer" className="flex h-8 items-center gap-1 rounded-lg bg-primary px-2.5 text-xs font-semibold text-primary-foreground">
                  <MessageCircle className="size-3.5" /> Send on WhatsApp
                </a>
              )}
              {email && (
                <a href={mailtoHref(email, "Your quote", message(o))} className="flex h-8 items-center gap-1 rounded-lg border px-2.5 text-xs font-semibold">
                  <Mail className="size-3.5" /> Email
                </a>
              )}
              {o.payment_url && <CopyBtn text={o.payment_url} label="Copy pay link" />}
              {o.payment_url && (
                <a href={o.payment_url} target="_blank" rel="noreferrer" className="flex h-8 items-center gap-1 rounded-lg border px-2.5 text-xs font-semibold">
                  <ExternalLink className="size-3.5" /> Open
                </a>
              )}
            </div>
          )}
        </div>
      ))}
      {offers?.length ? <p className="text-[11px] text-muted-foreground">OrchidBird checks PayPal every 30 minutes. When it&apos;s paid, the lead is marked won and you get an alert.</p> : null}

      <div className="flex flex-col gap-2 border-t pt-3">
        {!referral ? (
          <button disabled={busy} onClick={() => void makeReferral()} className="flex h-9 items-center justify-center gap-1.5 rounded-lg border text-sm font-semibold">
            <Gift className="size-4" /> Referral link for this buyer
          </button>
        ) : (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="w-full text-xs text-muted-foreground">
              Friends who use this link are marked as referred by {name}.{referral.reward ? ` Reward: ${referral.reward}.` : " Set the reward in Leads → Get leads."}
            </span>
            {phone && (
              <a
                href={whatsappHref(
                  phone,
                  `Thank you for your order! Share this link with friends who may need us${referral.reward ? `. When they buy, you get ${referral.reward}` : ""}: ${referral.url}`,
                )}
                target={inApp ? undefined : "_blank"}
                rel="noreferrer"
                className="flex h-8 items-center gap-1 rounded-lg bg-primary px-2.5 text-xs font-semibold text-primary-foreground"
              >
                <MessageCircle className="size-3.5" /> Send on WhatsApp
              </a>
            )}
            <CopyBtn text={referral.url} label="Copy link" />
          </div>
        )}
      </div>

      {contactId && (
        <div className="flex flex-col gap-2 border-t pt-3">
          {!portal ? (
            <button disabled={busy} onClick={() => void makePortal()} className="flex h-9 items-center justify-center gap-1.5 rounded-lg border text-sm font-semibold">
              <UserRound className="size-4" /> Customer page (quotes, payment, tracking)
            </button>
          ) : (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="w-full text-xs text-muted-foreground">Their own page: quotes, pay links, tracking and invoices.</span>
              {phone && (
                <a
                  href={whatsappHref(phone, `Here is your page with your orders, payment and tracking: ${portal}`)}
                  target={inApp ? undefined : "_blank"}
                  rel="noreferrer"
                  className="flex h-8 items-center gap-1 rounded-lg bg-primary px-2.5 text-xs font-semibold text-primary-foreground"
                >
                  <MessageCircle className="size-3.5" /> Send on WhatsApp
                </a>
              )}
              <CopyBtn text={portal} label="Copy link" />
              <a href={portal} target="_blank" rel="noreferrer" className="flex h-8 items-center gap-1 rounded-lg border px-2.5 text-xs font-semibold">
                <ExternalLink className="size-3.5" /> Open
              </a>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function CopyBtn({ text, label }: { text: string; label: string }) {
  const [ok, setOk] = useState(false);
  return (
    <button
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setOk(true);
        setTimeout(() => setOk(false), 1500);
      }}
      className="flex h-8 items-center gap-1 rounded-lg border px-2.5 text-xs font-semibold"
    >
      {ok ? <Check className="size-3.5" /> : <Copy className="size-3.5" />} {ok ? "Copied" : label}
    </button>
  );
}
