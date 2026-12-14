"use client";

import { useCallback, useEffect, useState } from "react";
import { CalendarDays, Check, Code2, Copy, ExternalLink, Gift, Loader2, MessageCircle, RefreshCw, ShoppingCart } from "lucide-react";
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

  return (
    <div className="flex flex-col gap-3">
      <section className="flex flex-col gap-3 rounded-2xl border bg-card p-4">
        <div className="flex items-center gap-2">
          <h2 className="font-semibold">Your lead pages</h2>
          <label className="ml-auto flex items-center gap-2 text-sm">
            <Switch checked={c.enabled} disabled={busy} onCheckedChange={(v: boolean) => void patch({ enabled: v }, v ? "Pages are live" : "Pages are off")} />
            {c.enabled ? "Live" : "Off"}
          </label>
        </div>
        <LinkRow label="Enquiry form" url={d.links.form} />
        <label className="flex items-center gap-2 text-sm">
          <Switch checked={c.quote_enabled} disabled={busy} onCheckedChange={(v: boolean) => void patch({ quote_enabled: v })} />
          Get-a-quote page (buyers pick products and see prices)
        </label>
        {c.quote_enabled && <LinkRow label="Get-a-quote page" url={d.links.quote} />}
        <p className="text-xs text-muted-foreground">
          Share these links anywhere: Instagram bio, WhatsApp status, email signature, ads. Leads arrive here with the source &quot;Website form&quot; or
          &quot;Get-a-quote page&quot;.
        </p>
      </section>

      <details className="rounded-2xl border bg-card p-4">
        <summary className="flex cursor-pointer items-center gap-2 font-semibold">
          <Code2 className="size-4" /> Put it on your website
        </summary>
        <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-sm text-muted-foreground">
          <li>Copy the code below.</li>
          <li>
            <b>Wix:</b> Add → Embed code → Embed HTML, paste, and size the box. <b>Shopify:</b> add a Custom Liquid section and paste. <b>WordPress:</b> add a
            Custom HTML block and paste.
          </li>
          <li>Publish your site. You can also just link a button to the page address.</li>
        </ol>
        <CodeBox label="Enquiry form" code={embed} />
        {c.quote_enabled && <CodeBox label="Get-a-quote page" code={embedQuote} />}
      </details>

      <section className="flex flex-col gap-3 rounded-2xl border bg-card p-4">
        <div className="flex items-center gap-2">
          <MessageCircle className="size-4 text-primary" />
          <h2 className="font-semibold">Instant first reply on WhatsApp</h2>
          <Switch className="ml-auto" checked={c.reply_enabled} disabled={busy || !d.templates.length} onCheckedChange={(v: boolean) => void patch({ reply_enabled: v }, v ? "Instant reply is on" : "Instant reply is off")} />
        </div>
        <p className="text-sm text-muted-foreground">
          When someone sends the form or a quote request with a WhatsApp number, OrchidBird sends them your message within a minute. WhatsApp only allows an
          approved template for a first message. If it has {"{{1}}"}, the buyer&apos;s first name goes there. When they reply, your AI agent takes over the
          chat.
        </p>
        {d.templates.length ? (
          <label className="flex flex-col gap-1 text-sm">
            <span className="font-medium">Template to send</span>
            <select
              value={c.reply_template ?? ""}
              disabled={busy}
              onChange={(e) => void patch({ reply_template: e.target.value })}
              className="h-10 rounded-xl border bg-background px-3"
            >
              <option value="" disabled>
                Choose an approved template
              </option>
              {d.templates.map((t) => (
                <option key={`${t.name}|${t.language}`} value={t.name}>
                  {t.name} ({t.language})
                </option>
              ))}
            </select>
            {c.reply_template && (
              <span className="rounded-xl bg-muted p-2.5 text-xs text-muted-foreground">
                {d.templates.find((t) => t.name === c.reply_template)?.body}
              </span>
            )}
          </label>
        ) : (
          <p className="rounded-xl bg-amber-500/10 p-2.5 text-xs text-amber-700 dark:text-amber-400">
            You have no approved WhatsApp template yet. Make one in Settings → Templates (for example: &quot;Hi {"{{1}}"}, thanks for contacting us! Here is our
            price list… Reply here with any question.&quot;) and wait for WhatsApp to approve it.
          </p>
        )}
      </section>

      <section className="flex flex-col gap-3 rounded-2xl border bg-card p-4">
        <div className="flex items-center gap-2">
          <CalendarDays className="size-4 text-primary" />
          <h2 className="font-semibold">Bookings</h2>
          <Switch className="ml-auto" checked={c.booking_enabled} disabled={busy} onCheckedChange={(v: boolean) => void patch({ booking_enabled: v }, v ? "Booking page is live" : "Booking page is off")} />
        </div>
        <p className="text-sm text-muted-foreground">
          Buyers book a video call or a visit in your open hours. You get an alert, a task at that time and a reminder about an hour before. The buyer can add it to
          their calendar.
        </p>
        {c.booking_enabled && (
          <>
            <LinkRow label="Booking page" url={d.links.booking} />
            <BookingRules c={c} onSave={(p) => void patch(p)} />
          </>
        )}
      </section>

      <section className="flex flex-col gap-3 rounded-2xl border bg-card p-4">
        <div className="flex items-center gap-2">
          <ShoppingCart className="size-4 text-primary" />
          <h2 className="font-semibold">Cart recovery</h2>
          <Switch className="ml-auto" checked={c.cart_enabled} disabled={busy} onCheckedChange={(v: boolean) => void patch({ cart_enabled: v }, v ? "Cart recovery is on" : "Cart recovery is off")} />
        </div>
        <p className="text-sm text-muted-foreground">
          When someone leaves a cart at checkout on your connected store (Wix), OrchidBird makes a hot lead with what they picked and sends one WhatsApp
          reminder. In the template, {"{{1}}"} is their first name and {"{{2}}"} the link back to their checkout. If they pay later, the lead is marked won.
        </p>
        {c.cart_enabled && (
          <div className="flex flex-col gap-2 text-sm">
            {d.templates.length ? (
              <label className="flex flex-col gap-1">
                <span className="font-medium">Reminder template</span>
                <select value={c.cart_template ?? ""} disabled={busy} onChange={(e) => void patch({ cart_template: e.target.value })} className="h-10 rounded-xl border bg-background px-3">
                  <option value="">No reminder (only make the lead)</option>
                  {d.templates.map((t) => (
                    <option key={`c-${t.name}|${t.language}`} value={t.name}>
                      {t.name} ({t.language})
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <p className="rounded-xl bg-amber-500/10 p-2.5 text-xs text-amber-700 dark:text-amber-400">
                Leads are made for every cart. To also send a reminder, make a template in Settings → Templates, e.g. &quot;Hi {"{{1}}"}, you left something in your
                cart. Finish your order here: {"{{2}}"}&quot;.
              </p>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <span>Wait</span>
              <select value={c.cart_delay_hours} onChange={(e) => void patch({ cart_delay_hours: Number(e.target.value) })} className="h-9 rounded-lg border bg-background px-2">
                {[0, 1, 2, 3, 6, 12, 24].map((h) => (
                  <option key={h} value={h}>
                    {h === 0 ? "no wait" : `${h} hour${h > 1 ? "s" : ""}`}
                  </option>
                ))}
              </select>
              <span>before reminding. Phones without a country code get +</span>
              <input
                defaultValue={c.cart_default_dial}
                aria-label="Default country code"
                inputMode="numeric"
                onBlur={(e) => { const v = e.target.value.replace(/\D/g, ""); if (v && v !== c.cart_default_dial) void patch({ cart_default_dial: v }); }}
                className="h-9 w-14 rounded-lg border bg-background px-2"
              />
            </div>
          </div>
        )}
      </section>

      <SocialPagesCard />

      <section className="flex flex-col gap-3 rounded-2xl border bg-card p-4">
        <div className="flex items-center gap-2">
          <Gift className="size-4 text-primary" />
          <h2 className="font-semibold">Referrals</h2>
        </div>
        <p className="text-sm text-muted-foreground">
          Give a happy buyer their own link from their lead page (Referral link). Friends who come through it are marked &quot;Referral from …&quot;, and when one buys
          you&apos;re told to give the reward.
        </p>
        <TextSetting label="Reward you give" placeholder="5% off your next order" value={c.referral_reward} onSave={(v) => void patch({ referral_reward: v })} />
      </section>

      <details className="rounded-2xl border bg-card p-4">
        <summary className="cursor-pointer font-semibold">Words on the pages</summary>
        <div className="mt-3 flex flex-col gap-3 text-sm">
          <TextSetting label="Form title" placeholder={`Contact ${d.business ?? "us"}`} value={c.title} onSave={(v) => void patch({ title: v })} />
          <TextSetting label="Text under the title" placeholder="Tell us what you need. We usually reply within a few minutes on WhatsApp." value={c.intro} onSave={(v) => void patch({ intro: v })} multiline />
          <TextSetting label="Thank-you message" placeholder="Thank you! We have your message and will reply shortly." value={c.thank_you} onSave={(v) => void patch({ thank_you: v })} />
          <label className="flex items-center gap-2">
            <Switch checked={c.ask_company} onCheckedChange={(v: boolean) => void patch({ ask_company: v })} /> Ask for company name
          </label>
          <label className="flex items-center gap-2">
            <Switch checked={c.ask_country} onCheckedChange={(v: boolean) => void patch({ ask_country: v })} /> Ask for country
          </label>
          <label className="flex items-center gap-2">
            <span className="w-32 flex-none">Quote currency</span>
            <select value={c.quote_currency} onChange={(e) => void patch({ quote_currency: e.target.value })} className="h-9 rounded-lg border bg-background px-2">
              {["USD", "EUR", "GBP", "INR", "AED", "AUD", "CAD", "NGN", "ZAR"].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
          <button disabled={busy} onClick={() => run(() => call("POST"), "New links made. Update them on your website.")} className="flex h-9 items-center justify-center gap-1.5 self-start rounded-xl border px-3 text-xs font-semibold">
            <RefreshCw className="size-3.5" /> Make new links (old ones stop working)
          </button>
        </div>
      </details>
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

function TextSetting({ label, placeholder, value, onSave, multiline }: { label: string; placeholder: string; value: string | null; onSave: (v: string) => void; multiline?: boolean }) {
  const common = {
    defaultValue: value ?? "",
    placeholder,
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
