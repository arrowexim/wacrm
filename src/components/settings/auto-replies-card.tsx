"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Ban, Clock, Hand, Loader2, Moon } from "lucide-react";

import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { AUTO_REPLY_LIMIT, DEFAULT_AUTO_REPLIES, type AutoReplySettings } from "@/lib/inbox/auto-replies";

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function zones(): string[] {
  try {
    const list = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.("timeZone");
    if (list?.length) return list;
  } catch {
    // older browsers
  }
  return ["Asia/Kolkata", "Asia/Dubai", "Europe/London", "America/New_York", "America/Los_Angeles", "UTC"];
}

function Switch({ on, onChange, disabled, label }: { on: boolean; onChange: (v: boolean) => void; disabled?: boolean; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className={cn("relative h-6 w-11 shrink-0 rounded-full transition disabled:opacity-50", on ? "bg-primary" : "bg-muted-foreground/30")}
    >
      <span className={cn("absolute top-0.5 size-5 rounded-full bg-white shadow transition-all", on ? "left-[22px]" : "left-0.5")} />
    </button>
  );
}

function Message({ value, onChange, disabled, label }: { value: string; onChange: (v: string) => void; disabled?: boolean; label: string }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-medium text-muted-foreground">{label}</span>
      <textarea
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
        rows={2}
        maxLength={AUTO_REPLY_LIMIT}
        className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm disabled:opacity-60"
      />
    </label>
  );
}

