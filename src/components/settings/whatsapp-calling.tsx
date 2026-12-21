"use client";

// Settings → WhatsApp → Calling: let buyers call the business number from
// WhatsApp, answer in OrchidBird, and see recent calls.

import { useCallback, useEffect, useState } from "react";
import { Loader2, Phone, PhoneIncoming, PhoneMissed, PhoneOutgoing } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

interface Call { id: string; direction: string; status: string; from_phone: string | null; started_at: string; duration_seconds: number | null; contacts: { name: string | null; phone: string | null } | null }
interface D { whatsapp?: boolean; needs123?: boolean; settings?: { enabled: boolean; icon: string; callback: boolean } | null; calls?: Call[] }

export function WhatsAppCallingCard() {
  const [d, setD] = useState<D | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    const r = await fetch("/api/whatsapp/calls");
    setD(await r.json().catch(() => ({})));
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load once
    void load();
  }, [load]);

  async function save(patch: Partial<NonNullable<D["settings"]>>) {
    const cur = d?.settings ?? { enabled: false, icon: "DEFAULT", callback: true };
    setBusy(true);
    const r = await fetch("/api/whatsapp/calls", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...cur, ...patch }) });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) return toast.error(j.error || "Could not change it.");
    toast.success("Saved.");
    await load();
  }

  if (!d?.whatsapp) return null;
  const s = d.settings;
  const toggles: [keyof NonNullable<D["settings"]>, string, string, boolean][] = [
    ["enabled", "Take WhatsApp calls", "Buyers can call your WhatsApp Business number; it rings in OrchidBird.", !!s?.enabled],
    ["icon", "Show the call button to buyers", "The phone icon next to your name in WhatsApp.", s?.icon !== "DISABLE_ALL"],
    ["callback", "Let buyers allow call-backs", "Buyers can give you permission to call them back.", s?.callback !== false],
  ];
  return (
    <Card id="calling" className="scroll-mt-24">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-foreground"><Phone className="size-5 text-emerald-600" />WhatsApp calling</CardTitle>
        <CardDescription>Talk to buyers on a WhatsApp voice call, answered right in OrchidBird with your computer&apos;s microphone. Free for calls buyers start.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4 text-sm">
        {d.needs123 && <p className="m-0 rounded-xl border border-amber-300 bg-amber-50 p-3 text-amber-900">Run migration 123 in Supabase to log calls and ring the inbox.</p>}
        {s === null || s === undefined ? (
          <p className="m-0 text-muted-foreground">Meta has not turned calling on for this number yet. It needs a Meta app subscribed to the <b>calls</b> webhook field and a number that can send business-initiated messages. You can still try switching it on:</p>
        ) : null}
        <div className="grid gap-2">
          {toggles.map(([k, label, help, on]) => (
            <button key={k} type="button" disabled={busy || (k !== "enabled" && !s?.enabled)} aria-pressed={on}
              onClick={() => void save(k === "icon" ? { icon: on ? "DISABLE_ALL" : "DEFAULT" } : { [k]: !on })}
              className="flex items-start gap-3 rounded-xl border p-3 text-left hover:bg-muted/50 disabled:opacity-50">
              <span className={`relative mt-0.5 h-5 w-9 flex-none rounded-full transition ${on ? "bg-emerald-600" : "bg-zinc-300"}`}><span className={`absolute top-0.5 size-4 rounded-full bg-white shadow transition-all ${on ? "left-[18px]" : "left-0.5"}`} /></span>
              <span><span className="block font-medium">{label}</span><span className="block text-xs text-muted-foreground">{help}</span></span>
            </button>
          ))}
        </div>
        {busy && <Loader2 className="size-4 animate-spin" />}
        <div className="rounded-2xl border bg-muted/30 p-3 text-xs text-muted-foreground">
          <b className="text-foreground">How it works:</b> when a buyer calls, a card rings at the bottom right of OrchidBird for everyone in the team. Press Answer and allow the microphone. To call a buyer, open their chat → Call. Buyers must allow calls first: use Call → Ask permission.
        </div>
        {!!d.calls?.length && (
          <div>
            <div className="mb-2 text-xs font-medium text-muted-foreground">Recent calls</div>
            <ul className="m-0 flex list-none flex-col divide-y rounded-xl border p-0">
              {d.calls.slice(0, 10).map((c) => {
                const Icon = c.status === "missed" || c.status === "rejected" ? PhoneMissed : c.direction === "inbound" ? PhoneIncoming : PhoneOutgoing;
                return (
                  <li key={c.id} className="flex items-center gap-3 px-3 py-2">
                    <Icon className={`size-4 ${c.status === "missed" ? "text-red-600" : "text-muted-foreground"}`} />
                    <span className="min-w-0 flex-1 truncate">{c.contacts?.name ?? c.contacts?.phone ?? c.from_phone ?? "Buyer"}</span>
                    <span className="text-xs text-muted-foreground">{c.status}{c.duration_seconds ? ` · ${Math.floor(c.duration_seconds / 60)}:${String(c.duration_seconds % 60).padStart(2, "0")}` : ""}</span>
                    <span className="text-xs text-muted-foreground">{new Date(c.started_at).toLocaleString()}</span>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
