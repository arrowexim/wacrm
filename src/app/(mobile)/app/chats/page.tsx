"use client";

import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Loader2 } from "lucide-react";
import { formatDistanceToNowStrict } from "date-fns";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

interface Row {
  id: string;
  last_message_text: string | null;
  last_message_at: string | null;
  unread_count: number;
  ai_autoreply_disabled: boolean | null;
  contact: { name: string | null; phone: string } | null;
}

type Filter = "all" | "needs" | "unread";

function ChatList() {
  const params = useSearchParams();
  const [filter, setFilter] = useState<Filter>(params.get("filter") === "needs" ? "needs" : "all");
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let q = createClient()
      .from("conversations")
      .select("id, last_message_text, last_message_at, unread_count, ai_autoreply_disabled, contact:contacts(name, phone)")
      .eq("status", "open")
      .order("last_message_at", { ascending: false, nullsFirst: false })
      .limit(60);
    if (filter === "needs") q = q.eq("ai_autoreply_disabled", true);
    if (filter === "unread") q = q.gt("unread_count", 0);
    q.then(({ data, error: e }) => {
      if (e) setError(e.message);
      else setRows((data ?? []) as unknown as Row[]);
    });
  }, [filter]);

  const chips: { id: Filter; label: string }[] = [
    { id: "all", label: "All open" },
    { id: "needs", label: "Needs you" },
    { id: "unread", label: "Unread" },
  ];

  return (
    <div className="flex flex-col gap-3">
      <div className="flex gap-2">
        {chips.map((c) => (
          <button
            key={c.id}
            onClick={() => {
              setRows(null);
              setFilter(c.id);
            }}
            className={cn(
              "min-h-9 rounded-full px-3.5 text-xs font-semibold",
              filter === c.id ? "bg-primary text-primary-foreground" : "bg-card text-muted-foreground",
            )}
          >
            {c.label}
          </button>
        ))}
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
      {!rows && !error && <Loader2 className="mx-auto mt-8 size-6 animate-spin text-muted-foreground" />}
      {rows?.length === 0 && <p className="mt-6 text-center text-sm text-muted-foreground">No chats here.</p>}
      {rows?.map((r) => {
        const name = r.contact?.name || (r.contact ? `+${r.contact.phone}` : "Unknown");
        return (
          <Link key={r.id} href={`/inbox?c=${r.id}`} className="flex items-center gap-3 rounded-2xl border bg-card p-3">
            <span className="flex size-11 flex-none items-center justify-center rounded-full bg-primary/15 font-semibold text-primary">
              {name.replace("+", "").charAt(0).toUpperCase()}
            </span>
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="flex justify-between gap-2 text-sm font-semibold">
                <span className="truncate">{name}</span>
                <span className="flex-none text-[11px] font-normal text-muted-foreground">
                  {r.last_message_at ? formatDistanceToNowStrict(new Date(r.last_message_at)) : ""}
                </span>
              </span>
              <span className="truncate text-[13px] text-muted-foreground">{r.last_message_text ?? ""}</span>
              {r.ai_autoreply_disabled ? (
                <span className="text-[11px] font-semibold text-destructive">Needs you</span>
              ) : r.unread_count > 0 ? (
                <span className="text-[11px] font-semibold text-primary">{r.unread_count} new</span>
              ) : (
                <span className="text-[11px] text-muted-foreground">Bot on</span>
              )}
            </span>
          </Link>
        );
      })}
    </div>
  );
}

export default function MobileChats() {
  return (
    <Suspense fallback={null}>
      <ChatList />
    </Suspense>
  );
}
