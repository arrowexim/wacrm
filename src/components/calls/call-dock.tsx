"use client";

// The phone for WhatsApp calls, in every page of the app. When a buyer
// calls the business number it rings here; an agent answers with the
// browser's microphone (WebRTC). Also places calls from a chat.

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Mic, MicOff, Phone, PhoneOff } from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import { useAuth } from "@/hooks/use-auth";

interface CallRow { id: string; direction: "inbound" | "outbound"; status: string; from_phone: string | null; offer_sdp: string | null; answer_sdp: string | null; contact_id: string | null }
type Live = { id: string; who: string; pc: RTCPeerConnection; stream: MediaStream; since: number | null; outbound: boolean };

const ICE: RTCConfiguration = { iceServers: [{ urls: "stun:stun.l.google.com:19302" }] };

/** Wait until ICE candidates are gathered, so one SDP carries them all (Meta takes no trickle). */
function gathered(pc: RTCPeerConnection, ms = 3000): Promise<void> {
  if (pc.iceGatheringState === "complete") return Promise.resolve();
  return new Promise((done) => {
    const t = setTimeout(done, ms);
    pc.addEventListener("icegatheringstatechange", () => {
      if (pc.iceGatheringState === "complete") {
        clearTimeout(t);
        done();
      }
    });
  });
}

async function post(body: Record<string, unknown>) {
  const r = await fetch("/api/whatsapp/calls", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || "The call did not go through.");
  return d;
}

async function microphone() {
  try {
    return await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
  } catch {
    throw new Error("Allow the microphone in your browser to take calls.");
  }
}

const Ctx = createContext<{ callChat: (conversationId: string, who: string) => Promise<void>; busy: boolean }>({ callChat: async () => {}, busy: false });
export const useCalls = () => useContext(Ctx);

