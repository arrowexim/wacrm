"use client";

// Settings → WhatsApp: the profile buyers see, a chat link and QR code to
// share anywhere, and where the number stands for the green tick.

import { useCallback, useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import { BadgeCheck, Camera, Copy, Download, ExternalLink, Link2, Loader2, MessageCircle, QrCode, ShieldCheck, Store } from "lucide-react";
import { WIDGET_DEFAULTS, cleanWidget, widgetSnippet, type ChatWidget } from "@/lib/whatsapp/chat-widget";
import { toast } from "sonner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PROFILE_LIMITS, VERTICALS, chatLink, type BusinessProfile, type NumberStanding } from "@/lib/whatsapp/business-profile";

const field = "w-full rounded-xl border bg-background px-3 text-sm";

function Counter({ v, max }: { v: string; max: number }) {
  return <span className={`text-[11px] ${v.length > max ? "text-red-600" : "text-muted-foreground"}`}>{v.length}/{max}</span>;
}

export function WhatsAppProfileCards() {
  const [d, setD] = useState<{ whatsapp?: boolean; profile?: BusinessProfile | { error: string }; standing?: NumberStanding } | null>(null);
  const [p, setP] = useState<BusinessProfile | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const photo = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    const r = await fetch("/api/whatsapp/profile");
    const j = await r.json().catch(() => ({}));
    setD(j);
    if (j.profile && !("error" in j.profile)) setP({ ...j.profile, websites: [...(j.profile.websites ?? []), "", ""].slice(0, 2) });
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load once
    void load();
  }, [load]);

  async function save() {
    if (!p) return;
    setBusy("save");
    const r = await fetch("/api/whatsapp/profile", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...p, websites: p.websites.filter((w) => w.trim()) }) });
    const j = await r.json().catch(() => ({}));
    setBusy(null);
    if (!r.ok) return toast.error(j.error || "Could not save.");
    toast.success("Profile updated. Buyers see it in WhatsApp within a few minutes.");
    await load();
  }
  async function uploadPhoto(f: File | undefined) {
    if (!f) return;
    const fd = new FormData();
    fd.append("photo", f);
    setBusy("photo");
    const r = await fetch("/api/whatsapp/profile", { method: "POST", body: fd });
    const j = await r.json().catch(() => ({}));
    setBusy(null);
    if (photo.current) photo.current.value = "";
    if (!r.ok) return toast.error(j.error || "Could not upload the photo.");
    toast.success("Photo updated.");
    await load();
  }

  if (!d) return null;
  if (!d.whatsapp) return null;
  const s = d.standing;
  const set = (k: keyof BusinessProfile) => (e: { target: { value: string } }) => setP((x) => (x ? { ...x, [k]: e.target.value } : x));

  return (
    <>
      <Card id="profile" className="scroll-mt-24">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-foreground"><Store className="size-5 text-primary" />Business profile</CardTitle>
          <CardDescription>What buyers see when they tap your name in WhatsApp.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4 text-sm">
          {!p ? (
            <p className="m-0 text-muted-foreground">{d.profile && "error" in d.profile ? d.profile.error : <Loader2 className="size-5 animate-spin" />}</p>
          ) : (
            <>
              <div className="flex items-center gap-4">
                <div className="relative size-20 flex-none overflow-hidden rounded-full border bg-muted">
                  {p.photo ? (
                    // eslint-disable-next-line @next/next/no-img-element -- WhatsApp profile photo
                    <img src={p.photo} alt="Profile photo" className="size-full object-cover" />
                  ) : <Store className="absolute inset-0 m-auto size-8 text-muted-foreground" />}
                </div>
                <div className="flex flex-col gap-1">
                  <div className="font-semibold">{s?.verifiedName ?? "Your business"} {s?.official && <BadgeCheck className="inline size-4 text-emerald-600" aria-label="Official business account" />}</div>
                  <div className="text-xs text-muted-foreground">{s?.displayPhone}</div>
                  <input ref={photo} type="file" accept="image/jpeg,image/png" className="hidden" onChange={(e) => void uploadPhoto(e.target.files?.[0])} />
                  <button type="button" disabled={!!busy} onClick={() => photo.current?.click()} className="inline-flex h-9 w-fit items-center gap-2 rounded-xl border px-3 text-xs font-medium hover:bg-muted">
                    {busy === "photo" ? <Loader2 className="size-3.5 animate-spin" /> : <Camera className="size-3.5" />}Change photo
                  </button>
                  <span className="text-[11px] text-muted-foreground">Square JPG or PNG, at least 192 × 192, under 5 MB. Your logo works best.</span>
                </div>
              </div>
              <label className="flex flex-col gap-1 text-xs font-medium"><span className="flex justify-between">About (short status) <Counter v={p.about} max={PROFILE_LIMITS.about} /></span>
                <input value={p.about} onChange={set("about")} placeholder="e.g. Raw Indian hair, factory direct. Replies in 1 hour." className={`${field} h-10`} /></label>
              <label className="flex flex-col gap-1 text-xs font-medium"><span className="flex justify-between">Description <Counter v={p.description} max={PROFILE_LIMITS.description} /></span>
                <textarea value={p.description} onChange={set("description")} rows={3} placeholder="What you sell, who you sell to, and how to order." className={`${field} py-2`} /></label>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="flex flex-col gap-1 text-xs font-medium">Category
                  <select value={p.vertical} onChange={set("vertical")} className={`${field} h-10`}>{VERTICALS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
                <label className="flex flex-col gap-1 text-xs font-medium">Email<input value={p.email} onChange={set("email")} type="email" className={`${field} h-10`} /></label>
              </div>
              <label className="flex flex-col gap-1 text-xs font-medium">Address<input value={p.address} onChange={set("address")} className={`${field} h-10`} /></label>
              <div className="grid gap-3 sm:grid-cols-2">
                {[0, 1].map((i) => (
                  <label key={i} className="flex flex-col gap-1 text-xs font-medium">Website {i + 1}
                    <input value={p.websites[i] ?? ""} onChange={(e) => setP((x) => (x ? { ...x, websites: x.websites.map((w, j) => (j === i ? e.target.value : w)) } : x))} placeholder="https://" className={`${field} h-10`} /></label>
                ))}
              </div>
              <button type="button" disabled={!!busy} onClick={() => void save()} className="h-10 self-start rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 font-semibold text-white disabled:opacity-50">{busy === "save" ? "Saving…" : "Save profile"}</button>
            </>
          )}
        </CardContent>
      </Card>

      {s?.displayPhone && <ChatLinkCard phone={s.displayPhone} name={s.verifiedName} />}
      {s?.displayPhone && <ChatWidgetCard phone={s.displayPhone} name={s.verifiedName} />}
      {s && <GreenTickCard s={s} />}
    </>
  );
}

