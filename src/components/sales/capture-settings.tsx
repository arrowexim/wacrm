"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { CalendarDays, Check, Code2, Copy, ExternalLink, Gift, Loader2, Camera, MessageCircle, PenLine, RefreshCw, ShoppingCart, Store } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { minutesToTime, timeToMinutes } from "@/lib/notifications/alert-rules";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { SocialPagesCard } from "./social-pages-card";

interface Cap {
  enabled: boolean;
  title: string | null;
  intro: string | null;
  thank_you: string | null;
  ask_company: boolean;
  ask_country: boolean;
  quote_enabled: boolean;
  quote_currency: string;
  reply_enabled: boolean;
  reply_template: string | null;
  reply_language: string | null;
  booking_enabled: boolean;
  booking_kinds: string[];
  booking_minutes: number;
  booking_days: number[];
  booking_start: number;
  booking_end: number;
  booking_timezone: string;
  booking_ahead_days: number;
  booking_notice_hours: number;
  referral_reward: string | null;
  cart_enabled: boolean;
  cart_template: string | null;
  cart_delay_hours: number;
  cart_default_dial: string;
}
interface Data {
  capture: Cap | null;
  links: { form: string; quote: string; booking: string } | null;
  shop_url?: string | null;
  shop_ready?: boolean;
  business: string | null;
  templates: { name: string; language: string; body: string }[];
}

