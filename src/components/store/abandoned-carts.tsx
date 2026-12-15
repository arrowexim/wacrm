"use client";

// Stores → Abandoned carts: every cart left on the website or a connected
// store, the value at risk, what the recovery flow has sent, and the flow
// itself (up to 4 timed WhatsApp / email steps with optional codes).

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, Check, ChevronDown, Clock, Copy, Mail, MessageCircle, Pause, Play, Plus, RefreshCw, Settings2, ShoppingCart, Trash2, TrendingUp, Wallet, X, Zap } from "lucide-react";
import { StorePage, btn, btnPrimary, card, inputCls, muted } from "./store-shell";
import { Pill, SearchBox, Tabs, storeSend } from "./store-products";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";

type Channel = "whatsapp" | "email";
interface Step { delay_hours: number; channel: Channel; template: string | null; language: string | null; subject: string; body: string; code: string }
interface Ev { at: string; kind: string; channel?: Channel; step?: number; text?: string }
interface Cart {
  id: string; channel_id: string | null; source: string; lead_id: string | null; status: string;
  buyer_name: string | null; email: string | null; phone: string | null;
  lines: { name: string; option: string | null; qty: number; price: number }[];
  checkout_url: string | null; total: number | string | null; currency: string | null;
  cart_at: string | null; step: number; next_at: string | null; last_sent_at: string | null;
  recovered_at: string | null; recovered_total: number | string | null; events: Ev[]; created_at: string;
}
interface Data {
  missing?: boolean;
  carts: Cart[];
  stats: { carts: number; atRisk: number; recovered: number; recoveredValue: number; rate: number; reminded: number };
  settings?: { enabled: boolean; steps: Step[]; min_total: number; website: boolean; default_dial: string };
  templates?: { name: string; language: string; body: string }[];
  mailbox?: string | null;
  channels?: { id: string; name: string; kind: string }[];
  defaults?: { email: { subject: string; body: string }; max_steps: number; delays: number[] };
}

type View = "all" | "open" | "reminded" | "recovered" | "lost";
const money = (n: number | string | null | undefined, cur = "USD") =>
  new Intl.NumberFormat(undefined, { style: "currency", currency: cur || "USD", maximumFractionDigits: 2 }).format(Number(n ?? 0));
const ago = (s: string | null) => {
  if (!s) return "";
  const m = Math.round((Date.now() - new Date(s).getTime()) / 60000);
  if (m < 60) return `${Math.max(1, m)}m ago`;
  if (m < 1440) return `${Math.round(m / 60)}h ago`;
  return `${Math.round(m / 1440)}d ago`;
};
const inT = (s: string | null) => {
  if (!s) return "";
  const m = Math.round((new Date(s).getTime() - Date.now()) / 60000);
  if (m <= 1) return "any minute";
  if (m < 60) return `in ${m}m`;
  if (m < 1440) return `in ${Math.round(m / 60)}h`;
  return `in ${Math.round(m / 1440)}d`;
};
const delayLabel = (h: number) => (h < 24 ? `${h} hour${h === 1 ? "" : "s"}` : `${h / 24} day${h === 24 ? "" : "s"}`);
const STATUS: Record<string, [string, "green" | "yellow" | "grey" | "red" | "blue"]> = {
  open: ["Not contacted", "yellow"], new: ["Not contacted", "yellow"], reminded: ["Reminded", "blue"], recovered: ["Recovered", "green"],
  no_contact: ["No contact", "grey"], failed: ["Send failed", "red"], stopped: ["Paused", "grey"], lost: ["Lost", "grey"],
};
const SOURCE: Record<string, string> = { website: "Website", wix: "Wix", shopify: "Shopify", woocommerce: "WooCommerce", channel: "Store" };

