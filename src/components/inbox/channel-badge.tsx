"use client";

import { MessageCircle } from "lucide-react";
import { cn } from "@/lib/utils";

export type InboxChannel = "whatsapp" | "instagram" | "facebook";

export const CHANNELS: { id: InboxChannel; label: string }[] = [
  { id: "whatsapp", label: "WhatsApp" },
  { id: "instagram", label: "Instagram" },
  { id: "facebook", label: "Messenger" },
];

export function channelOf(c: { channel?: string | null }): InboxChannel {
  return c.channel === "instagram" || c.channel === "facebook" ? c.channel : "whatsapp";
}

export function channelLabel(ch: InboxChannel): string {
  return CHANNELS.find((c) => c.id === ch)?.label ?? "WhatsApp";
}

const BG: Record<InboxChannel, string> = {
  whatsapp: "bg-[#25d366]",
  instagram: "bg-[linear-gradient(45deg,#f9a825,#e1306c_45%,#833ab4)]",
  facebook: "bg-[linear-gradient(135deg,#00b2ff,#006aff)]",
};

function InstagramGlyph({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" className={className} aria-hidden="true">
      <rect x="3.5" y="3.5" width="17" height="17" rx="5" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="17.3" cy="6.7" r="0.6" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** The small round mark on an avatar that says where the chat came from. */
export function ChannelDot({ channel, className }: { channel: InboxChannel; className?: string }) {
  return (
    <span
      aria-label={channelLabel(channel)}
      title={channelLabel(channel)}
      className={cn("grid size-4 place-items-center rounded-full text-white ring-2 ring-card", BG[channel], className)}
    >
      {channel === "instagram" ? (
        <InstagramGlyph className="size-2.5" />
      ) : channel === "facebook" ? (
        <MessageCircle className="size-2.5" strokeWidth={3} />
      ) : (
        <span className="size-1.5 rounded-full bg-white" />
      )}
    </span>
  );
}
