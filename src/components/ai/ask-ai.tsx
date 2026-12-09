"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Check, Loader2, Send, Sparkles, Trash2, X } from "lucide-react";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";

interface Proposal {
  id: string;
  tool: string;
  input: Record<string, unknown>;
  summary: string;
  state?: "pending" | "running" | "done" | "cancelled" | "failed";
  result?: string;
  link?: string;
}
interface Msg {
  role: "user" | "assistant";
  content: string;
  proposals?: Proposal[];
  error?: boolean;
}

const STORE_KEY = "sellora.askai.v1";

/** A readable page name for the assistant, from the URL. */
function pageName(path: string): string {
  const seg = path.replace(/^\/app/, "").split("/").filter(Boolean)[0] ?? "dashboard";
  return seg.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

const SUGGESTIONS: Record<string, string[]> = {
  default: ["How is business this month?", "What should I do today?", "Which chats are waiting for a reply?"],
  inbox: ["Which buyers are waiting for a reply?", "Summarise the latest chat", "Draft a reply to the newest buyer"],
  leads: ["Show my hot leads", "Who should I follow up today?", "Which leads went quiet this week?"],
  invoices: ["Which invoices are unpaid?", "How much is owed to me?"],
  products: ["What is low on stock?", "Which products have no price?"],
  analytics: ["Sales in the last 30 days", "Compare this month to last month"],
  tasks: ["What is overdue?", "Plan my day"],
};

/** Very small formatter: **bold** and line breaks. */
function Rich({ text }: { text: string }) {
  return (
    <div className="whitespace-pre-wrap break-words">
      {text.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
        part.startsWith("**") && part.endsWith("**") ? <strong key={i}>{part.slice(2, -2)}</strong> : <span key={i}>{part}</span>,
      )}
    </div>
  );
}

export function AskAiButton({ variant = "header" }: { variant?: "header" | "mobile" }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Ask AI"
        className={
          variant === "mobile"
            ? "relative flex size-11 items-center justify-center rounded-2xl border bg-card text-primary"
            : "flex h-9 items-center gap-1.5 rounded-full bg-primary/10 px-3 text-sm font-medium text-primary transition-colors hover:bg-primary/20"
        }
      >
        <Sparkles className={variant === "mobile" ? "size-5" : "size-4"} />
        {variant === "header" && <span className="hidden sm:inline">Ask AI</span>}
      </button>
      <AskAiPanel open={open} onOpenChange={setOpen} />
    </>
  );
}

