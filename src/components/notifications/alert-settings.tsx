"use client";

import { useCallback, useEffect, useState } from "react";
import { BellRing, Loader2, Moon, Send, Smartphone, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { minutesToTime, timeToMinutes, type AlertPrefs } from "@/lib/notifications/alert-rules";
import { inSelloraApp, phonePermission, phonePushSupported, startPhonePush } from "@/lib/notifications/native-push";

interface Kind { id: string; label: string; hint: string; forRole: boolean }
interface Device { id: string; platform: string; label: string | null; last_seen_at: string }
interface Data { prefs: AlertPrefs; kinds: Kind[]; devices: Device[]; push_ready: boolean }

export function AlertSettings({ className }: { className?: string }) {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [phone, setPhone] = useState<"granted" | "denied" | "prompt" | "unsupported">("unsupported");

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/notifications/prefs", { cache: "no-store" });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error ?? "Could not load alert settings");
      setData(j);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
    void phonePermission().then(setPhone);
  }, [load]);

  const save = async (prefs: AlertPrefs) => {
    setData((d) => (d ? { ...d, prefs } : d));
    setSaving(true);
    try {
      const tz = prefs.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone;
      const res = await fetch("/api/notifications/prefs", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...prefs, timezone: tz }),
      });
      if (!res.ok) throw new Error((await res.json()).error ?? "Not saved");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
      void load();
    } finally {
      setSaving(false);
    }
  };

  const toggleIn = (list: string[], id: string, on: boolean) => (on ? list.filter((k) => k !== id) : [...new Set([...list, id])]);

  const turnOnPhone = async () => {
    const r = await startPhonePush({ ask: true });
    setPhone(await phonePermission());
    if (r === "on") {
      toast.success("Alerts are on for this phone");
      setTimeout(() => void load(), 1500);
    } else if (r === "denied") toast.error("Notifications are blocked. Allow them for OrchidBird in your phone's Settings → Apps → OrchidBird → Notifications.");
    else toast.error("Could not turn on alerts on this phone");
  };

  const removeDevice = async (id: string) => {
    await fetch("/api/push/devices", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) });
    void load();
  };

  const test = async () => {
    setTesting(true);
    try {
      const res = await fetch("/api/notifications/test", { method: "POST" });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error ?? "Test failed");
      if (j.pushed) toast.success(`Test alert sent to ${j.pushed} phone${j.pushed > 1 ? "s" : ""} and your bell`);
      else if (j.people) toast.success(j.error ? `In your bell. Phone: ${j.error}` : "Test alert is in your bell (no phone set up yet)");
      else toast.error("Nothing was sent");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setTesting(false);
    }
  };

  if (error) return <p className={cn("text-sm text-destructive", className)}>{error}</p>;
  if (!data) return <Loader2 className={cn("mx-auto size-5 animate-spin text-muted-foreground", className)} />;
  const p = data.prefs;
  const app = inSelloraApp();
  const canPush = phonePushSupported();

  return (
    <section id="alerts" className={cn("flex scroll-mt-20 flex-col gap-4", className)}>
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold">Alert settings</h2>
          <p className="text-sm text-muted-foreground">What reaches your bell and your phone. Only for you.</p>
        </div>
        {saving && <Loader2 className="size-4 animate-spin text-muted-foreground" />}
      </div>

      {/* Phones */}
      <div className="rounded-2xl border bg-card p-4">
        <div className="flex items-center gap-2 font-semibold">
          <Smartphone className="size-4" /> Phone alerts
          <Switch className="ml-auto" checked={p.push_enabled} onCheckedChange={(v: boolean) => void save({ ...p, push_enabled: v })} aria-label="Phone alerts" />
        </div>
        {!data.push_ready && (
          <p className="mt-2 rounded-lg bg-amber-500/10 p-2 text-xs text-amber-700 dark:text-amber-400">
            Phone alerts are not switched on for this OrchidBird server yet. Alerts still arrive in the bell.
          </p>
        )}
        {canPush && phone !== "granted" && (
          <button onClick={() => void turnOnPhone()} className="mt-3 flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-primary text-sm font-semibold text-primary-foreground">
            <BellRing className="size-4" /> Turn on alerts on this phone
          </button>
        )}
        {app && !canPush && (
          <p className="mt-2 text-xs text-muted-foreground">Install the latest OrchidBird app to get alerts on this phone.</p>
        )}
        {!app && (
          <p className="mt-2 text-xs text-muted-foreground">Open the OrchidBird Android app on your phone and turn alerts on there.</p>
        )}
        {data.devices.length > 0 && (
          <ul className="mt-3 flex flex-col gap-1.5">
            {data.devices.map((d) => (
              <li key={d.id} className="flex items-center gap-2 text-sm">
                <Smartphone className="size-3.5 text-muted-foreground" />
                <span className="truncate">{d.label ?? "Phone"}</span>
                <span className="text-xs text-muted-foreground">· seen {new Date(d.last_seen_at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</span>
                <button onClick={() => void removeDevice(d.id)} aria-label="Remove phone" className="ml-auto text-muted-foreground hover:text-destructive">
                  <Trash2 className="size-3.5" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Kinds */}
      <div className="rounded-2xl border bg-card">
        <div className="grid grid-cols-[1fr_auto_auto] items-center gap-x-4 border-b px-4 py-2 text-xs font-semibold text-muted-foreground">
          <span>Alert</span>
          <span className="w-10 text-center">Bell</span>
          <span className="w-10 text-center">Phone</span>
        </div>
        {data.kinds.map((k) => {
          const bell = !p.muted_kinds.includes(k.id);
          const push = bell && !p.silent_kinds.includes(k.id);
          return (
            <div key={k.id} className={cn("grid grid-cols-[1fr_auto_auto] items-center gap-x-4 px-4 py-2.5", !k.forRole && "opacity-50")}>
              <div className="min-w-0">
                <div className="text-sm font-medium">{k.label}</div>
                <div className="truncate text-xs text-muted-foreground">{k.forRole ? k.hint : "Only for owners and admins"}</div>
              </div>
              <div className="flex w-10 justify-center">
                <Switch disabled={!k.forRole} checked={k.forRole && bell} onCheckedChange={(v: boolean) => void save({ ...p, muted_kinds: toggleIn(p.muted_kinds, k.id, v) })} aria-label={`${k.label} in bell`} />
              </div>
              <div className="flex w-10 justify-center">
                <Switch disabled={!k.forRole || !bell || !p.push_enabled} checked={k.forRole && push && p.push_enabled} onCheckedChange={(v: boolean) => void save({ ...p, silent_kinds: toggleIn(p.silent_kinds, k.id, v) })} aria-label={`${k.label} on phone`} />
              </div>
            </div>
          );
        })}
      </div>

      {/* Quiet hours */}
      <div className="rounded-2xl border bg-card p-4">
        <div className="flex items-center gap-2 font-semibold">
          <Moon className="size-4" /> Quiet hours
          <Switch className="ml-auto" checked={p.quiet_enabled} onCheckedChange={(v: boolean) => void save({ ...p, quiet_enabled: v, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone })} aria-label="Quiet hours" />
        </div>
        <p className="mt-1 text-xs text-muted-foreground">Your phone stays silent; alerts wait in the bell.</p>
        {p.quiet_enabled && (
          <div className="mt-3 flex flex-col gap-3">
            <div className="flex items-center gap-2 text-sm">
              <label htmlFor="q-from">From</label>
              <input id="q-from" type="time" value={minutesToTime(p.quiet_start)} onChange={(e) => { const m = timeToMinutes(e.target.value); if (m !== null) void save({ ...p, quiet_start: m }); }} className="h-9 rounded-lg border bg-background px-2" />
              <label htmlFor="q-to">to</label>
              <input id="q-to" type="time" value={minutesToTime(p.quiet_end)} onChange={(e) => { const m = timeToMinutes(e.target.value); if (m !== null) void save({ ...p, quiet_end: m }); }} className="h-9 rounded-lg border bg-background px-2" />
            </div>
            <label className="flex items-center gap-2 text-sm">
              <Switch checked={p.quiet_allow_urgent} onCheckedChange={(v: boolean) => void save({ ...p, quiet_allow_urgent: v })} />
              Still ring for urgent alerts (paid orders, buyers who need you)
            </label>
            <p className="text-xs text-muted-foreground">Time zone: {p.timezone}</p>
          </div>
        )}
      </div>

      <button onClick={() => void test()} disabled={testing} className="flex h-10 items-center justify-center gap-2 rounded-xl border text-sm font-semibold">
        {testing ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />} Send me a test alert
      </button>
    </section>
  );
}
