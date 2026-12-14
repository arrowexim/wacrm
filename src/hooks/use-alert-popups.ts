"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { notificationsAccountFilter } from "@/lib/notifications/unread-count";
import type { Notification } from "@/types";

/**
 * While OrchidBird is open, a new alert pops up on screen (the phone push
 * covers the time the app is closed). Only OrchidBird alerts, only mine.
 */
export function useAlertPopups(): void {
  const { accountId, user } = useAuth();
  const router = useRouter();
  useEffect(() => {
    if (!accountId || !user) return;
    const supabase = createClient();
    const channel = supabase
      .channel(`alert-popups:${accountId}:${user.id}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "notifications", filter: notificationsAccountFilter(accountId) },
        (payload) => {
          const n = payload.new as Notification;
          if (n.type !== "alert" || n.user_id !== user.id) return;
          const body = (n.body ?? "").split("\n")[0]?.slice(0, 140);
          const open = n.link
            ? { label: "Open", onClick: () => (n.link!.startsWith("/") ? router.push(n.link!) : window.open(n.link!, "_blank", "noopener")) }
            : undefined;
          (n.priority === "high" ? toast.warning : toast)(n.title, { description: body, action: open, duration: n.priority === "high" ? 15000 : 6000 });
        },
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [accountId, user, router]);
}