export function CallProvider({ children }: { children: ReactNode }) {
  const { accountId } = useAuth();
  const [ringing, setRinging] = useState<CallRow[]>([]);
  const [live, setLive] = useState<Live | null>(null);
  const [muted, setMuted] = useState(false);
  const [now, setNow] = useState(0);
  const audio = useRef<HTMLAudioElement>(null);
  const liveRef = useRef<Live | null>(null);
  useEffect(() => {
    liveRef.current = live;
  }, [live]);

  const names = useRef(new Map<string, string>());
  const nameOf = useCallback(async (row: CallRow) => {
    if (row.contact_id && !names.current.has(row.contact_id)) {
      const { data } = await createClient().from("contacts").select("name, phone").eq("id", row.contact_id).maybeSingle();
      names.current.set(row.contact_id, (data?.name as string) || (data?.phone as string) || row.from_phone || "Buyer");
    }
    return (row.contact_id && names.current.get(row.contact_id)) || row.from_phone || "Buyer";
  }, []);

  const end = useCallback((note?: string) => {
    const l = liveRef.current;
    if (!l) return;
    l.stream.getTracks().forEach((t) => t.stop());
    l.pc.close();
    liveRef.current = null;
    setLive(null);
    setMuted(false);
    if (note) toast.message(note);
  }, []);

  // Ring for inbound calls; connect outbound calls when the buyer answers; end on hang-up.
  useEffect(() => {
    if (!accountId) return;
    const sb = createClient();
    const ch = sb
      .channel(`calls-${accountId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "whatsapp_calls", filter: `account_id=eq.${accountId}` }, (p) => {
        const row = p.new as CallRow;
        if (!row?.id) return;
        if (row.direction === "inbound") {
          setRinging((r) => (row.status === "ringing" && row.offer_sdp ? [...r.filter((x) => x.id !== row.id), row] : r.filter((x) => x.id !== row.id)));
        }
        const l = liveRef.current;
        if (l && l.id === row.id) {
          if (l.outbound && row.answer_sdp && l.pc.signalingState === "have-local-offer") {
            void l.pc.setRemoteDescription({ type: "answer", sdp: row.answer_sdp }).then(() => setLive((x) => (x ? { ...x, since: Date.now() } : x)));
          }
          if (["completed", "missed", "rejected", "failed"].includes(row.status)) end("The call ended.");
        }
      })
      .subscribe();
    return () => {
      void sb.removeChannel(ch);
    };
  }, [accountId, end]);

  useEffect(() => {
    if (!live?.since) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [live?.since]);

  const wire = useCallback((pc: RTCPeerConnection, stream: MediaStream) => {
    stream.getTracks().forEach((t) => pc.addTrack(t, stream));
    pc.ontrack = (ev) => {
      if (audio.current) {
        audio.current.srcObject = ev.streams[0];
        void audio.current.play().catch(() => {});
      }
    };
  }, []);

  async function answer(row: CallRow) {
    if (liveRef.current) return void toast.error("Finish your current call first.");
    let stream: MediaStream | null = null;
    const pc = new RTCPeerConnection(ICE);
    try {
      stream = await microphone();
      wire(pc, stream);
      await pc.setRemoteDescription({ type: "offer", sdp: row.offer_sdp! });
      await pc.setLocalDescription(await pc.createAnswer());
      await gathered(pc);
      const l: Live = { id: row.id, who: await nameOf(row), pc, stream, since: null, outbound: false };
      liveRef.current = l;
      setLive(l);
      await post({ action: "answer", id: row.id, sdp: pc.localDescription!.sdp });
      setLive((x) => (x ? { ...x, since: Date.now() } : x));
      setRinging((r) => r.filter((x) => x.id !== row.id));
    } catch (e) {
      stream?.getTracks().forEach((t) => t.stop());
      pc.close();
      liveRef.current = null;
      setLive(null);
      toast.error(e instanceof Error ? e.message : "Could not answer.");
    }
  }
  async function decline(row: CallRow) {
    setRinging((r) => r.filter((x) => x.id !== row.id));
    await post({ action: "reject", id: row.id }).catch((e: Error) => toast.error(e.message));
  }
  async function hangup() {
    const l = liveRef.current;
    if (!l) return;
    await post({ action: "hangup", id: l.id }).catch(() => undefined);
    end();
  }

  const callChat = useCallback(
    async (conversationId: string, who: string) => {
      if (liveRef.current) return void toast.error("Finish your current call first.");
      let stream: MediaStream | null = null;
      const pc = new RTCPeerConnection(ICE);
      try {
        stream = await microphone();
        wire(pc, stream);
        await pc.setLocalDescription(await pc.createOffer({ offerToReceiveAudio: true }));
        await gathered(pc);
        const d = await post({ action: "call", conversation_id: conversationId, sdp: pc.localDescription!.sdp });
        if (!d.id) throw new Error("The call did not start.");
        const l: Live = { id: d.id, who, pc, stream, since: null, outbound: true };
        liveRef.current = l;
        setLive(l);
        toast.message(`Calling ${who}…`);
      } catch (e) {
        stream?.getTracks().forEach((t) => t.stop());
        pc.close();
        const m = e instanceof Error ? e.message : "Could not call.";
        toast.error(/permission/i.test(m) ? `${m} Ask the buyer for permission to call first.` : m);
      }
    },
    [wire],
  );

  const secs = live?.since ? Math.max(0, Math.round((now - live.since) / 1000)) : 0;
  return (
    <Ctx.Provider value={{ callChat, busy: !!live }}>
      {children}
      <audio ref={audio} autoPlay className="hidden" />
      {(ringing.length > 0 || live) && (
        <div className="fixed bottom-4 right-4 z-[60] flex w-[300px] flex-col gap-2" role="region" aria-label="WhatsApp calls">
          {ringing
            .filter((r) => r.id !== live?.id)
            .map((r) => (
              <RingCard key={r.id} row={r} nameOf={nameOf} onAnswer={() => void answer(r)} onDecline={() => void decline(r)} />
            ))}
          {live && (
            <div className="rounded-2xl border bg-[#0f1f17] p-4 text-white shadow-2xl">
              <div className="text-xs uppercase tracking-wide text-emerald-300">{live.since ? "On a WhatsApp call" : live.outbound ? "Calling…" : "Connecting…"}</div>
              <div className="mt-1 truncate text-lg font-semibold">{live.who}</div>
              <div className="text-sm tabular-nums text-emerald-200">{live.since ? `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}` : ""}</div>
              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    live.stream.getAudioTracks().forEach((t) => (t.enabled = muted));
                    setMuted(!muted);
                  }}
                  aria-pressed={muted}
                  className="flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-white/10 text-sm font-medium"
                >
                  {muted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                  {muted ? "Unmute" : "Mute"}
                </button>
                <button type="button" onClick={() => void hangup()} className="flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-red-600 text-sm font-semibold">
                  <PhoneOff className="h-4 w-4" />
                  Hang up
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </Ctx.Provider>
  );
}

function RingCard({ row, nameOf, onAnswer, onDecline }: { row: CallRow; nameOf: (r: CallRow) => Promise<string>; onAnswer: () => void; onDecline: () => void }) {
  const [who, setWho] = useState(row.from_phone ?? "Buyer");
  useEffect(() => {
    void nameOf(row).then(setWho);
  }, [row, nameOf]);
  return (
    <div className="rounded-2xl border bg-white p-4 shadow-2xl dark:bg-[#181226]">
      <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-emerald-700">
        <span className="size-2 animate-ping rounded-full bg-emerald-500" />
        WhatsApp call
      </div>
      <div className="mt-1 truncate text-lg font-semibold">{who}</div>
      <div className="mt-3 flex gap-2">
        <button type="button" onClick={onDecline} className="flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-red-600 text-sm font-semibold text-white">
          <PhoneOff className="h-4 w-4" />
          Decline
        </button>
        <button type="button" onClick={onAnswer} className="flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-600 text-sm font-semibold text-white">
          <Phone className="h-4 w-4" />
          Answer
        </button>
      </div>
    </div>
  );
}
