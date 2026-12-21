"use client";

// Send a WhatsApp form in a chat: the buyer taps the button, fills it in
// inside WhatsApp, and the answers come back into this chat.

import Link from "next/link";
import { useEffect, useState } from "react";
import { ClipboardList, Loader2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { InteractiveFormPayload } from "@/lib/whatsapp/interactive";

interface Form { id: string; name: string; title: string; intro: string | null; cta: string; meta_flow_id: string | null; status: string }

export function FormPicker({ open, onOpenChange, onSend }: { open: boolean; onOpenChange: (v: boolean) => void; onSend: (p: InteractiveFormPayload) => void }) {
  const [forms, setForms] = useState<Form[] | null>(null);
  const [pick, setPick] = useState<string | null>(null);
  const [body, setBody] = useState("");

  useEffect(() => {
    if (!open) return;
    fetch("/api/whatsapp/forms").then((r) => r.json()).then((d) => {
      const live = ((d.forms ?? []) as Form[]).filter((f) => f.status === "published" && f.meta_flow_id);
      setForms(live);
      if (live[0]) { setPick(live[0].id); setBody(live[0].intro || `Please fill in this short form: ${live[0].title}`); }
    }).catch(() => setForms([]));
  }, [open]);

  const f = forms?.find((x) => x.id === pick) ?? null;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><ClipboardList className="h-5 w-5 text-primary" />Send a form</DialogTitle>
          <DialogDescription>The buyer fills it in inside WhatsApp. Their answers appear in this chat and in Settings → WhatsApp → Forms.</DialogDescription>
        </DialogHeader>
        {!forms ? <Loader2 className="h-5 w-5 animate-spin" /> : forms.length === 0 ? (
          <div className="flex flex-col items-start gap-3 text-sm">
            <p className="m-0 text-muted-foreground">No published forms yet. Make one in a minute: quote request, booking, feedback or delivery details.</p>
            <Link href="/settings?tab=whatsapp#forms" className="inline-flex h-10 items-center rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 font-semibold text-white">Make a form</Link>
          </div>
        ) : (
          <div className="flex flex-col gap-3 text-sm">
            <div className="flex flex-col gap-1.5">
              {forms.map((x) => (
                <button key={x.id} type="button" onClick={() => { setPick(x.id); setBody(x.intro || `Please fill in this short form: ${x.title}`); }} aria-pressed={pick === x.id}
                  className={cn("flex items-center gap-2 rounded-xl border px-3 py-2 text-left", pick === x.id ? "border-primary bg-primary/5" : "hover:bg-muted")}>
                  <ClipboardList className="h-4 w-4 text-muted-foreground" /><span className="flex-1 font-medium">{x.name}</span><span className="text-xs text-muted-foreground">button: {x.cta}</span>
                </button>
              ))}
            </div>
            <label className="flex flex-col gap-1 text-xs font-medium">Message
              <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={2} maxLength={1024} className="rounded-xl border bg-background p-2 text-sm" />
            </label>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
              <Button disabled={!f || !body.trim()} onClick={() => { if (!f) return; onSend({ kind: "form", body: body.trim(), form_id: f.id, flow_id: f.meta_flow_id!, cta: f.cta, title: f.title }); onOpenChange(false); }}>Send form</Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
