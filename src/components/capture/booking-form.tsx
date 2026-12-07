"use client";

import { useMemo, useState } from "react";
import { CalendarCheck2, CalendarPlus, Loader2 } from "lucide-react";
import type { SlotDay } from "@/lib/leads/booking";
import { bookingIcs } from "@/lib/leads/booking";
import { cn } from "@/lib/utils";

const field = "h-11 w-full rounded-xl border bg-background px-3 text-[15px] outline-none focus:border-primary";

export function BookingForm({ token, business, kinds, minutes, days }: { token: string; business: string; kinds: string[]; minutes: number; days: SlotDay[] }) {
  const [kind, setKind] = useState(kinds[0] ?? "Call");
  const [dayIdx, setDayIdx] = useState(0);
  const [start, setStart] = useState<string | null>(null);
  const [form, setForm] = useState({ name: "", phone: "", email: "", message: "", website: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ id: string; starts_at: string; ends_at: string } | null>(null);
  const tz = useMemo(() => Intl.DateTimeFormat().resolvedOptions().timeZone, []);
  const fmtTime = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
  const fmtDay = (iso: string) => new Date(iso).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    setForm((f) => ({ ...f, [k]: e.target.value }));
    setError(null);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!start) return setError("Please pick a time.");
    if (!form.name.trim()) return setError("Please enter your name.");
    if (!form.phone.trim() && !form.email.trim()) return setError("Please give a WhatsApp number or an email.");
    setBusy(true);
    try {
      const res = await fetch(`/api/public/booking/${token}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, kind, start }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error ?? "Something went wrong. Please try again.");
      setDone(j);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    const ics = bookingIcs({ id: done.id, title: `${kind} with ${business}`, starts_at: done.starts_at, ends_at: done.ends_at });
    return (
      <main className="mx-auto flex min-h-screen max-w-lg flex-col items-center justify-center gap-3 p-6 text-center">
        <CalendarCheck2 className="size-12 text-emerald-500" aria-hidden="true" />
        <h1 className="text-xl font-bold">You&apos;re booked</h1>
        <p>
          {kind} with {business}
          <br />
          <b>
            {fmtDay(done.starts_at)}, {fmtTime(done.starts_at)}
          </b>{" "}
          <span className="text-sm text-muted-foreground">({tz})</span>
        </p>
        <a
          href={`data:text/calendar;charset=utf-8,${encodeURIComponent(ics)}`}
          download="booking.ics"
          className="flex h-11 items-center gap-2 rounded-xl border px-4 text-sm font-semibold"
        >
          <CalendarPlus className="size-4" /> Add to my calendar
        </a>
        <p className="text-sm text-muted-foreground">We&apos;ll contact you at that time. To change it, just reply to us.</p>
      </main>
    );
  }

  const day = days[dayIdx];
  return (
    <main className="mx-auto max-w-lg p-4 pb-12 md:py-10">
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <header className="flex flex-col gap-1">
          <p className="text-xs font-semibold uppercase tracking-wide text-primary">{business}</p>
          <h1 className="text-2xl font-bold tracking-tight">Book a time with us</h1>
          <p className="text-sm text-muted-foreground">
            {minutes} minutes. Times are shown in your time zone ({tz}).
          </p>
        </header>

        {kinds.length > 1 && (
          <div className="flex flex-wrap gap-2">
            {kinds.map((k) => (
              <button key={k} type="button" onClick={() => setKind(k)} className={cn("h-10 rounded-xl border px-4 text-sm font-semibold", kind === k && "border-primary bg-primary text-primary-foreground")}>
                {k}
              </button>
            ))}
          </div>
        )}

        {days.length === 0 ? (
          <p className="rounded-xl bg-muted p-4 text-sm">No free times right now. Please contact us directly.</p>
        ) : (
          <section className="flex flex-col gap-2 rounded-2xl border bg-card p-3">
            <div className="flex gap-1.5 overflow-x-auto pb-1">
              {days.map((d, i) => (
                <button
                  key={d.date}
                  type="button"
                  onClick={() => {
                    setDayIdx(i);
                    setStart(null);
                  }}
                  className={cn("flex h-14 w-16 flex-none flex-col items-center justify-center rounded-xl border text-xs", i === dayIdx && "border-primary bg-primary text-primary-foreground")}
                >
                  {fmtDay(d.slots[0]).split(",").map((part, j) => (
                    <span key={j} className={j === 0 ? "font-semibold" : ""}>
                      {part.trim()}
                    </span>
                  ))}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4">
              {day?.slots.map((s) => (
                <button key={s} type="button" onClick={() => { setStart(s); setError(null); }} className={cn("h-10 rounded-xl border text-sm font-medium", start === s && "border-primary bg-primary text-primary-foreground")}>
                  {fmtTime(s)}
                </button>
              ))}
            </div>
          </section>
        )}

        <div className="grid gap-3">
          <label className="flex flex-col gap-1 text-sm font-medium">
            Your name
            <input autoComplete="name" value={form.name} onChange={set("name")} className={field} />
          </label>
          <label className="flex flex-col gap-1 text-sm font-medium">
            WhatsApp number (with country code)
            <input type="tel" autoComplete="tel" placeholder="+1 555 123 4567" value={form.phone} onChange={set("phone")} className={field} />
          </label>
          <label className="flex flex-col gap-1 text-sm font-medium">
            Email
            <input type="email" autoComplete="email" value={form.email} onChange={set("email")} className={field} />
          </label>
          <label className="flex flex-col gap-1 text-sm font-medium">
            What would you like to talk about? (optional)
            <textarea rows={3} value={form.message} onChange={set("message")} className="rounded-xl border bg-background p-3 text-[15px] font-normal outline-none focus:border-primary" />
          </label>
          <input tabIndex={-1} autoComplete="off" aria-hidden="true" value={form.website} onChange={set("website")} className="absolute -left-[9999px] size-px opacity-0" name="website" />
        </div>
        {error && (
          <p role="alert" className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive">
            {error}
          </p>
        )}
        <button type="submit" disabled={busy || !days.length} className="flex h-12 items-center justify-center gap-2 rounded-xl bg-primary text-base font-semibold text-primary-foreground disabled:opacity-60">
          {busy && <Loader2 className="size-4 animate-spin" />}
          {start ? `Book ${fmtDay(start)}, ${fmtTime(start)}` : "Pick a time"}
        </button>
      </form>
    </main>
  );
}