function ChatLinkCard({ phone, name }: { phone: string; name: string | null }) {
  const [text, setText] = useState("Hi! I'd like to know more about your products.");
  const [qr, setQr] = useState<string | null>(null);
  const link = chatLink(phone, text);
  useEffect(() => {
    let live = true;
    QRCode.toDataURL(link, { width: 640, margin: 2, errorCorrectionLevel: "M", color: { dark: "#111111", light: "#ffffff" } }).then((u) => live && setQr(u)).catch(() => live && setQr(null));
    return () => { live = false; };
  }, [link]);
  const copy = (v: string, what: string) => void navigator.clipboard?.writeText(v).then(() => toast.success(`${what} copied`));
  const button = `<a href="${link}" target="_blank" rel="noopener" style="display:inline-flex;align-items:center;gap:8px;background:#25D366;color:#fff;padding:12px 18px;border-radius:999px;font:600 15px system-ui;text-decoration:none">Chat on WhatsApp</a>`;
  return (
    <Card id="link" className="scroll-mt-24">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-foreground"><Link2 className="size-5 text-primary" />Chat link and QR code</CardTitle>
        <CardDescription>Put these on your website, Instagram bio, packaging, business card or shop counter. Buyers tap or scan and a chat with you opens.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-5 text-sm md:grid-cols-[1fr_200px]">
        <div className="flex min-w-0 flex-col gap-3">
          <label className="flex flex-col gap-1 text-xs font-medium">First message the buyer sends (they can change it)
            <input value={text} onChange={(e) => setText(e.target.value)} maxLength={300} className={`${field} h-10`} /></label>
          <div className="flex items-center gap-2 rounded-xl border bg-muted/40 px-3 py-2">
            <code className="min-w-0 flex-1 truncate text-xs">{link}</code>
            <button type="button" onClick={() => copy(link, "Link")} className="inline-flex items-center gap-1 rounded-lg border bg-background px-2 py-1 text-xs"><Copy className="size-3.5" />Copy</button>
            <a href={link} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-lg border bg-background px-2 py-1 text-xs"><ExternalLink className="size-3.5" />Try</a>
          </div>
          <div className="flex flex-col gap-1 text-xs font-medium">Website button
            <div className="flex items-center gap-2 rounded-xl border bg-muted/40 px-3 py-2">
              <code className="min-w-0 flex-1 truncate text-[11px]">{button}</code>
              <button type="button" onClick={() => copy(button, "Button code")} className="inline-flex items-center gap-1 rounded-lg border bg-background px-2 py-1 text-xs"><Copy className="size-3.5" />Copy</button>
            </div>
            <span className="font-normal text-muted-foreground">Paste into your website builder (Wix, Shopify, WordPress) as custom HTML.</span>
          </div>
        </div>
        <div className="flex flex-col items-center gap-2">
          <div className="grid size-[200px] place-items-center rounded-2xl border bg-white p-2">
            {qr ? (
              // eslint-disable-next-line @next/next/no-img-element -- generated QR code
              <img src={qr} alt="QR code that opens a WhatsApp chat" className="size-full" />
            ) : <QrCode className="size-10 text-muted-foreground" />}
          </div>
          {qr && <a href={qr} download={`whatsapp-qr-${(name ?? "chat").replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.png`} className="inline-flex h-9 items-center gap-2 rounded-xl border px-3 text-xs font-medium hover:bg-muted"><Download className="size-3.5" />Download QR</a>}
        </div>
      </CardContent>
    </Card>
  );
}