export function AskAiPanel({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const pathname = usePathname() ?? "/";
  const page = pageName(pathname);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(STORE_KEY);
      if (raw) setMsgs(JSON.parse(raw) as Msg[]);
    } catch {
      /* storage unavailable */
    }
  }, []);
  useEffect(() => {
    try {
      sessionStorage.setItem(STORE_KEY, JSON.stringify(msgs.slice(-30)));
    } catch {
      /* storage unavailable */
    }
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [msgs]);

  const ask = async (question: string) => {
    const q = question.trim();
    if (!q || busy) return;
    const next: Msg[] = [...msgs, { role: "user", content: q }];
    setMsgs(next);
    setInput("");
    setBusy(true);
    try {
      const res = await fetch("/api/ai/assistant", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          page,
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          messages: next.filter((m) => !m.error).map((m) => ({ role: m.role, content: m.content })),
        }),
      });
      const j = (await res.json().catch(() => ({}))) as { text?: string; proposals?: Proposal[]; error?: string };
      if (!res.ok) throw new Error(j.error ?? "Something went wrong");
      setMsgs((m) => [...m, { role: "assistant", content: j.text ?? "", proposals: (j.proposals ?? []).map((p) => ({ ...p, state: "pending" })) }]);
    } catch (e) {
      setMsgs((m) => [...m, { role: "assistant", content: e instanceof Error ? e.message : "Something went wrong", error: true }]);
    } finally {
      setBusy(false);
    }
  };

  const setProposal = (mi: number, pid: string, patch: Partial<Proposal>) =>
    setMsgs((all) =>
      all.map((m, i) => (i === mi ? { ...m, proposals: m.proposals?.map((p) => (p.id === pid ? { ...p, ...patch } : p)) } : m)),
    );

  const confirm = async (mi: number, p: Proposal) => {
    setProposal(mi, p.id, { state: "running" });
    try {
      const res = await fetch("/api/ai/assistant/execute", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ tool: p.tool, input: p.input }),
      });
      const j = (await res.json().catch(() => ({}))) as { message?: string; link?: string; error?: string };
      if (!res.ok) throw new Error(j.error ?? "Could not do that");
      setProposal(mi, p.id, { state: "done", result: j.message, link: j.link });
      // Tell the assistant it happened, so later answers know.
      setMsgs((m) => [...m, { role: "user", content: `(Confirmed and done: ${p.summary})` }, { role: "assistant", content: `Done: ${j.message ?? p.summary}.` }]);
    } catch (e) {
      setProposal(mi, p.id, { state: "failed", result: e instanceof Error ? e.message : "Failed" });
    }
  };

  const key = page.toLowerCase().split(" ")[0];
  const suggestions = SUGGESTIONS[key] ?? SUGGESTIONS.default;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 sm:max-w-md">
        <SheetHeader className="flex-row items-center gap-2 border-b px-4 py-3">
          <Sparkles className="size-4 text-primary" />
          <SheetTitle className="text-base">Ask AI</SheetTitle>
          <span className="text-xs text-muted-foreground">· {page}</span>
          {msgs.length > 0 && (
            <button
              type="button"
              onClick={() => setMsgs([])}
              aria-label="Clear chat"
              className="ml-auto mr-8 rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <Trash2 className="size-4" />
            </button>
          )}
        </SheetHeader>

        <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4 text-sm">
          {msgs.length === 0 && (
            <div className="space-y-3">
              <p className="text-muted-foreground">
                Ask anything about your leads, chats, orders, invoices, stock or tasks. I can also update leads, add tasks and send WhatsApp replies — you confirm each one first.
              </p>
              <div className="flex flex-col gap-2">
                {suggestions.map((s) => (
                  <button key={s} type="button" onClick={() => void ask(s)} className="rounded-xl border px-3 py-2 text-left hover:bg-muted">
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}
          {msgs.map((m, mi) =>
            m.role === "user" ? (
              m.content.startsWith("(Confirmed and done:") ? null : (
                <div key={mi} className="ml-8 rounded-2xl rounded-br-sm bg-primary px-3 py-2 text-primary-foreground">
                  <Rich text={m.content} />
                </div>
              )
            ) : (
              <div key={mi} className="mr-4 space-y-2">
                <div className={`rounded-2xl rounded-bl-sm px-3 py-2 ${m.error ? "bg-red-500/10 text-red-600" : "bg-muted"}`}>
                  <Rich text={m.content} />
                </div>
                {m.proposals?.map((p) => (
                  <div key={p.id} className="rounded-xl border bg-card p-3">
                    <p className="mb-2">{p.summary}</p>
                    {p.state === "pending" && (
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => void confirm(mi, p)}
                          className="flex items-center gap-1 rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground"
                        >
                          <Check className="size-3.5" /> Confirm
                        </button>
                        <button
                          type="button"
                          onClick={() => setProposal(mi, p.id, { state: "cancelled" })}
                          className="flex items-center gap-1 rounded-lg border px-3 py-1.5 text-xs"
                        >
                          <X className="size-3.5" /> Cancel
                        </button>
                      </div>
                    )}
                    {p.state === "running" && <Loader2 className="size-4 animate-spin text-muted-foreground" />}
                    {p.state === "done" && (
                      <p className="text-xs text-emerald-600">
                        ✓ {p.result}
                        {p.link && (
                          <>
                            {" · "}
                            <Link href={p.link} onClick={() => onOpenChange(false)} className="underline">
                              Open
                            </Link>
                          </>
                        )}
                      </p>
                    )}
                    {p.state === "cancelled" && <p className="text-xs text-muted-foreground">Cancelled</p>}
                    {p.state === "failed" && <p className="text-xs text-red-600">{p.result}</p>}
                  </div>
                ))}
              </div>
            ),
          )}
          {busy && (
            <div className="flex items-center gap-2 text-muted-foreground">
              <Loader2 className="size-4 animate-spin" /> Looking at your CRM…
            </div>
          )}
          <div ref={endRef} />
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void ask(input);
          }}
          className="flex items-end gap-2 border-t p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
        >
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void ask(input);
              }
            }}
            rows={1}
            placeholder="Ask about your business…"
            aria-label="Ask AI"
            className="max-h-32 min-h-10 flex-1 resize-none rounded-xl border bg-background px-3 py-2 text-sm"
          />
          <button
            type="submit"
            disabled={busy || !input.trim()}
            aria-label="Send"
            className="flex size-10 items-center justify-center rounded-xl bg-primary text-primary-foreground disabled:opacity-50"
          >
            <Send className="size-4" />
          </button>
        </form>
      </SheetContent>
    </Sheet>
  );
}