/** Welcome message, business hours + away message, and STOP / START. */
export function AutoRepliesCard() {
  const { canEditSettings } = useAuth();
  const [s, setS] = useState<AutoReplySettings | null>(null);
  const [saved, setSaved] = useState("");
  const [meta, setMeta] = useState<{ openNow: boolean; optedOut: number; needs124: boolean }>({ openNow: false, optedOut: 0, needs124: false });
  const [saving, setSaving] = useState(false);
  const [zoneList] = useState(zones);

  useEffect(() => {
    let off = false;
    fetch("/api/inbox/auto-replies")
      .then((r) => r.json())
      .then((j: { settings?: AutoReplySettings; openNow?: boolean; optedOut?: number; needs124?: boolean }) => {
        if (off) return;
        const v = j.settings ?? DEFAULT_AUTO_REPLIES;
        setS(v);
        setSaved(JSON.stringify(v));
        setMeta({ openNow: !!j.openNow, optedOut: j.optedOut ?? 0, needs124: !!j.needs124 });
      })
      .catch(() => !off && setS(DEFAULT_AUTO_REPLIES));
    return () => {
      off = true;
    };
  }, []);

  if (!s) {
    return (
      <Card className="mt-6">
        <CardContent className="p-6">
          <Loader2 className="size-5 animate-spin text-muted-foreground" />
        </CardContent>
      </Card>
    );
  }

  const disabled = !canEditSettings || saving;
  const set = (patch: Partial<AutoReplySettings>) => setS({ ...s, ...patch });
  const setDay = (i: number, v: AutoReplySettings["hours"][number]) => set({ hours: s.hours.map((h, j) => (j === i ? v : h)) });
  const dirty = JSON.stringify(s) !== saved;

  async function save() {
    setSaving(true);
    const r = await fetch("/api/inbox/auto-replies", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(s) });
    const j = (await r.json().catch(() => ({}))) as { settings?: AutoReplySettings; openNow?: boolean; error?: string };
    setSaving(false);
    if (!r.ok || !j.settings) return toast.error(j.error ?? "Could not save.");
    setS(j.settings);
    setSaved(JSON.stringify(j.settings));
    setMeta((m) => ({ ...m, openNow: !!j.openNow }));
    toast.success("Automatic replies saved.");
  }

  return (
    <Card className="mt-6">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-foreground">
          <Hand className="size-4 text-primary" />
          Automatic replies
        </CardTitle>
        <CardDescription className="text-muted-foreground">
          Simple replies that go out on WhatsApp by themselves. No flow or automation to build.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {meta.needs124 && (
          <p className="rounded-xl bg-amber-500/10 p-3 text-sm text-amber-600">These need migration 124. Ask your admin to run it, then come back.</p>
        )}

        {/* Welcome */}
        <section className="space-y-3">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h3 className="text-sm font-semibold">Welcome message</h3>
              <p className="text-xs text-muted-foreground">Sent once, the first time a new buyer messages you.</p>
            </div>
            <Switch label="Welcome message" on={s.welcome_enabled} onChange={(v) => set({ welcome_enabled: v })} disabled={disabled} />
          </div>
          {s.welcome_enabled && <Message label="Message" value={s.welcome_text} onChange={(v) => set({ welcome_text: v })} disabled={disabled} />}
        </section>

        {/* Away */}
        <section className="space-y-3 border-t pt-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h3 className="flex items-center gap-2 text-sm font-semibold">
                <Moon className="size-4" /> Business hours and away message
              </h3>
              <p className="text-xs text-muted-foreground">
                When a buyer writes while you&apos;re closed, they get this reply. At most once every 12 hours per chat.
              </p>
            </div>
            <Switch label="Away message" on={s.away_enabled} onChange={(v) => set({ away_enabled: v })} disabled={disabled} />
          </div>
          {s.away_enabled && (
            <>
              <Message label="Away message" value={s.away_text} onChange={(v) => set({ away_text: v })} disabled={disabled} />
              <label className="block max-w-xs">
                <span className="mb-1 block text-xs font-medium text-muted-foreground">Time zone</span>
                <select value={s.timezone} onChange={(e) => set({ timezone: e.target.value })} disabled={disabled} className="h-10 w-full rounded-xl border border-border bg-background px-3 text-sm">
                  {zoneList.map((z) => (
                    <option key={z} value={z}>{z}</option>
                  ))}
                </select>
              </label>
              <div className="overflow-hidden rounded-xl border">
                {DAYS.map((day, i) => {
                  const h = s.hours[i];
                  return (
                    <div key={day} className="flex flex-wrap items-center gap-3 border-b px-3 py-2 text-sm last:border-b-0">
                      <span className="w-24 font-medium">{day}</span>
                      <Switch label={`${day} open`} on={!!h} onChange={(v) => setDay(i, v ? { open: "09:00", close: "18:00" } : null)} disabled={disabled} />
                      {h ? (
                        <span className="flex items-center gap-2">
                          <input type="time" value={h.open} onChange={(e) => setDay(i, { ...h, open: e.target.value })} disabled={disabled} className="h-9 rounded-lg border bg-background px-2" />
                          <span className="text-muted-foreground">to</span>
                          <input type="time" value={h.close} onChange={(e) => setDay(i, { ...h, close: e.target.value })} disabled={disabled} className="h-9 rounded-lg border bg-background px-2" />
                        </span>
                      ) : (
                        <span className="text-muted-foreground">Closed</span>
                      )}
                    </div>
                  );
                })}
              </div>
              <p className={cn("flex items-center gap-1.5 text-xs", meta.openNow ? "text-emerald-600" : "text-amber-600")}>
                <Clock className="size-3.5" />
                {meta.openNow ? "You're open right now (as saved)." : "You're closed right now (as saved). Buyers get the away message."}
              </p>
            </>
          )}
        </section>

        {/* STOP */}
        <section className="space-y-3 border-t pt-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h3 className="flex items-center gap-2 text-sm font-semibold">
                <Ban className="size-4" /> STOP to unsubscribe
              </h3>
              <p className="text-xs text-muted-foreground">
                A buyer who sends STOP (or UNSUBSCRIBE) gets no more broadcasts until they send START. Keeps your number&apos;s quality high.
                {meta.optedOut > 0 && ` ${meta.optedOut} ${meta.optedOut === 1 ? "buyer has" : "buyers have"} unsubscribed.`}
              </p>
            </div>
            <Switch label="STOP to unsubscribe" on={s.stop_enabled} onChange={(v) => set({ stop_enabled: v })} disabled={disabled} />
          </div>
          {s.stop_enabled && (
            <div className="grid gap-3 sm:grid-cols-2">
              <Message label="Reply to STOP" value={s.stop_reply} onChange={(v) => set({ stop_reply: v })} disabled={disabled} />
              <Message label="Reply to START" value={s.start_reply} onChange={(v) => set({ start_reply: v })} disabled={disabled} />
            </div>
          )}
        </section>

        {canEditSettings ? (
          <Button onClick={() => void save()} disabled={saving || !dirty || meta.needs124}>
            {saving ? <Loader2 className="size-4 animate-spin" /> : null}
            {saving ? "Saving…" : "Save automatic replies"}
          </Button>
        ) : (
          <p className="text-xs text-muted-foreground">Only admins can change these.</p>
        )}
      </CardContent>
    </Card>
  );
}