const QUALITY: Record<string, [string, string]> = {
  GREEN: ["High", "text-emerald-700"],
  YELLOW: ["Medium", "text-amber-700"],
  RED: ["Low", "text-red-700"],
};
const TIER: Record<string, string> = {
  TIER_50: "50 new buyers a day", TIER_250: "250 new buyers a day", TIER_1K: "1,000 new buyers a day", TIER_10K: "10,000 new buyers a day", TIER_100K: "100,000 new buyers a day", TIER_UNLIMITED: "Unlimited",
};

function GreenTickCard({ s }: { s: NumberStanding }) {
  const q = s.quality ? QUALITY[s.quality] : null;
  const steps: { ok: boolean | null; label: string; help: string }[] = [
    { ok: s.nameStatus ? /APPROVED|AVAILABLE/.test(s.nameStatus) : null, label: "Display name approved", help: s.nameStatus ? `Meta status: ${s.nameStatus.toLowerCase().replace(/_/g, " ")}` : "Meta checks your display name matches your brand." },
    { ok: s.verification ? s.verification === "VERIFIED" : null, label: "Phone number verified", help: "Done when you connected the number." },
    { ok: s.quality ? s.quality !== "RED" : null, label: "Good message quality", help: q ? `Quality: ${q[0]}. Keep blocks and reports low: message people who asked to hear from you.` : "Meta rates how buyers react to your messages." },
    { ok: null, label: "Business verified in Meta", help: "Business Manager → Security Centre → Start verification. Needs your registration or GST documents." },
    { ok: null, label: "Known brand", help: "Meta gives the green tick to notable brands: press articles about you (not paid or promotional) help most." },
  ];
  return (
    <Card id="green-tick" className="scroll-mt-24">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-foreground"><ShieldCheck className="size-5 text-emerald-600" />Green tick and limits</CardTitle>
        <CardDescription>The green tick (Official Business Account) shows buyers your number really belongs to your brand.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4 text-sm">
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl border p-3"><div className="text-xs text-muted-foreground">Green tick</div><div className="mt-1 font-semibold">{s.official === true ? <span className="inline-flex items-center gap-1 text-emerald-700"><BadgeCheck className="size-4" />Yes</span> : s.official === false ? "Not yet" : "—"}</div></div>
          <div className="rounded-xl border p-3"><div className="text-xs text-muted-foreground">Quality</div><div className={`mt-1 font-semibold ${q?.[1] ?? ""}`}>{q?.[0] ?? "—"}</div></div>
          <div className="rounded-xl border p-3"><div className="text-xs text-muted-foreground">Can start chats with</div><div className="mt-1 font-semibold">{s.limitTier ? TIER[s.limitTier] ?? s.limitTier : "—"}</div></div>
        </div>
        {s.official !== true && (
          <>
            <ul className="m-0 flex list-none flex-col gap-2 p-0">
              {steps.map((x) => (
                <li key={x.label} className="flex gap-3">
                  <span className={`mt-0.5 grid size-5 flex-none place-items-center rounded-full text-[11px] font-bold ${x.ok === true ? "bg-emerald-600 text-white" : x.ok === false ? "bg-red-100 text-red-700" : "bg-muted text-muted-foreground"}`}>{x.ok === true ? "✓" : x.ok === false ? "!" : "•"}</span>
                  <span><span className="block font-medium">{x.label}</span><span className="block text-xs text-muted-foreground">{x.help}</span></span>
                </li>
              ))}
            </ul>
            <a href="https://business.facebook.com/wa/manage/phone-numbers/" target="_blank" rel="noopener noreferrer" className="inline-flex h-10 w-fit items-center gap-2 rounded-xl border px-4 font-medium hover:bg-muted">Request the green tick in WhatsApp Manager <ExternalLink className="size-3.5" /></a>
            <p className="m-0 text-xs text-muted-foreground">In WhatsApp Manager open your number → Profile → Official business account → Submit request. Meta decides; if they say no, you can ask again after 30 days.</p>
          </>
        )}
      </CardContent>
    </Card>
  );
}