export function AbandonedCarts() {
  const [data, setData] = useState<Data | null>(null);
  const [view, setView] = useState<View>("all");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [flow, setFlow] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    const d = await fetch("/api/carts").then((r) => r.json()).catch(() => null);
    setData(d ?? { carts: [], stats: { carts: 0, atRisk: 0, recovered: 0, recoveredValue: 0, rate: 0, reminded: 0 } });
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- first load
    void load();
  }, [load]);

  const cur = data?.carts.find((c) => c.currency)?.currency ?? "USD";
  const rows = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    return (data?.carts ?? []).filter((c) => {
      const s = c.status;
      if (view === "open" && !["open", "new", "no_contact", "failed"].includes(s)) return false;
      if (view === "reminded" && s !== "reminded") return false;
      if (view === "recovered" && s !== "recovered") return false;
      if (view === "lost" && !["lost", "stopped"].includes(s)) return false;
      const hay = [c.buyer_name, c.email, c.phone, ...c.lines.map((l) => l.name)].join(" ").toLowerCase();
      return words.every((w) => hay.includes(w));
    });
  }, [data, view, q]);

  async function act(c: Cart, action: string) {
    setBusy(c.id + action);
    const d = await storeSend(`/api/carts/${c.id}`, { action });
    setBusy(null);
    if (d) {
      toast.success({ stop: "Reminders paused", resume: "Reminders resumed", recovered: "Marked recovered", lost: "Marked lost" }[action] ?? "Saved");
      void load();
    }
  }
  async function send(c: Cart, ch: Channel) {
    setBusy(c.id + ch);
    const d = await storeSend(`/api/carts/${c.id}`, { send: ch }, "POST");
    setBusy(null);
    if (d) {
      toast.success(ch === "email" ? `Email sent to ${c.email}` : `WhatsApp sent to ${c.phone}`);
      void load();
    }
  }
  async function checkNow() {
    setBusy("run");
    const d = await storeSend("/api/carts", {}, "POST");
    setBusy(null);
    if (d) {
      toast.success(`Checked ${d.carts ?? 0} carts · ${d.reminded ?? 0} sent · ${d.recovered ?? 0} recovered`);
      void load();
    }
  }

  const s = data?.stats;
  const settings = data?.settings;
  const counts = useMemo(() => {
    const c = data?.carts ?? [];
    return {
      open: c.filter((x) => ["open", "new", "no_contact", "failed"].includes(x.status)).length,
      reminded: c.filter((x) => x.status === "reminded").length,
      recovered: c.filter((x) => x.status === "recovered").length,
      lost: c.filter((x) => ["lost", "stopped"].includes(x.status)).length,
    };
  }, [data]);

  return (
    <StorePage
      title="Abandoned carts"
      sub="Buyers who added to cart or started checkout but didn't pay. OrchidBird follows up on WhatsApp and email until they finish."
      wide
      actions={
        <span className="flex gap-2">
          <button type="button" className={btn} onClick={checkNow} disabled={busy === "run" || data?.missing}>
            <RefreshCw className={cn("size-4", busy === "run" && "animate-spin")} /> Check now
          </button>
          <button type="button" className={btnPrimary} onClick={() => setFlow(true)} disabled={data?.missing}>
            <Settings2 className="size-4" /> Recovery flow
          </button>
        </span>
      }
    >
      {data?.missing && (
        <div className={cn(card, "border-amber-300 bg-amber-50 p-4 text-[13px] dark:bg-amber-950/30")}>
          The advanced cart recovery needs migration 113. Run <code>supabase/migrations/113_cart_recovery_flows.sql</code> in the Supabase SQL Editor, then reload.
        </div>
      )}

      {/* Flow status banner */}
      {settings && (
        <div className={cn(card, "flex flex-wrap items-center gap-3 p-4")}>
          <span className={cn("grid size-10 place-items-center rounded-xl", settings.enabled ? "bg-gradient-to-br from-[#7b5cff] to-[#e05dd0] text-white" : "bg-[#f1edf8] text-[#6b6280]")}>
            <Zap className="size-5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="m-0 text-[14px] font-semibold">{settings.enabled ? "Recovery flow is on" : "Recovery flow is off"}</p>
            <p className={cn("m-0 text-[12px]", muted)}>
              {settings.steps.length
                ? settings.steps.map((st, i) => `${i + 1}. ${st.channel === "email" ? "Email" : "WhatsApp"} after ${delayLabel(st.delay_hours)}${st.code ? ` (${st.code})` : ""}`).join("  ·  ")
                : "No steps yet. Add a WhatsApp or email step to start winning carts back."}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Switch
              checked={settings.enabled}
              onCheckedChange={async (v: boolean) => {
                if (v && !settings.steps.length) {
                  setFlow(true);
                  return;
                }
                const d = await storeSend("/api/carts", { enabled: v });
                if (d) {
                  toast.success(v ? "Cart recovery is on" : "Cart recovery is off");
                  void load();
                }
              }}
              aria-label="Cart recovery on or off"
            />
          </div>
        </div>
      )}

      {/* KPIs */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi icon={ShoppingCart} label="Abandoned (60 days)" value={s ? String(s.carts) : "…"} hint={s ? `${s.reminded} reminded` : ""} />
        <Kpi icon={Wallet} label="Value at risk" value={s ? money(s.atRisk, cur) : "…"} hint="Carts still open" tone="amber" />
        <Kpi icon={TrendingUp} label="Recovered revenue" value={s ? money(s.recoveredValue, cur) : "…"} hint={s ? `${s.recovered} carts paid` : ""} tone="green" />
        <Kpi icon={Check} label="Recovery rate" value={s ? `${s.rate}%` : "…"} hint="Paid after leaving" tone="violet" />
      </div>

      <section className={card}>
        <div className="flex flex-wrap items-center gap-2 border-b border-black/[0.06] p-3 dark:border-white/10">
          <Tabs
            value={view}
            onChange={setView}
            items={[
              ["all", `All ${data ? data.carts.length : ""}`],
              ["open", `Not contacted ${counts.open}`],
              ["reminded", `Reminded ${counts.reminded}`],
              ["recovered", `Recovered ${counts.recovered}`],
              ["lost", `Lost ${counts.lost}`],
            ]}
          />
          <div className="ml-auto flex min-w-[220px] flex-1 sm:max-w-xs">
            <SearchBox value={q} onChange={setQ} placeholder="Search buyer or product" />
          </div>
        </div>
        {!data ? (
          <p className={cn("p-6 text-[13px]", muted)}>Loading…</p>
        ) : rows.length === 0 ? (
          <div className="flex flex-col items-center gap-2 p-12 text-center">
            <span className="grid size-12 place-items-center rounded-2xl bg-[#f1edf8] text-[#6d4cff]"><ShoppingCart className="size-6" /></span>
            <p className="m-0 text-[14px] font-semibold">{data.carts.length ? "No carts here" : "No abandoned carts yet"}</p>
            <p className={cn("m-0 max-w-sm text-[13px]", muted)}>Carts left on your website checkout and on connected stores like Wix show up here within 30 minutes.</p>
          </div>
        ) : (
          <ul className="divide-y divide-black/[0.06] dark:divide-white/10">
            {rows.map((c) => (
              <CartItem
                key={c.id}
                c={c}
                steps={settings?.steps ?? []}
                open={open === c.id}
                onToggle={() => setOpen(open === c.id ? null : c.id)}
                busy={busy}
                onAct={(a) => act(c, a)}
                onSend={(ch) => send(c, ch)}
                mailbox={Boolean(data.mailbox)}
              />
            ))}
          </ul>
        )}
      </section>

      {flow && data && settings && (
        <FlowEditor
          initial={settings}
          templates={data.templates ?? []}
          mailbox={data.mailbox ?? null}
          defaults={data.defaults!}
          onClose={() => setFlow(false)}
          onSaved={() => {
            setFlow(false);
            void load();
          }}
        />
      )}
    </StorePage>
  );
}

