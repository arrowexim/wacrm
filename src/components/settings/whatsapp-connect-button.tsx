"use client";

// One-click WhatsApp connect: Meta's own Embedded Signup popup. The
// customer signs in with Facebook, picks or creates the WhatsApp Business
// account and verifies the number with a code, or scans a QR code in the
// WhatsApp Business app to keep using the app on the same number.

import { useEffect, useRef, useState } from "react";
import { CheckCircle2, Loader2, MessageCircle, QrCode, ShieldCheck, Smartphone } from "lucide-react";
import { toast } from "sonner";

declare global {
  interface Window {
    FB?: {
      init: (o: Record<string, unknown>) => void;
      login: (cb: (r: { authResponse?: { code?: string } | null; status?: string }) => void, o: Record<string, unknown>) => void;
    };
    fbAsyncInit?: () => void;
  }
}

interface Setup { ready: boolean; appId: string | null; configId: string | null }

function loadSdk(appId: string): Promise<void> {
  return new Promise((resolve, reject) => {
    if (window.FB) return resolve();
    window.fbAsyncInit = () => {
      window.FB!.init({ appId, autoLogAppEvents: true, xfbml: false, version: "v21.0" });
      resolve();
    };
    const s = document.createElement("script");
    s.src = "https://connect.facebook.net/en_US/sdk.js";
    s.async = true;
    s.defer = true;
    s.crossOrigin = "anonymous";
    s.onerror = () => reject(new Error("Could not load Facebook sign-in. Check your internet or ad blocker."));
    document.body.appendChild(s);
  });
}

export function WhatsAppConnectButton({ connected, onConnected }: { connected: boolean; onConnected: () => void }) {
  const [setup, setSetup] = useState<Setup | null>(null);
  const [busy, setBusy] = useState<"new" | "app" | null>(null);
  const [pin, setPin] = useState<string | null>(null);
  const session = useRef<{ waba_id?: string; phone_number_id?: string; event?: string }>({});

  useEffect(() => {
    fetch("/api/whatsapp/embedded-signup").then((r) => r.json()).then(setSetup).catch(() => setSetup({ ready: false, appId: null, configId: null }));
    // Meta posts the chosen WABA and number from its popup.
    const onMsg = (e: MessageEvent) => {
      if (!/^https:\/\/(www\.|web\.)?facebook\.com$/.test(e.origin)) return;
      try {
        const d = typeof e.data === "string" ? JSON.parse(e.data) : e.data;
        if (d?.type !== "WA_EMBEDDED_SIGNUP") return;
        session.current = { waba_id: d.data?.waba_id, phone_number_id: d.data?.phone_number_id, event: d.event };
      } catch {
        /* not ours */
      }
    };
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
  }, []);

  if (!setup) return null;

  async function start(mode: "new" | "app") {
    if (!setup?.ready || !setup.appId || !setup.configId) return;
    setBusy(mode);
    session.current = {};
    try {
      await loadSdk(setup.appId);
      const code = await new Promise<string>((resolve, reject) => {
        window.FB!.login(
          (r) => (r.authResponse?.code ? resolve(r.authResponse.code) : reject(new Error("Sign-up was closed before it finished."))),
          {
            config_id: setup.configId,
            response_type: "code",
            override_default_response_type: true,
            extras: { setup: {}, sessionInfoVersion: "3", ...(mode === "app" ? { featureType: "whatsapp_business_app_onboarding" } : {}) },
          },
        );
      });
      // The popup's message can land just after the login callback.
      for (let i = 0; i < 20 && !session.current.phone_number_id; i++) await new Promise((r) => setTimeout(r, 150));
      const s = session.current;
      if (!s.waba_id || !s.phone_number_id) throw new Error("Meta did not send the WhatsApp number. Please finish every step in the popup.");
      const res = await fetch("/api/whatsapp/embedded-signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code, waba_id: s.waba_id, phone_number_id: s.phone_number_id, coexistence: mode === "app" }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok || d.error) throw new Error(d.error || "Could not connect WhatsApp.");
      if (d.pin) setPin(d.pin);
      toast.success("WhatsApp connected");
      onConnected();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-border bg-card">
      <div className="flex flex-col gap-4 bg-gradient-to-br from-[#25d366]/15 via-transparent to-[#7b5cff]/10 p-5 sm:p-6">
        <div className="flex items-start gap-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-[#25d366] text-white shadow-[0_8px_24px_-10px_#25d366]"><MessageCircle className="size-6" /></span>
          <div className="min-w-0">
            <h3 className="m-0 text-[17px] font-semibold text-foreground">{connected ? "Change WhatsApp number" : "Connect WhatsApp in 2 minutes"}</h3>
            <p className="m-0 text-sm text-muted-foreground">No codes to copy. Sign in with Facebook, choose your number, done.</p>
          </div>
        </div>

        {setup.ready ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <button
              type="button"
              disabled={!!busy}
              onClick={() => void start("app")}
              className="flex items-start gap-3 rounded-xl border border-border bg-background p-4 text-left transition hover:border-[#25d366] disabled:opacity-60"
            >
              <QrCode className="mt-0.5 size-5 shrink-0 text-[#25d366]" />
              <span>
                <span className="flex items-center gap-2 font-semibold text-foreground">I use the WhatsApp Business app {busy === "app" && <Loader2 className="size-4 animate-spin" />}</span>
                <span className="block text-xs text-muted-foreground">Scan a QR code in the app. Keep your chats and keep using the app on your phone.</span>
              </span>
            </button>
            <button
              type="button"
              disabled={!!busy}
              onClick={() => void start("new")}
              className="flex items-start gap-3 rounded-xl border border-border bg-background p-4 text-left transition hover:border-[#7b5cff] disabled:opacity-60"
            >
              <Smartphone className="mt-0.5 size-5 shrink-0 text-[#7b5cff]" />
              <span>
                <span className="flex items-center gap-2 font-semibold text-foreground">Use a new number {busy === "new" && <Loader2 className="size-4 animate-spin" />}</span>
                <span className="block text-xs text-muted-foreground">A number not on WhatsApp yet. We send it a code to verify.</span>
              </span>
            </button>
          </div>
        ) : (
          <p className="m-0 rounded-xl bg-muted/60 p-3 text-sm text-muted-foreground">One-click connect is being switched on. For now, use the manual setup below.</p>
        )}

        <p className="m-0 flex items-center gap-1.5 text-xs text-muted-foreground"><ShieldCheck className="size-3.5" />You sign in on Facebook&apos;s own page. We never see your password.</p>

        {pin && (
          <div className="flex items-start gap-2 rounded-xl border border-[#25d366]/40 bg-[#25d366]/10 p-3 text-sm">
            <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-[#25d366]" />
            <span>Your number&apos;s two-step PIN is <b className="font-mono tracking-widest">{pin}</b>. Save it somewhere safe: WhatsApp asks for it if you ever move this number.</span>
          </div>
        )}
      </div>
    </div>
  );
}