function ChatWidgetCard({ phone, name }: { phone: string; name: string | null }) {
  const [w, setW] = useState<Omit<ChatWidget, "link">>({ name: name ?? "Chat with us", ...WIDGET_DEFAULTS });
  const [first, setFirst] = useState("Hi! I'd like to know more about your products.");
  const cfg = cleanWidget({ ...w, link: chatLink(phone, first) });
  const code = widgetSnippet(cfg);
  const copy = () => void navigator.clipboard?.writeText(code).then(() => toast.success("Widget code copied"));
  const tryIt = () => {
    const page = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Chat widget preview</title></head><body style="font:16px system-ui;padding:40px;color:#333"><h1>Your website</h1><p>This is how the WhatsApp button looks on your site. Click it in the corner.</p>${code}</body></html>`;
    const url = URL.createObjectURL(new Blob([page], { type: "text/html" }));
    window.open(url, "_blank", "noopener");
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };
  const set = (patch: Partial<typeof w>) => setW({ ...w, ...patch });
  return (
    <Card id="widget" className="scroll-mt-24">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-foreground"><MessageCircle className="size-5 text-primary" />Website chat button</CardTitle>
        <CardDescription>A green WhatsApp button in the corner of your website. Visitors tap it, see your greeting and start a chat with one tap. Works on Wix, Shopify, WordPress or any site.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-5 text-sm md:grid-cols-[1fr_260px]">
        <div className="flex min-w-0 flex-col gap-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-xs font-medium">Name at the top
              <input value={w.name} onChange={(e) => set({ name: e.target.value })} maxLength={60} className={`${field} h-10`} /></label>
            <label className="flex flex-col gap-1 text-xs font-medium">Button text
              <input value={w.button} onChange={(e) => set({ button: e.target.value })} maxLength={30} className={`${field} h-10`} /></label>
          </div>
          <label className="flex flex-col gap-1 text-xs font-medium">Greeting
            <input value={w.greeting} onChange={(e) => set({ greeting: e.target.value })} maxLength={200} className={`${field} h-10`} /></label>
          <label className="flex flex-col gap-1 text-xs font-medium">First message the visitor sends
            <input value={first} onChange={(e) => setFirst(e.target.value)} maxLength={300} className={`${field} h-10`} /></label>
          <div className="flex flex-wrap items-center gap-4 text-xs font-medium">
            <label className="flex items-center gap-2">Colour
              <input type="color" value={cfg.color} onChange={(e) => set({ color: e.target.value })} className="h-8 w-10 cursor-pointer rounded border" /></label>
            <span className="flex items-center gap-2">Corner
              {(["right", "left"] as const).map((side) => (
                <button key={side} type="button" onClick={() => set({ side })} className={`rounded-lg border px-2 py-1 ${cfg.side === side ? "border-primary bg-primary/10 text-primary" : ""}`}>{side === "right" ? "Bottom right" : "Bottom left"}</button>
              ))}
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={copy} className="inline-flex h-10 items-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground"><Copy className="size-4" />Copy widget code</button>
            <button type="button" onClick={tryIt} className="inline-flex h-10 items-center gap-2 rounded-xl border px-4 text-sm font-medium hover:bg-muted"><ExternalLink className="size-4" />Try it</button>
          </div>
          <p className="text-xs text-muted-foreground">Paste the code just before &lt;/body&gt;, or in your builder&apos;s &quot;custom code / embed HTML&quot; box set to every page.</p>
        </div>
        {/* Preview */}
        <div className="relative h-[300px] overflow-hidden rounded-2xl border bg-muted/40">
          <div className={`absolute bottom-[76px] w-[220px] overflow-hidden rounded-xl bg-white text-[12px] shadow-xl ${cfg.side === "left" ? "left-3" : "right-3"}`}>
            <div className="px-3 py-2 font-semibold text-white" style={{ background: cfg.color }}>{cfg.name}</div>
            <div className="bg-[#efeae2] p-3"><div className="inline-block max-w-[90%] rounded-[0_10px_10px_10px] bg-white px-2.5 py-2 text-[#111] shadow-sm">{cfg.greeting}</div></div>
            <div className="m-3 rounded-full py-2 text-center font-semibold text-white" style={{ background: cfg.color }}>{cfg.button}</div>
          </div>
          <div className={`absolute bottom-3 grid size-14 place-items-center rounded-full text-white shadow-lg ${cfg.side === "left" ? "left-3" : "right-3"}`} style={{ background: cfg.color }}>
            <MessageCircle className="size-7" />
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
