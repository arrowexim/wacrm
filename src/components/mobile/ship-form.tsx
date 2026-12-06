"use client";

import { useState } from "react";
import { Loader2, Truck } from "lucide-react";
import { toast } from "sonner";
import { CARRIERS, trackingUrl, type CarrierCode } from "@/lib/export/tracking";
import { fetchJson } from "@/components/mobile/fetch-json";

/** Shows tracking for a shipped order, or a form to add it to a paid one. */
export function ShipBox({
  id,
  carrier,
  trackingNumber,
  onDone,
}: {
  id: string;
  carrier: string | null;
  trackingNumber: string | null;
  onDone: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [c, setC] = useState<CarrierCode>("dhl");
  const [n, setN] = useState("");
  const [busy, setBusy] = useState(false);

  if (carrier && trackingNumber) {
    const url = trackingUrl(carrier, trackingNumber);
    const label = CARRIERS[carrier as CarrierCode]?.label ?? carrier;
    return (
      <div className="flex items-center gap-2 text-[13px]">
        <Truck className="size-4 text-primary" aria-hidden="true" />
        <span className="text-muted-foreground">
          {label} · {trackingNumber}
        </span>
        {url && (
          <a href={url} target="_blank" rel="noreferrer" className="ml-auto font-semibold text-primary">
            Track
          </a>
        )}
      </div>
    );
  }

  if (!open) {
    return (
      <button onClick={() => setOpen(true)} className="flex min-h-10 items-center gap-2 text-[13px] font-semibold text-primary">
        <Truck className="size-4" aria-hidden="true" /> Add tracking
      </button>
    );
  }

  const save = async () => {
    setBusy(true);
    try {
      const r = await fetchJson<{ sent: boolean; send_error: string | null }>(`/api/export/quotations/${id}`, {
        method: "POST",
        body: JSON.stringify({ action: "ship", carrier: c, tracking_number: n }),
      });
      if (r.sent) toast.success("Shipped - tracking sent to the buyer on WhatsApp");
      else toast.warning(r.send_error ?? "Saved");
      onDone();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex gap-2">
        <label htmlFor={`carrier-${id}`} className="sr-only">Courier</label>
        <select
          id={`carrier-${id}`}
          value={c}
          onChange={(e) => setC(e.target.value as CarrierCode)}
          className="h-10 rounded-xl border bg-background px-2 text-sm"
        >
          {(Object.keys(CARRIERS) as CarrierCode[]).map((k) => (
            <option key={k} value={k}>{CARRIERS[k].label}</option>
          ))}
        </select>
        <label htmlFor={`trk-${id}`} className="sr-only">Tracking number</label>
        <input
          id={`trk-${id}`}
          value={n}
          onChange={(e) => setN(e.target.value)}
          placeholder="Tracking number"
          className="h-10 min-w-0 flex-1 rounded-xl border bg-background px-3 text-sm"
        />
      </div>
      <button
        onClick={() => void save()}
        disabled={busy || !n.trim()}
        className="flex h-10 items-center justify-center gap-2 rounded-xl bg-primary text-sm font-semibold text-primary-foreground disabled:opacity-50"
      >
        {busy && <Loader2 className="size-4 animate-spin" />} Save and send to buyer
      </button>
    </div>
  );
}