function Kpi({ icon: Icon, label, value, hint, tone = "slate" }: { icon: typeof Wallet; label: string; value: string; hint?: string; tone?: "slate" | "amber" | "green" | "violet" }) {
  const t = { slate: "bg-[#f1edf8] text-[#2a2238]", amber: "bg-amber-100 text-amber-700", green: "bg-emerald-100 text-emerald-700", violet: "bg-[#efe9fb] text-[#6d4cff]" }[tone];
  return (
    <div className={cn(card, "flex items-start gap-3 p-4")}>
      <span className={cn("grid size-9 shrink-0 place-items-center rounded-xl dark:bg-white/10 dark:text-white", t)}><Icon className="size-[18px]" /></span>
      <div className="min-w-0">
        <p className={cn("m-0 text-[12px]", muted)}>{label}</p>
        <p className="m-0 text-[20px] font-bold tabular-nums tracking-tight">{value}</p>
        {hint && <p className={cn("m-0 text-[11px]", muted)}>{hint}</p>}
      </div>
    </div>
  );
}

function CartItem({ c, steps, open, onToggle, busy, onAct, onSend, mailbox }: {
  c: Cart; steps: Step[]; open: boolean; onToggle: () => void; busy: string | null;
  onAct: (a: string) => void; onSend: (ch: Channel) => void; mailbox: boolean;
}) {
  const [label, tone] = STATUS[c.status] ?? [c.status, "grey"];
  const items = c.lines.reduce((n, l) => n + (Number(l.qty) || 0), 0);
  const done = c.status === "recovered";
  const active = !["recovered", "lost", "stopped"].includes(c.status);
  const wa = c.phone?.replace(/\D/g, "");
  return (
    <li>
      <div className="flex flex-wrap items-center gap-3 px-4 py-3">
        <button type="button" onClick={onToggle} className="flex min-w-0 flex-1 items-center gap-3 text-left" aria-expanded={open}>
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-gradient-to-br from-[#8b6cff] to-[#e05dd0] text-[14px] font-bold text-white">
            {(c.buyer_name || c.email || "?").slice(0, 1).toUpperCase()}
          </span>
          <span className="min-w-0">
            <span className="flex items-center gap-2">
              <span className="truncate text-[14px] font-semibold">{c.buyer_name || c.email || "Store visitor"}</span>
              <Pill tone={tone}>{label}</Pill>
            </span>
            <span className={cn("block truncate text-[12px]", muted)}>
              {SOURCE[c.source] ?? c.source} · {items} item{items === 1 ? "" : "s"} · {c.lines.map((l) => l.name).join(", ") || "Cart"}
            </span>
          </span>
        </button>
        {/* Flow progress */}
        <div className="hidden items-center gap-1 md:flex" title={steps.length ? `Step ${Math.min(c.step, steps.length)} of ${steps.length}` : "No flow"}>
          {steps.map((st, i) => {
            const sent = (c.events ?? []).some((e) => e.kind === "sent" && e.step === i + 1);
            const Icon = st.channel === "email" ? Mail : MessageCircle;
            return (
              <span key={i} className={cn("grid size-7 place-items-center rounded-full border", sent ? "border-transparent bg-[#6d4cff] text-white" : i < c.step ? "border-dashed border-black/20 text-[#a59cb8]" : "border-black/10 text-[#6b6280]")}>
                <Icon className="size-3.5" />
              </span>
            );
          })}
        </div>
        <div className="w-28 text-right">
          <p className="m-0 text-[14px] font-semibold tabular-nums">{money(done ? c.recovered_total ?? c.total : c.total, c.currency ?? "USD")}</p>
          <p className={cn("m-0 text-[11px]", muted)}>
            {done ? `Paid ${ago(c.recovered_at)}` : active && c.next_at ? <span className="inline-flex items-center gap-1"><Clock className="size-3" />Next {inT(c.next_at)}</span> : `Left ${ago(c.cart_at ?? c.created_at)}`}
          </p>
        </div>
        <button type="button" onClick={onToggle} className="grid size-8 place-items-center rounded-lg hover:bg-black/5 dark:hover:bg-white/10" aria-label={open ? "Hide details" : "Show details"}>
          <ChevronDown className={cn("size-4 transition-transform", open && "rotate-180")} />
        </button>
      </div>

      {open && (
        <div className="grid gap-4 bg-[#faf8fd] px-4 pb-4 pt-1 dark:bg-white/[0.03] lg:grid-cols-[1.2fr_1fr]">
          <div className="space-y-3">
            <div className={cn(card, "p-3")}>
              <p className={cn("m-0 mb-2 text-[12px] font-medium", muted)}>In the cart</p>
              <ul className="m-0 list-none space-y-1.5 p-0 text-[13px]">
                {c.lines.map((l, i) => (
                  <li key={i} className="flex justify-between gap-3">
                    <span className="min-w-0 truncate">{l.qty} × {l.name}{l.option ? <span className={muted}> · {l.option}</span> : null}</span>
                    <span className="tabular-nums">{l.price ? money(l.price * l.qty, c.currency ?? "USD") : ""}</span>
                  </li>
                ))}
              </ul>
              <div className="mt-2 flex justify-between border-t border-black/[0.06] pt-2 text-[13px] font-semibold dark:border-white/10">
                <span>Total</span><span className="tabular-nums">{money(c.total, c.currency ?? "USD")}</span>
              </div>
            </div>
            <div className={cn("flex flex-wrap gap-x-4 gap-y-1 text-[12px]", muted)}>
              {c.email && <span>{c.email}</span>}
              {c.phone && <span>{c.phone}</span>}
              <span>Left {new Date(c.cart_at ?? c.created_at).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span>
              {c.lead_id && <Link href={`/leads/${c.lead_id}`} className="font-medium text-[#6d4cff]">Open lead →</Link>}
            </div>
            {!done && (
              <div className="flex flex-wrap gap-2">
                <button type="button" className={btn} disabled={!c.phone || busy === c.id + "whatsapp"} onClick={() => onSend("whatsapp")} title={c.phone ? "Send the flow's WhatsApp template now" : "No phone number"}>
                  <MessageCircle className="size-4 text-[#25d366]" /> Send WhatsApp
                </button>
                <button type="button" className={btn} disabled={!c.email || !mailbox || busy === c.id + "email"} onClick={() => onSend("email")} title={!c.email ? "No email address" : !mailbox ? "Connect a mailbox in Mail first" : "Send the recovery email now"}>
                  <Mail className="size-4" /> Send email
                </button>
                {wa && <a className={btn} href={`https://wa.me/${wa}`} target="_blank" rel="noopener noreferrer">Chat</a>}
                {c.checkout_url && (
                  <button type="button" className={btn} onClick={() => { void navigator.clipboard?.writeText(c.checkout_url!); toast.success("Checkout link copied"); }}>
                    <Copy className="size-4" /> Copy link
                  </button>
                )}
                {active ? (
                  <button type="button" className={btn} onClick={() => onAct("stop")} disabled={busy === c.id + "stop"}><Pause className="size-4" /> Pause</button>
                ) : c.status === "stopped" ? (
                  <button type="button" className={btn} onClick={() => onAct("resume")} disabled={busy === c.id + "resume"}><Play className="size-4" /> Resume</button>
                ) : null}
                <button type="button" className={btn} onClick={() => onAct("recovered")}><Check className="size-4 text-emerald-600" /> Mark paid</button>
                {c.status !== "lost" && <button type="button" className={btn} onClick={() => onAct("lost")}><X className="size-4" /> Lost</button>}
              </div>
            )}
          </div>
          <div className={cn(card, "p-3")}>
            <p className={cn("m-0 mb-2 text-[12px] font-medium", muted)}>Timeline</p>
            <ol className="m-0 list-none space-y-2.5 p-0">
              {[...(c.events ?? [])].reverse().map((e, i) => (
                <li key={i} className="flex gap-2.5 text-[13px]">
                  <span className={cn("mt-1 size-2 shrink-0 rounded-full", e.kind === "recovered" ? "bg-emerald-500" : e.kind === "sent" ? "bg-[#6d4cff]" : e.kind === "failed" ? "bg-red-500" : "bg-[#c9c0dc]")} />
                  <span className="min-w-0">
                    <span className="font-medium">{eventText(e)}</span>
                    {e.text && e.kind !== "abandoned" && <span className={cn("block text-[12px]", muted)}>{e.text}</span>}
                    <span className={cn("block text-[11px]", muted)}>{new Date(e.at).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span>
                  </span>
                </li>
              ))}
              {active && c.next_at && steps[c.step] && (
                <li className="flex gap-2.5 text-[13px]">
                  <span className="mt-1 size-2 shrink-0 rounded-full border border-dashed border-[#6d4cff]" />
                  <span className={muted}>Step {c.step + 1}: {steps[c.step].channel === "email" ? "email" : "WhatsApp"} {inT(c.next_at)}</span>
                </li>
              )}
            </ol>
          </div>
        </div>
      )}
    </li>
  );
}

function eventText(e: Ev): string {
  const ch = e.channel === "email" ? "Email" : "WhatsApp";
  switch (e.kind) {
    case "abandoned": return `Left the cart${e.text ? ` (${e.text})` : ""}`;
    case "sent": return e.step ? `${ch} sent (step ${e.step})` : `${ch} sent`;
    case "skipped": return `${ch} step ${e.step ?? ""} skipped`;
    case "failed": return `${ch} step ${e.step ?? ""} failed`;
    case "recovered": return "Paid: cart recovered";
    case "stopped": return "Reminders paused";
    case "resumed": return "Reminders resumed";
    case "lost": return "Marked lost";
    default: return e.text ?? e.kind;
  }
}

/* ------------------------------------------------------------ flow editor */

function FlowEditor({ initial, templates, mailbox, defaults, onClose, onSaved }: {
  initial: NonNullable<Data["settings"]>; templates: NonNullable<Data["templates"]>; mailbox: string | null;
  defaults: NonNullable<Data["defaults"]>; onClose: () => void; onSaved: () => void;
}) {
  const [steps, setSteps] = useState<Step[]>(initial.steps);
  const [enabled, setEnabled] = useState(initial.enabled || !initial.steps.length);
  const [minTotal, setMinTotal] = useState(String(initial.min_total || ""));
  const [website, setWebsite] = useState(initial.website);
  const [dial, setDial] = useState(initial.default_dial);
  const [saving, setSaving] = useState(false);

  const blank = (channel: Channel, after: number): Step => ({
    delay_hours: after, channel, template: channel === "whatsapp" ? templates[0]?.name ?? null : null, language: null,
    subject: channel === "email" ? defaults.email.subject : "", body: channel === "email" ? defaults.email.body : "", code: "",
  });
  const set = (i: number, p: Partial<Step>) => setSteps((s) => s.map((x, j) => (j === i ? { ...x, ...p } : x)));
  const recommended = () => {
    const out: Step[] = [];
    if (templates.length) out.push(blank("whatsapp", 1));
    if (mailbox) out.push(blank("email", 24));
    if (templates.length) out.push({ ...blank("whatsapp", 72), code: "COMEBACK10" });
    else if (mailbox) out.push({ ...blank("email", 72), subject: "Still thinking it over? Here's a little extra", code: "COMEBACK10" });
    setSteps(out);
  };

  async function save() {
    setSaving(true);
    const d = await storeSend("/api/carts", { enabled: enabled && steps.length > 0, steps, min_total: Number(minTotal || 0), website, default_dial: dial });
    setSaving(false);
    if (d) {
      toast.success("Recovery flow saved");
      onSaved();
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40" role="dialog" aria-modal="true" aria-label="Recovery flow" onClick={onClose}>
      <div className="flex h-full w-full max-w-xl flex-col bg-white shadow-2xl dark:bg-[#140f22]" onClick={(e) => e.stopPropagation()}>
        <header className="flex items-center gap-3 border-b border-black/[0.06] px-5 py-4 dark:border-white/10">
          <span className="grid size-9 place-items-center rounded-xl bg-gradient-to-br from-[#7b5cff] to-[#e05dd0] text-white"><Zap className="size-[18px]" /></span>
          <div className="flex-1">
            <h2 className="m-0 text-[16px] font-semibold">Recovery flow</h2>
            <p className={cn("m-0 text-[12px]", muted)}>Timed messages after a cart is left. Stops as soon as they pay.</p>
          </div>
          <button type="button" onClick={onClose} className="grid size-8 place-items-center rounded-lg hover:bg-black/5" aria-label="Close"><X className="size-4" /></button>
        </header>

        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          <label className="flex items-center gap-3 rounded-xl border border-black/10 p-3 dark:border-white/15">
            <span className="flex-1">
              <span className="block text-[14px] font-medium">Run the flow automatically</span>
              <span className={cn("block text-[12px]", muted)}>Checked every 30 minutes. Every cart also becomes a hot lead.</span>
            </span>
            <Switch checked={enabled} onCheckedChange={setEnabled} aria-label="Run automatically" />
          </label>

          {!steps.length && (
            <div className="rounded-xl border border-dashed border-[#6d4cff]/40 bg-[#f6f3ff] p-4 text-[13px] dark:bg-white/5">
              <p className="m-0 font-semibold">Start with the proven 3-step flow</p>
              <p className={cn("m-0 mt-1", muted)}>WhatsApp after 1 hour, email after 1 day, and a last nudge with a 10% code after 3 days.</p>
              <button type="button" className={cn(btnPrimary, "mt-3")} onClick={recommended} disabled={!templates.length && !mailbox}>Use recommended flow</button>
              {!templates.length && !mailbox && <p className="m-0 mt-2 text-[12px] text-amber-700">Add an approved WhatsApp template or connect a mailbox in Mail first.</p>}
            </div>
          )}

          <ol className="m-0 list-none space-y-3 p-0">
            {steps.map((st, i) => (
              <li key={i} className="relative rounded-xl border border-black/10 p-3 dark:border-white/15">
                <div className="mb-3 flex items-center gap-2">
                  <span className="grid size-6 place-items-center rounded-full bg-[#6d4cff] text-[12px] font-bold text-white">{i + 1}</span>
                  <select value={st.channel} onChange={(e) => set(i, blank(e.target.value as Channel, st.delay_hours))} className={cn(inputCls, "w-auto")} aria-label="Channel">
                    <option value="whatsapp">WhatsApp</option>
                    <option value="email">Email</option>
                  </select>
                  <span className={cn("text-[13px]", muted)}>after</span>
                  <select value={st.delay_hours} onChange={(e) => set(i, { delay_hours: Number(e.target.value) })} className={cn(inputCls, "w-auto")} aria-label="Delay">
                    {defaults.delays.map((h) => <option key={h} value={h}>{delayLabel(h)}</option>)}
                  </select>
                  <span className="ml-auto flex gap-1">
                    <button type="button" className="grid size-7 place-items-center rounded-md hover:bg-black/5 disabled:opacity-30" disabled={i === 0} onClick={() => setSteps((s) => { const n = [...s]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; return n; })} aria-label="Move up"><ArrowUp className="size-3.5" /></button>
                    <button type="button" className="grid size-7 place-items-center rounded-md hover:bg-black/5 disabled:opacity-30" disabled={i === steps.length - 1} onClick={() => setSteps((s) => { const n = [...s]; [n[i + 1], n[i]] = [n[i], n[i + 1]]; return n; })} aria-label="Move down"><ArrowDown className="size-3.5" /></button>
                    <button type="button" className="grid size-7 place-items-center rounded-md text-red-600 hover:bg-red-50" onClick={() => setSteps((s) => s.filter((_, j) => j !== i))} aria-label="Remove step"><Trash2 className="size-3.5" /></button>
                  </span>
                </div>
                {st.channel === "whatsapp" ? (
                  templates.length ? (
                    <>
                      <select value={st.template ?? ""} onChange={(e) => set(i, { template: e.target.value })} className={inputCls} aria-label="WhatsApp template">
                        {templates.map((t) => <option key={t.name} value={t.name}>{t.name} ({t.language})</option>)}
                      </select>
                      {st.template && <p className={cn("m-0 mt-2 whitespace-pre-wrap rounded-lg bg-[#e7fbe9] p-2.5 text-[12px] dark:bg-emerald-950/40")}>{templates.find((t) => t.name === st.template)?.body}</p>}
                      <p className={cn("m-0 mt-1.5 text-[11px]", muted)}>{"{{1}}"} name · {"{{2}}"} checkout link · {"{{3}}"} cart total · {"{{4}}"} discount code</p>
                    </>
                  ) : (
                    <p className="m-0 text-[12px] text-amber-700">No approved WhatsApp templates. Create one in Settings → Templates, e.g. &quot;Hi {"{{1}}"}, you left something in your cart. Finish here: {"{{2}}"}&quot;.</p>
                  )
                ) : (
                  <>
                    {!mailbox && <p className="m-0 mb-2 text-[12px] text-amber-700">Connect a mailbox in Mail so emails go out from your own address.</p>}
                    <input value={st.subject} onChange={(e) => set(i, { subject: e.target.value })} className={inputCls} placeholder="Subject" aria-label="Email subject" />
                    <textarea value={st.body} onChange={(e) => set(i, { body: e.target.value })} rows={6} className={cn(inputCls, "mt-2 py-2")} aria-label="Email body" />
                    <p className={cn("m-0 mt-1 text-[11px]", muted)}>{"{name} {items} {total} {link} {code} {code_line} {store}"}{mailbox ? ` · sent from ${mailbox}` : ""}</p>
                  </>
                )}
                <label className="mt-2 flex items-center gap-2 text-[12px]">
                  <span className={muted}>Discount code</span>
                  <input value={st.code} onChange={(e) => set(i, { code: e.target.value.toUpperCase().replace(/[^\w-]/g, "") })} className={cn(inputCls, "min-h-8 max-w-[160px]")} placeholder="Optional" maxLength={40} />
                  <Link href="/store/discounts" className="text-[#6d4cff]">Make a code</Link>
                </label>
              </li>
            ))}
          </ol>
          {steps.length < defaults.max_steps && (
            <div className="flex gap-2">
              <button type="button" className={btn} onClick={() => setSteps((s) => [...s, blank("whatsapp", s.length ? Math.min(168, s[s.length - 1].delay_hours * 2 || 24) : 1)])}><Plus className="size-4" /> WhatsApp step</button>
              <button type="button" className={btn} onClick={() => setSteps((s) => [...s, blank("email", s.length ? Math.min(168, s[s.length - 1].delay_hours * 2 || 24) : 1)])}><Plus className="size-4" /> Email step</button>
            </div>
          )}

          <div className="space-y-3 rounded-xl border border-black/10 p-3 dark:border-white/15">
            <p className="m-0 text-[13px] font-semibold">Which carts</p>
            <label className="flex items-center gap-3 text-[13px]">
              <span className="flex-1">Include website checkouts (PayPal not finished)</span>
              <Switch checked={website} onCheckedChange={setWebsite} aria-label="Include website checkouts" />
            </label>
            <label className="flex items-center gap-3 text-[13px]">
              <span className="flex-1">Only carts worth at least</span>
              <input value={minTotal} onChange={(e) => setMinTotal(e.target.value.replace(/[^\d.]/g, ""))} className={cn(inputCls, "max-w-[110px]")} placeholder="0" inputMode="decimal" />
            </label>
            <label className="flex items-center gap-3 text-[13px]">
              <span className="flex-1">Country code for numbers without one</span>
              <span className="flex items-center gap-1">+<input value={dial} onChange={(e) => setDial(e.target.value.replace(/\D/g, "").slice(0, 4))} className={cn(inputCls, "max-w-[70px]")} /></span>
            </label>
          </div>
        </div>

        <footer className="flex items-center justify-end gap-2 border-t border-black/[0.06] px-5 py-3 dark:border-white/10">
          <button type="button" className={btn} onClick={onClose}>Cancel</button>
          <button type="button" className={btnPrimary} onClick={save} disabled={saving}>{saving ? "Saving…" : "Save flow"}</button>
        </footer>
      </div>
    </div>
  );
}