async function call(method: string, body?: unknown) {
  const res = await fetch("/api/lead-capture", { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(j.error ?? "Failed");
  return j;
}

/** Get leads: a public enquiry form and get-a-quote page for any website, and the instant first reply. */
export function CaptureSettings() {
  const [d, setD] = useState<Data | null>(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      setD(await call("GET"));
    } catch (e) {
      toast.error((e as Error).message);
    }
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    setBusy(true);
    try {
      await fn();
      if (ok) toast.success(ok);
      await load();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const patch = (p: Partial<Cap>, ok = "Saved") => run(() => call("PATCH", p), ok);

  if (!d) return <Loader2 className="mx-auto mt-6 size-5 animate-spin text-muted-foreground" />;
  const c = d.capture;

  if (!c || !d.links) {
    return (
      <section className="flex flex-col gap-3 rounded-2xl border bg-card p-4">
        <h2 className="font-semibold">Get leads from your website and links</h2>
        <p className="text-sm text-muted-foreground">
          OrchidBird makes two pages for you: an <b>enquiry form</b> and a <b>get-a-quote page</b> where buyers pick products and see prices. Put them on
          your website, Instagram bio, WhatsApp status or emails. Every message lands here as a lead, and you get an alert.
        </p>
        <button disabled={busy} onClick={() => run(() => call("POST"), "Your links are ready")} className="h-10 rounded-xl bg-primary font-semibold text-primary-foreground disabled:opacity-50">
          {busy ? "Making your links…" : "Make my links"}
        </button>
      </section>
    );
  }

  const embed = `<iframe src="${d.links.form}" style="width:100%;max-width:560px;height:760px;border:0" title="Contact ${d.business ?? "us"}" loading="lazy"></iframe>`;
  const embedQuote = `<iframe src="${d.links.quote}" style="width:100%;max-width:560px;height:900px;border:0" title="Get a quote" loading="lazy"></iframe>`;
  const badShop = !!d.shop_url && /@/.test(d.shop_url);

  const ways: Way[] = [
    { id: "website", icon: Code2, color: "#2563eb", title: "Add to your website", text: "Paste one code into Wix, Shopify or WordPress.", status: "ready" },
    { id: "reply", icon: MessageCircle, color: "#16a34a", title: "Instant WhatsApp reply", text: "New leads get your message within a minute.", status: c.reply_enabled ? "on" : d.templates.length ? "off" : "setup" },
    { id: "social", icon: Camera, color: "#db2777", title: "Instagram & Facebook", text: "DMs and Lead Ads forms become leads.", status: "link" },
    { id: "booking", icon: CalendarDays, color: "#7c3aed", title: "Bookings", text: "Buyers book a call or visit in your hours.", status: c.booking_enabled ? "on" : "off" },
    { id: "cart", icon: ShoppingCart, color: "#ea580c", title: "Cart recovery", text: "Win back buyers who left their basket.", status: c.cart_enabled ? "on" : "off" },
    { id: "referral", icon: Gift, color: "#0891b2", title: "Referrals", text: "Happy buyers bring friends with their own link.", status: c.referral_reward ? "on" : "off" },
    { id: "bot", icon: Store, color: "#0f766e", title: "Shop link for the bot", text: "The link your WhatsApp bot sends buyers.", status: badShop ? "fix" : d.shop_url ? "on" : "off" },
    { id: "words", icon: PenLine, color: "#475569", title: "Form wording", text: "Title, intro, thank-you and questions asked.", status: "ready" },
  ];
  const cur = ways.find((w) => w.id === open);

  return (
    <div className="flex flex-col gap-5">
      {/* Share links */}
      <section className="relative overflow-hidden rounded-3xl border bg-card/70 p-5 shadow-sm backdrop-blur sm:p-6">
        <div aria-hidden className="pointer-events-none absolute -right-16 -top-20 size-64 rounded-full bg-violet-300/30 blur-3xl dark:bg-violet-500/15" />
        <div className="relative flex flex-wrap items-center gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-extrabold tracking-tight">Share your lead links</h2>
            <p className="text-sm text-muted-foreground">Put them in your Instagram bio, WhatsApp status, emails and ads. Every enquiry lands in Leads.</p>
          </div>
          <label className="flex items-center gap-2 rounded-full border bg-card px-3 py-1.5 text-sm font-medium">
            <Switch checked={c.enabled} disabled={busy} onCheckedChange={(v: boolean) => void patch({ enabled: v }, v ? "Your links are live" : "Your links are off")} />
            {c.enabled ? "Live" : "Off"}
          </label>
        </div>
        <div className="relative mt-4 grid gap-3 md:grid-cols-2">
          <ShareTile title="Enquiry form" text="Name, WhatsApp and message." url={d.links.form} business={d.business} />
          {c.quote_enabled ? (
            <ShareTile title="Get-a-quote page" text="Buyers pick products and see prices." url={d.links.quote} business={d.business} />
          ) : (
            <button type="button" onClick={() => void patch({ quote_enabled: true }, "Get-a-quote page is on")} className="flex min-h-[124px] flex-col items-center justify-center gap-1 rounded-2xl border border-dashed bg-card p-4 text-sm hover:border-primary/50">
              <span className="font-semibold">Turn on the get-a-quote page</span>
              <span className="text-xs text-muted-foreground">Buyers pick products and see your prices</span>
            </button>
          )}
          {c.booking_enabled && <ShareTile title="Booking page" text="Buyers book a call or a visit." url={d.links.booking} business={d.business} />}
        </div>
      </section>

      {badShop && (
        <p className="m-0 rounded-2xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
          The shop link your WhatsApp bot sends looks like an email address ({d.shop_url}), so buyers get a broken link.{" "}
          <button type="button" className="font-semibold underline" onClick={() => setOpen("bot")}>Fix it</button>
        </p>
      )}

      {/* Ways to get leads */}
      <div>
        <h2 className="mb-3 text-lg font-extrabold tracking-tight">More ways to get leads</h2>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {ways.map((w) => (
            <button key={w.id} type="button" onClick={() => setOpen(w.id)} className="group flex flex-col gap-3 rounded-2xl border bg-card p-4 text-left shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-[0_18px_40px_-24px_rgb(79_70_229_/_0.55)]">
              <div className="flex items-center gap-2">
                <span className="grid size-10 place-items-center rounded-xl" style={{ background: `${w.color}17`, color: w.color }}><w.icon className="size-5" /></span>
                <StatusChip s={w.status} />
              </div>
              <div>
                <p className="m-0 font-semibold">{w.title}</p>
                <p className="m-0 text-[13px] leading-snug text-muted-foreground">{w.text}</p>
              </div>
              <span className="mt-auto text-sm font-semibold text-primary">{w.status === "setup" || w.status === "off" || w.status === "fix" ? "Set up →" : "Open →"}</span>
            </button>
          ))}
        </div>
      </div>

      <Dialog open={!!cur} onOpenChange={(v: boolean) => !v && setOpen(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
          {cur && (
            <>
              <div className="flex items-center gap-3">
                <span className="grid size-10 place-items-center rounded-xl" style={{ background: `${cur.color}17`, color: cur.color }}><cur.icon className="size-5" /></span>
                <DialogTitle className="text-lg font-extrabold">{cur.title}</DialogTitle>
              </div>
              <div className="flex flex-col gap-3 text-sm">
                {open === "website" && (
                  <>
                    <ol className="m-0 list-decimal space-y-1.5 pl-5 text-muted-foreground">
                      <li>Copy the code below.</li>
                      <li><b>Wix:</b> Add → Embed code → Embed HTML, paste, and size the box. <b>Shopify:</b> add a Custom Liquid section and paste. <b>WordPress:</b> add a Custom HTML block and paste.</li>
                      <li>Publish your site. You can also just link a button to the page address.</li>
                    </ol>
                    <CodeBox label="Enquiry form" code={embed} />
                    {c.quote_enabled && <CodeBox label="Get-a-quote page" code={embedQuote} />}
                  </>
                )}
                {open === "reply" && (
                  <>
                    <OnOff label="Send an instant first reply" on={c.reply_enabled} disabled={busy || !d.templates.length} onChange={(v) => void patch({ reply_enabled: v }, v ? "Instant reply is on" : "Instant reply is off")} />
                    <p className="m-0 text-muted-foreground">When someone sends the form or a quote request with a WhatsApp number, they get your message within a minute. If the template has {"{{1}}"}, their first name goes there. When they reply, your AI agent takes over.</p>
                    {d.templates.length ? (
                      <label className="flex flex-col gap-1">
                        <span className="font-medium">Template to send</span>
                        <select value={c.reply_template ?? ""} disabled={busy} onChange={(e) => void patch({ reply_template: e.target.value })} className="h-10 rounded-xl border bg-background px-3">
                          <option value="" disabled>Choose an approved template</option>
                          {d.templates.map((t) => <option key={`${t.name}|${t.language}`} value={t.name}>{t.name} ({t.language})</option>)}
                        </select>
                        {c.reply_template && <span className="rounded-xl bg-muted p-2.5 text-xs text-muted-foreground">{d.templates.find((t) => t.name === c.reply_template)?.body}</span>}
                      </label>
                    ) : (
                      <div className="flex flex-col gap-2 rounded-xl bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-300">
                        <span>WhatsApp only allows an approved template as a first message, and you don&apos;t have one yet. Example: &quot;Hi {"{{1}}"}, thanks for contacting us! Here is our price list… Reply here with any question.&quot;</span>
                        <Link href="/settings?tab=templates" className="w-fit rounded-lg bg-amber-600 px-3 py-1.5 font-semibold text-white">Make a template</Link>
                      </div>
                    )}
                  </>
                )}
                {open === "social" && <SocialPagesCard />}
                {open === "booking" && (
                  <>
                    <OnOff label="Booking page" on={c.booking_enabled} disabled={busy} onChange={(v) => void patch({ booking_enabled: v }, v ? "Booking page is live" : "Booking page is off")} />
                    <p className="m-0 text-muted-foreground">Buyers book a video call or a visit in your open hours. You get an alert, a task at that time and a reminder an hour before.</p>
                    {c.booking_enabled && (<><LinkRow label="Booking page" url={d.links.booking} /><BookingRules c={c} onSave={(p) => void patch(p)} /></>)}
                  </>
                )}
                {open === "cart" && (
                  <>
                    <OnOff label="Recover abandoned carts" on={c.cart_enabled} disabled={busy} onChange={(v) => void patch({ cart_enabled: v }, v ? "Cart recovery is on" : "Cart recovery is off")} />
                    <p className="m-0 text-muted-foreground">Carts left on your store checkout or a connected store become hot leads, and WhatsApp and email reminders (with optional discount codes) run until they pay.</p>
                    <Link href="/store/orders/abandoned" className="inline-flex h-10 w-fit items-center rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 font-semibold text-white">Open abandoned carts</Link>
                  </>
                )}
                {open === "referral" && (
                  <>
                    <p className="m-0 text-muted-foreground">Give a happy buyer their own link from their lead page (Referral link). Friends who come through it are marked &quot;Referral from …&quot;, and when one buys you&apos;re told to give the reward.</p>
                    <TextSetting label="Reward you give" placeholder="5% off your next order" value={c.referral_reward} onSave={(v) => void patch({ referral_reward: v })} />
                  </>
                )}
                {open === "bot" && (
                  <>
                    <p className="m-0 text-muted-foreground">When set, your WhatsApp bot sends your own website instead of the get-a-quote page, so buyers never see the app&apos;s address.</p>
                    <TextSetting label="Your shop address" placeholder="https://yourshop.com" value={d.shop_url ?? null} url onSave={(v) => void patch({ shop_url: v ?? "" } as Partial<Cap>, v ? "The bot will send this shop link" : "The bot will send the get-a-quote page")} />
                  </>
                )}
                {open === "words" && (
                  <>
                    <TextSetting label="Form title" placeholder={`Contact ${d.business ?? "us"}`} value={c.title} onSave={(v) => void patch({ title: v })} />
                    <TextSetting label="Text under the title" placeholder="Tell us what you need. We usually reply within a few minutes on WhatsApp." value={c.intro} onSave={(v) => void patch({ intro: v })} multiline />
                    <TextSetting label="Thank-you message" placeholder="Thank you! We have your message and will reply shortly." value={c.thank_you} onSave={(v) => void patch({ thank_you: v })} />
                    <OnOff label="Ask for company name" on={c.ask_company} onChange={(v) => void patch({ ask_company: v })} />
                    <OnOff label="Ask for country" on={c.ask_country} onChange={(v) => void patch({ ask_country: v })} />
                    <OnOff label="Get-a-quote page" on={c.quote_enabled} disabled={busy} onChange={(v) => void patch({ quote_enabled: v })} />
                    <label className="flex items-center gap-2">
                      <span className="w-32 flex-none font-medium">Quote currency</span>
                      <select value={c.quote_currency} onChange={(e) => void patch({ quote_currency: e.target.value })} className="h-9 rounded-lg border bg-background px-2">
                        {["USD", "EUR", "GBP", "INR", "AED", "AUD", "CAD", "NGN", "ZAR"].map((x) => <option key={x}>{x}</option>)}
                      </select>
                    </label>
                    <button disabled={busy} onClick={() => { if (confirm("Make new links? The old links stop working, so you will need to update them everywhere.")) void run(() => call("POST"), "New links made. Update them on your website."); }} className="flex h-9 items-center justify-center gap-1.5 self-start rounded-xl border px-3 text-xs font-semibold">
                      <RefreshCw className="size-3.5" /> Make new links (old ones stop working)
                    </button>
                  </>
                )}
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

type WayStatus = "on" | "off" | "setup" | "ready" | "link" | "fix";
interface Way { id: string; icon: typeof Code2; color: string; title: string; text: string; status: WayStatus }

function StatusChip({ s }: { s: WayStatus }) {
  const map: Record<WayStatus, [string, string]> = {
    on: ["On", "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300"],
    off: ["Off", "bg-muted text-muted-foreground"],
    setup: ["Needs setup", "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300"],
    fix: ["Fix", "bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-300"],
    ready: ["Ready", "bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300"],
    link: ["Connect", "bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300"],
  };
  const [label, cls] = map[s];
  return <span className={`ml-auto rounded-full px-2 py-0.5 text-[11px] font-semibold ${cls}`}>{label}</span>;
}

function OnOff({ label, on, onChange, disabled }: { label: string; on: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <label className="flex items-center justify-between gap-3 rounded-xl border bg-card px-3 py-2.5 font-medium">
      {label}
      <Switch checked={on} disabled={disabled} onCheckedChange={(v: boolean) => onChange(v)} />
    </label>
  );
}

function ShareTile({ title, text, url, business }: { title: string; text: string; url: string; business: string | null }) {
  const [copied, setCopied] = useState(false);
  const wa = `https://wa.me/?text=${encodeURIComponent(`${business ? `${business}: ` : ""}${title.toLowerCase()} ${url}`)}`;
  return (
    <div className="flex flex-col gap-3 rounded-2xl border bg-card p-4 shadow-sm">
      <div>
        <p className="m-0 font-semibold">{title}</p>
        <p className="m-0 text-xs text-muted-foreground">{text}</p>
      </div>
      <p className="m-0 truncate rounded-lg bg-muted px-2.5 py-1.5 font-mono text-[11px] text-muted-foreground" title={url}>{url.replace(/^https:\/\//, "")}</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={async () => { await navigator.clipboard.writeText(url); setCopied(true); toast.success("Link copied"); setTimeout(() => setCopied(false), 1500); }} className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-3 text-xs font-semibold text-white">
          {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />} {copied ? "Copied" : "Copy link"}
        </button>
        <a href={wa} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold"><MessageCircle className="size-3.5" /> Share on WhatsApp</a>
        <a href={url} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold"><ExternalLink className="size-3.5" /> Open</a>
      </div>
    </div>
  );
}

function LinkRow({ label, url }: { label: string; url: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex flex-col gap-1">
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      <div className="flex gap-2">
        <input readOnly value={url} aria-label={label} onFocus={(e) => e.target.select()} className="h-10 min-w-0 flex-1 rounded-xl border bg-background px-3 font-mono text-xs" />
        <button
          onClick={async () => {
            await navigator.clipboard.writeText(url);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
          aria-label={`Copy ${label} link`}
          className="flex size-10 flex-none items-center justify-center rounded-xl border"
        >
          {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
        </button>
        <a href={url} target="_blank" rel="noreferrer" aria-label={`Open ${label}`} className="flex size-10 flex-none items-center justify-center rounded-xl border">
          <ExternalLink className="size-4" />
        </a>
      </div>
    </div>
  );
}

function CodeBox({ label, code }: { label: string; code: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="mt-3 flex flex-col gap-1">
      <div className="flex items-center">
        <span className="text-xs font-medium text-muted-foreground">{label}</span>
        <button
          onClick={async () => {
            await navigator.clipboard.writeText(code);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
          className="ml-auto flex items-center gap-1 text-xs font-semibold text-primary"
        >
          {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />} {copied ? "Copied" : "Copy code"}
        </button>
      </div>
      <pre className="overflow-x-auto whitespace-pre-wrap break-all rounded-xl bg-muted p-2.5 font-mono text-[11px]">{code}</pre>
    </div>
  );
}

function TextSetting({ label, placeholder, value, onSave, multiline, url }: { label: string; placeholder: string; value: string | null; onSave: (v: string) => void; multiline?: boolean; url?: boolean }) {
  const common = {
    defaultValue: value ?? "",
    placeholder,
    // Stop the browser filling in an email or name here.
    autoComplete: "off",
    ...(url ? { type: "url", inputMode: "url" as const, name: "shop-website" } : {}),
    onBlur: (e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      if ((e.target.value.trim() || null) !== (value ?? null)) onSave(e.target.value);
    },
    className: "w-full rounded-xl border bg-background px-3 py-2",
  };
  return (
    <label className="flex flex-col gap-1">
      <span className="font-medium">{label}</span>
      {multiline ? <textarea rows={2} {...common} /> : <input {...common} />}
    </label>
  );
}

const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function BookingRules({ c, onSave }: { c: Cap; onSave: (p: Partial<Cap>) => void }) {
  const box = "h-9 rounded-lg border bg-background px-2 text-sm";
  return (
    <div className="flex flex-col gap-3 text-sm">
      <label className="flex flex-col gap-1">
        <span className="font-medium">What can they book? (comma-separated)</span>
        <input
          defaultValue={c.booking_kinds.join(", ")}
          onBlur={(e) => {
            const kinds = e.target.value.split(",").map((x) => x.trim()).filter(Boolean);
            if (kinds.length && kinds.join("|") !== c.booking_kinds.join("|")) onSave({ booking_kinds: kinds });
          }}
          placeholder="Video call, Factory visit"
          className={box}
        />
      </label>
      <div className="flex flex-wrap gap-1.5">
        {DOW.map((d, i) => {
          const on = c.booking_days.includes(i);
          return (
            <button
              key={d}
              type="button"
              onClick={() => {
                const next = on ? c.booking_days.filter((x) => x !== i) : [...c.booking_days, i];
                if (next.length) onSave({ booking_days: next });
              }}
              className={`h-8 w-11 rounded-lg border text-xs font-semibold ${on ? "border-primary bg-primary text-primary-foreground" : ""}`}
            >
              {d}
            </button>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span>Open</span>
        <input type="time" aria-label="Opens at" defaultValue={minutesToTime(c.booking_start)} onBlur={(e) => { const m = timeToMinutes(e.target.value); if (m !== null && m !== c.booking_start) onSave({ booking_start: m }); }} className={box} />
        <span>to</span>
        <input type="time" aria-label="Closes at" defaultValue={minutesToTime(Math.min(c.booking_end, 1439))} onBlur={(e) => { const m = timeToMinutes(e.target.value); if (m !== null && m !== c.booking_end) onSave({ booking_end: m }); }} className={box} />
      </div>
      <div className="grid grid-cols-3 gap-2">
        <label className="flex flex-col gap-1">
          Length (min)
          <select value={c.booking_minutes} onChange={(e) => onSave({ booking_minutes: Number(e.target.value) })} className={box}>
            {[15, 20, 30, 45, 60, 90].map((m) => <option key={m}>{m}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          Days ahead
          <select value={c.booking_ahead_days} onChange={(e) => onSave({ booking_ahead_days: Number(e.target.value) })} className={box}>
            {[7, 14, 21, 30, 60].map((m) => <option key={m}>{m}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          Notice (hours)
          <select value={c.booking_notice_hours} onChange={(e) => onSave({ booking_notice_hours: Number(e.target.value) })} className={box}>
            {[0, 1, 2, 3, 6, 12, 24, 48].map((m) => <option key={m}>{m}</option>)}
          </select>
        </label>
      </div>
      <label className="flex items-center gap-2">
        <span className="flex-none">Your time zone</span>
        <input
          defaultValue={c.booking_timezone}
          onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== c.booking_timezone) onSave({ booking_timezone: v }); }}
          placeholder="Asia/Kolkata"
          className={`${box} min-w-0 flex-1`}
        />
      </label>
    </div>
  );
}
