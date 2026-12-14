"use client";

// Online store → Orders and Payments: website orders paid by PayPal, and
// the PayPal connection that turns checkout on.

import { useCallback, useEffect, useState } from "react";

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
  env: "live" | "sandbox";
  client_id_hint: string | null;
  has_secret: boolean;
  missing?: boolean;
}

export function StorePayments() {
  const [s, setS] = useState<PaySettings | null>(null);
  const [clientId, setClientId] = useState("");
  const [secret, setSecret] = useState("");
  const [env, setEnv] = useState<"live" | "sandbox">("live");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    const r = await fetch("/api/site/payments");
    const d = await r.json().catch(() => ({}));
    if (d.missing) setS({ enabled: false, env: "live", client_id_hint: null, has_secret: false, missing: true });
    else if (r.ok) {
      setS(d);
      setEnv(d.env);
    }
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load once
    void load();
  }, [load]);

  async function save(body: Record<string, unknown>, done: string) {
    setBusy(true);
    setMsg(null);
    const r = await fetch("/api/site/payments", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    setMsg(r.ok ? { ok: true, text: done } : { ok: false, text: d.error || "Could not save." });
    if (r.ok) {
      setClientId("");
      setSecret("");
      await load();
    }
  }
  async function disconnect() {
    if (!confirm("Disconnect PayPal? Checkout closes until you connect it again.")) return;
    await fetch("/api/site/payments", { method: "DELETE" });
    await load();
  }

  if (!s) return <p className="text-sm text-muted-foreground">Loading…</p>;
  if (s.missing) return <p className="text-sm text-muted-foreground">Checkout needs migration 105. Run it in Supabase, then come back.</p>;
  const connected = !!(s.client_id_hint && s.has_secret);
  return (
    <div className="flex w-full max-w-2xl flex-col gap-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Payments</h1>
        <p className="text-sm text-muted-foreground">Let buyers pay for their basket on your store with PayPal or a card. Money goes straight to your PayPal account.</p>
      </div>

      <section className="flex flex-col gap-3 rounded-xl border p-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <div className="font-medium">PayPal</div>
            <div className="text-sm text-muted-foreground">{connected ? `Connected · ${s.client_id_hint} · ${s.env === "sandbox" ? "test mode" : "live"}` : "Not connected"}</div>
          </div>
          {connected && <button type="button" onClick={disconnect} className="min-h-10 rounded-lg px-3 text-sm text-red-700 underline">Disconnect</button>}
        </div>
        <ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
          <li>Open developer.paypal.com, sign in with your business PayPal, and go to Apps &amp; Credentials.</li>
          <li>Pick Live (or Sandbox to test), create an app, and copy its Client ID and Secret.</li>
          <li>Paste them here. OrchidBird checks them with PayPal before saving and never shows the secret again.</li>
        </ol>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-xs font-medium">
            Client ID
            <input value={clientId} onChange={(e) => setClientId(e.target.value)} autoComplete="off" spellCheck={false} placeholder={s.client_id_hint ?? "Paste your Client ID"} className="min-h-10 rounded-lg border bg-background px-2 text-sm" />
          </label>
          <label className="flex flex-col gap-1 text-xs font-medium">
            Secret
            <input type="password" value={secret} onChange={(e) => setSecret(e.target.value)} autoComplete="new-password" placeholder={s.has_secret ? "Saved, paste to replace" : "Paste your Secret"} className="min-h-10 rounded-lg border bg-background px-2 text-sm" />
          </label>
          <label className="flex flex-col gap-1 text-xs font-medium">
            Mode
            <select value={env} onChange={(e) => setEnv(e.target.value as "live" | "sandbox")} className="min-h-10 rounded-lg border bg-background px-2 text-sm">
              <option value="live">Live: real payments</option>
              <option value="sandbox">Sandbox: test payments</option>
            </select>
          </label>
        </div>
        <button type="button" disabled={busy || !clientId.trim() || !secret.trim()} onClick={() => save({ client_id: clientId, secret, env, enabled: s.enabled }, "PayPal connected.")} className="min-h-10 self-start rounded-lg bg-foreground px-4 text-sm font-medium text-background disabled:opacity-50">
          {busy ? "Checking with PayPal…" : connected ? "Replace keys" : "Connect PayPal"}
        </button>
      </section>

      <section className="flex items-center justify-between gap-3 rounded-xl border p-4">
        <div>
          <div className="font-medium">Checkout on the store</div>
          <div className="text-sm text-muted-foreground">
            {s.enabled ? "On: the basket shows Checkout next to WhatsApp." : "Off: buyers send their basket on WhatsApp."} Prices, volume discount, shipping and the 7% payment fee are worked out the same way as the WhatsApp bot&apos;s invoices.
          </div>
        </div>
        <button type="button" role="switch" aria-checked={s.enabled} disabled={busy || !connected} onClick={() => save({ enabled: !s.enabled }, s.enabled ? "Checkout is off." : "Checkout is on.")} className={`min-h-10 min-w-20 rounded-full px-4 text-sm font-semibold disabled:opacity-50 ${s.enabled ? "bg-emerald-600 text-white" : "bg-muted"}`}>
          {s.enabled ? "On" : "Off"}
        </button>
      </section>
      {msg && <p role="status" className={`rounded-lg p-3 text-sm ${msg.ok ? "bg-emerald-50 text-emerald-900" : "bg-red-50 text-red-800"}`}>{msg.text}</p>}
    </div>
  );
}
