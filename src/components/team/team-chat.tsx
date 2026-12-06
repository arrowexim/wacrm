"use client";

// Private staff chat inside the CRM. New messages appear every few
// seconds while the page is open.

import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2, Send } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { useAuth } from "@/hooks/use-auth";

interface Msg {
  id: string;
  user_id: string | null;
  author_name: string | null;
  body: string;
  created_at: string;
}

export function TeamChat() {
  const { user } = useAuth();
  const me = user?.id;
  const [msgs, setMsgs] = useState<Msg[] | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);

  const load = useCallback(async (after?: string) => {
    const res = await fetch(`/api/team-chat${after ? `?after=${encodeURIComponent(after)}` : ""}`);
    const b = await res.json().catch(() => ({}));
    if (!res.ok) return;
    setMsgs((cur) => {
      const list = after && cur ? [...cur, ...(b.messages as Msg[]).filter((m) => !cur.some((c) => c.id === m.id))] : (b.messages as Msg[]);
      return list;
    });
  }, []);

  useEffect(() => {
    void load();
  }, [load]);
  const lastAt = useRef<string | undefined>(undefined);
  useEffect(() => {
    lastAt.current = msgs?.length ? msgs[msgs.length - 1].created_at : undefined;
  }, [msgs]);
  useEffect(() => {
    const t = setInterval(() => void load(lastAt.current), 5000);
    return () => clearInterval(t);
  }, [load]);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [msgs?.length]);

  const send = async () => {
    const body = text.trim();
    if (!body) return;
    setBusy(true);
    try {
      const res = await fetch("/api/team-chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ body }) });
      const b = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(b?.error ?? "Could not send.");
      setText("");
      setMsgs((cur) => [...(cur ?? []), b.message as Msg]);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex h-[70vh] flex-col rounded-2xl border bg-card">
      <div className="flex-1 overflow-y-auto p-3">
        {msgs === null ? (
          <Loader2 className="mx-auto size-5 animate-spin text-muted-foreground" />
        ) : msgs.length === 0 ? (
          <p className="text-center text-sm text-muted-foreground">No messages yet. Only your team can see this chat.</p>
        ) : (
          msgs.map((m) => {
            const mine = !!me && m.user_id === me;
            return (
              <div key={m.id} className={cn("mb-2 flex flex-col", mine ? "items-end" : "items-start")}>
                <div className={cn("max-w-[80%] whitespace-pre-wrap rounded-2xl px-3 py-2 text-sm", mine ? "bg-primary text-primary-foreground" : "bg-muted")}>{m.body}</div>
                <div className="mt-0.5 text-[10px] text-muted-foreground">
                  {mine ? "You" : m.author_name || "Team"} · {new Date(m.created_at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}
                </div>
              </div>
            );
          })
        )}
        <div ref={end} />
      </div>
      <div className="flex gap-2 border-t p-2">
        <label htmlFor="team-msg" className="sr-only">Message</label>
        <textarea
          id="team-msg"
          rows={1}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void send();
            }
          }}
          placeholder="Message your team…"
          className="min-h-10 flex-1 resize-none rounded-xl border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
        />
        <button aria-label="Send" disabled={busy || !text.trim()} onClick={send} className="flex size-10 items-center justify-center rounded-xl bg-primary text-primary-foreground disabled:opacity-50">
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
        </button>
      </div>
    </div>
  );
}
