"use client";

// Settings → Plan & billing: the trial, the plans, PayPal subscription,
// and (for OrchidBird admins) the plan prices.

import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";

interface PlanView {
  key: string;
  name: string;
  blurb: string | null;
  features: string[];
  price_usd: number | null;
  active: boolean;
}
interface BillingView {
  plan: string | null;
  status: "trialing" | "active" | "past_due" | "cancelled" | "comped";
  trial_ends_at: string | null;
  paypal_subscription_id: string | null;
  pending_plan: string | null;
  current_period_end: string | null;
}
interface Data {
  missing?: boolean;
  plans: PlanView[];
  billing: BillingView | null;
  access: boolean;
  canPay: boolean;
  platformAdmin: boolean;
  role: string;
}

const day = (s: string | null) => (s ? new Date(s).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" }) : "");

export function BillingPanel() {
  const sp = useSearchParams();
  const [d, setD] = useState<Data | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [prices, setPrices] = useState<Record<string, string>>({});

  const load = useCallback(async (sync = false) => {
    const r = await fetch(`/api/billing${sync ? "?sync=1" : ""}`);
    const j = (await r.json().catch(() => null)) as Data | null;
    if (j) {
      setD(j);
      setPrices(Object.fromEntries((j.plans ?? []).map((p) => [p.key, p.price_usd ? String(p.price_usd) : ""])));
    }
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load once; after PayPal, sync the subscription
    void load(sp.get("sub") === "ok");
  }, [load, sp]);

  async function post(body: Record<string, unknown>, key: string) {
    setBusy(key);
    setMsg(null);
    const r = await fetch("/api/billing", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    setBusy(null);
    if (!r.ok) return setMsg({ ok: false, text: j.error || "Something went wrong." });
    if (j.url) {
      window.location.href = j.url;
      return;
    }
    setMsg({ ok: true, text: body.action === "cancel" ? "Your plan will not renew." : "Saved." });
    await load();
  }

  if (!d) return <p className="text-sm text-muted-foreground">Loading…</p>;
  if (d.missing) return <p className="text-sm text-muted-foreground">Plans need migration 107. Run it in Supabase, then come back.</p>;
  const b = d.billing;
  const current = d.plans.find((p) => p.key === b?.plan);
  const canManage = d.role === "owner" || d.role === "admin";

  const status = !b
    ? null
    : b.status === "comped"
      ? "Your account is free. Nothing to pay."
      : b.status === "trialing"
        ? d.access
          ? `Free trial until ${day(b.trial_ends_at)}.`
          : `Your free trial ended on ${day(b.trial_ends_at)}. Choose a plan to keep using OrchidBird.`
        : b.status === "active"
          ? `${current?.name ?? "Paid"} plan. Renews on ${day(b.current_period_end)}.`
          : b.status === "past_due"
            ? "PayPal could not take the last payment. Update your payment method in PayPal."
            : d.access
              ? `Cancelled. You keep access until ${day(b.current_period_end)}.`
              : "Your plan has ended. Choose a plan to keep using OrchidBird.";

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h2 className="text-lg font-semibold">Plan &amp; billing</h2>
        {status && <p className={`mt-1 text-sm ${d.access ? "text-muted-foreground" : "font-medium text-red-700"}`}>{status}</p>}
        {b?.pending_plan && b.status !== "comped" && <p className="mt-1 text-sm text-muted-foreground">Waiting for PayPal to confirm the {d.plans.find((p) => p.key === b.pending_plan)?.name} plan. <button type="button" className="underline" onClick={() => load(true)}>Check now</button></p>}
      </div>
      {msg && <p role="status" className={`rounded-lg p-3 text-sm ${msg.ok ? "bg-emerald-50 text-emerald-900" : "bg-red-50 text-red-800"}`}>{msg.text}</p>}

      {b?.status !== "comped" && (
        <div className="grid gap-4 md:grid-cols-3">
          {d.plans.filter((p) => p.active).map((p) => {
            const isCurrent = b?.status === "active" && b.plan === p.key;
            return (
              <section key={p.key} className={`flex flex-col gap-3 rounded-2xl border p-5 ${isCurrent ? "border-foreground" : ""}`}>
                <div>
                  <h3 className="text-base font-semibold">{p.name}</h3>
                  {p.blurb && <p className="text-sm text-muted-foreground">{p.blurb}</p>}
                </div>
                <div className="text-2xl font-bold">{p.price_usd ? <>${Number(p.price_usd).toFixed(0)}<span className="text-sm font-normal text-muted-foreground"> / month</span></> : <span className="text-base font-medium text-muted-foreground">Price coming soon</span>}</div>
                <ul className="flex flex-1 flex-col gap-1 text-sm">
                  {p.features.map((f) => (
                    <li key={f} className="flex gap-2"><span aria-hidden="true">✓</span>{f}</li>
                  ))}
                </ul>
                {isCurrent ? (
                  <span className="min-h-10 rounded-lg bg-muted px-3 text-center text-sm font-medium leading-10">Your plan</span>
                ) : (
                  <button type="button" disabled={!canManage || !d.canPay || !p.price_usd || busy === p.key} onClick={() => post({ action: "subscribe", plan: p.key }, p.key)} className="min-h-10 rounded-lg bg-foreground px-3 text-sm font-medium text-background disabled:opacity-50">
                    {busy === p.key ? "Opening PayPal…" : b?.status === "active" ? "Switch to this plan" : "Choose with PayPal"}
                  </button>
                )}
              </section>
            );
          })}
        </div>
      )}
      {!canManage && b?.status !== "comped" && <p className="text-sm text-muted-foreground">Ask an owner or admin of this workspace to change the plan.</p>}
      {canManage && b?.status === "active" && b.paypal_subscription_id && (
        <button type="button" disabled={busy === "cancel"} onClick={() => confirm("Stop renewing your plan? You keep access until the end of the paid month.") && post({ action: "cancel" }, "cancel")} className="min-h-10 self-start rounded-lg border px-3 text-sm text-red-700">
          Cancel plan
        </button>
      )}

      {d.platformAdmin && (
        <section className="flex flex-col gap-3 rounded-2xl border border-dashed p-5">
          <div>
            <h3 className="text-base font-semibold">OrchidBird plan prices</h3>
            <p className="text-sm text-muted-foreground">Only OrchidBird admins see this. Monthly price in US dollars; a new price applies to new subscriptions.</p>
          </div>
          {d.plans.map((p) => (
            <div key={p.key} className="flex flex-wrap items-end gap-2">
              <span className="min-w-24 text-sm font-medium">{p.name}</span>
              <label className="flex flex-col gap-1 text-xs">
                USD / month
                <input inputMode="decimal" value={prices[p.key] ?? ""} onChange={(e) => setPrices({ ...prices, [p.key]: e.target.value })} className="min-h-10 w-28 rounded-lg border bg-background px-2 text-sm" />
              </label>
              <button type="button" disabled={busy === `price-${p.key}`} onClick={() => post({ action: "set_plan", key: p.key, price_usd: prices[p.key] || null }, `price-${p.key}`)} className="min-h-10 rounded-lg border px-3 text-sm">Save</button>
              <button type="button" onClick={() => post({ action: "set_plan", key: p.key, price_usd: p.price_usd, active: !p.active }, `active-${p.key}`)} className="min-h-10 rounded-lg px-3 text-sm underline">{p.active ? "Hide plan" : "Show plan"}</button>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
