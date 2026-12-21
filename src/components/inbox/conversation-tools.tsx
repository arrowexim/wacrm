"use client";

// Chat header tools, like WATI's team inbox: snooze a chat until later,
// and the contact's internal notes (shared with the side panel; never sent to WhatsApp).

import { useCallback, useEffect, useState } from "react";
import { AlarmClock, Loader2, Phone, StickyNote, Trash2 } from "lucide-react";
import { useCalls } from "@/components/calls/call-dock";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

function at(hoursFromNow: number) {
  return new Date(Date.now() + hoursFromNow * 3_600_000);
}
function tomorrowAt(hour: number, days = 1) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  d.setHours(hour, 0, 0, 0);
  return d;
}
function nextMonday() {
  const d = new Date();
  const add = ((8 - d.getDay()) % 7) || 7;
  d.setDate(d.getDate() + add);
  d.setHours(9, 0, 0, 0);
  return d;
}
const short = (iso: string) => new Date(iso).toLocaleString(undefined, { weekday: "short", hour: "2-digit", minute: "2-digit", day: "numeric", month: "short" });

export function SnoozeMenu({ conversationId, snoozedUntil, onChange }: { conversationId: string; snoozedUntil?: string | null; onChange?: (until: string | null) => void }) {
  const [until, setUntil] = useState<string | null>(snoozedUntil ?? null);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- follow the selected chat
  useEffect(() => setUntil(snoozedUntil ?? null), [conversationId, snoozedUntil]);
  const [now] = useState(() => Date.now());
  const active = !!until && new Date(until).getTime() > now;

  async function set(d: Date | null) {
    const iso = d ? d.toISOString() : null;
    const { error } = await createClient().from("conversations").update({ snoozed_until: iso }).eq("id", conversationId);
    if (error) return toast.error(/snoozed_until/.test(error.message) ? "Snooze needs migration 122." : "Could not snooze.");
    setUntil(iso);
    onChange?.(iso);
    toast.success(iso ? `Snoozed until ${short(iso)}. It comes back sooner if the buyer writes.` : "Snooze removed.");
  }

  const options: [string, () => Date][] = [
    ["1 hour", () => at(1)],
    ["3 hours", () => at(3)],
    ["Tomorrow 9 am", () => tomorrowAt(9)],
    ["In 2 days", () => tomorrowAt(9, 2)],
    ["Next Monday 9 am", nextMonday],
  ];
  return (
    <DropdownMenu>
      <DropdownMenuTrigger title={active ? `Snoozed until ${short(until!)}` : "Snooze"} aria-label="Snooze this chat"
        className={cn("inline-flex h-7 items-center justify-center gap-1 rounded-md px-2 text-xs hover:bg-muted", active ? "text-amber-600" : "text-muted-foreground")}>
        <AlarmClock className="h-3.5 w-3.5" />
        <span className="hidden lg:inline">{active ? short(until!) : "Snooze"}</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="border-border bg-popover">
        {options.map(([label, when]) => (
          <DropdownMenuItem key={label} onClick={() => void set(when())} className="text-sm">{label}</DropdownMenuItem>
        ))}
        {active && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => void set(null)} className="text-sm">Wake it now</DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

interface Note { id: string; note_text: string; created_at: string; user_id: string | null }

/** Fired when a contact's notes change, so the chat header and the side panel stay in step. */
export const NOTES_CHANGED = "orchidbird:contact-notes-changed";
export function announceNotesChanged(contactId: string) {
  window.dispatchEvent(new CustomEvent(NOTES_CHANGED, { detail: contactId }));
}

/** The contact's notes: one list, shared with the side panel, the contact page and the AI tools. */
export function NotesButton({ contactId, names }: { contactId: string | null | undefined; names: Map<string, string> }) {
  const { user, accountId } = useAuth();
  const [open, setOpen] = useState(false);
  const [notes, setNotes] = useState<Note[] | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!contactId) return setNotes([]);
    const { data, error } = await createClient().from("contact_notes").select("id, note_text, created_at, user_id").eq("contact_id", contactId).order("created_at", { ascending: false });
    setNotes(error ? [] : ((data ?? []) as Note[]));
  }, [contactId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reload for the selected chat
    setNotes(null);
    void load();
    const onChange = (e: Event) => { if ((e as CustomEvent<string>).detail === contactId) void load(); };
    window.addEventListener(NOTES_CHANGED, onChange);
    return () => window.removeEventListener(NOTES_CHANGED, onChange);
  }, [load, contactId]);

  async function add() {
    const body = text.trim();
    if (!body || !user || !accountId || !contactId) return;
    setBusy(true);
    const { error } = await createClient().from("contact_notes").insert({ account_id: accountId, contact_id: contactId, user_id: user.id, note_text: body.slice(0, 4000) });
    setBusy(false);
    if (error) return toast.error("Could not save the note.");
    setText("");
    announceNotesChanged(contactId);
  }
  async function remove(id: string) {
    if (!contactId) return;
    const { error } = await createClient().from("contact_notes").delete().eq("id", id);
    if (error) return toast.error("Could not delete the note.");
    announceNotesChanged(contactId);
  }

  const count = notes?.length ?? 0;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} disabled={!contactId} title="Notes" aria-label="Notes"
        className={cn("relative inline-flex h-7 items-center justify-center gap-1 rounded-md px-2 text-xs hover:bg-muted disabled:opacity-50", count ? "text-amber-700" : "text-muted-foreground")}>
        <StickyNote className="h-3.5 w-3.5" />
        <span className="hidden lg:inline">Notes</span>
        {count > 0 && <span className="grid h-4 min-w-4 place-items-center rounded-full bg-amber-500 px-1 text-[10px] font-bold text-white">{count}</span>}
      </button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent className="flex w-full flex-col gap-0 p-0 sm:max-w-md">
          <SheetHeader className="border-b p-4">
            <SheetTitle className="flex items-center gap-2"><StickyNote className="h-5 w-5 text-amber-600" />Notes</SheetTitle>
            <SheetDescription>Only your team sees these. They are never sent to the buyer. The same notes show in the side panel and on the contact page.</SheetDescription>
          </SheetHeader>
          <div className="flex-1 overflow-y-auto p-4">
            {!notes ? (
              <Loader2 className="h-5 w-5 animate-spin" />
            ) : notes.length === 0 ? (
              <p className="text-sm text-muted-foreground">No notes yet. Write what the next person should know: what the buyer wants, what you promised, when to follow up.</p>
            ) : (
              <ul className="m-0 flex list-none flex-col gap-3 p-0">
                {notes.map((n) => (
                  <li key={n.id} className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm dark:border-amber-900 dark:bg-amber-950/30">
                    <p className="m-0 whitespace-pre-wrap">{n.note_text}</p>
                    <div className="mt-2 flex items-center gap-2 text-[11px] text-muted-foreground">
                      <span className="flex-1">{(n.user_id && names.get(n.user_id)) || "Teammate"} · {new Date(n.created_at).toLocaleString()}</span>
                      {n.user_id === user?.id && (
                        <button type="button" onClick={() => void remove(n.id)} aria-label="Delete note" className="rounded p-1 hover:bg-amber-100"><Trash2 className="h-3.5 w-3.5" /></button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="flex flex-col gap-2 border-t p-4">
            <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} maxLength={4000} placeholder="Write a note for your team…"
              onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void add(); }}
              className="w-full rounded-xl border bg-background p-3 text-sm" />
            <button type="button" disabled={busy || !text.trim()} onClick={() => void add()} className="h-10 self-end rounded-xl bg-amber-500 px-4 text-sm font-semibold text-white disabled:opacity-50">
              {busy ? "Saving…" : "Add note"}
            </button>
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}

/** Call the buyer on WhatsApp, or ask for permission to call first. */
export function CallMenu({ conversationId, who }: { conversationId: string; who: string }) {
  const { callChat, busy } = useCalls();
  async function ask() {
    const r = await fetch("/api/whatsapp/calls", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "permission", conversation_id: conversationId }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) return toast.error(d.error || "Could not ask.");
    toast.success("Asked the buyer. When they allow it, you can call them.");
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger title="WhatsApp call" aria-label="WhatsApp call" disabled={busy} className="inline-flex h-7 items-center justify-center gap-1 rounded-md px-2 text-xs text-muted-foreground hover:bg-muted disabled:opacity-50">
        <Phone className="h-3.5 w-3.5" />
        <span className="hidden lg:inline">Call</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="border-border bg-popover">
        <DropdownMenuItem onClick={() => void callChat(conversationId, who)} className="text-sm">Call {who} now</DropdownMenuItem>
        <DropdownMenuItem onClick={() => void ask()} className="text-sm">Ask permission to call</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
