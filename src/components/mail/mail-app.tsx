"use client";

// Mail: the business's own mailboxes inside OrchidBird. Connect Titan, Google
// Workspace, Zoho, Outlook, Hostinger or any IMAP/SMTP mailbox, then read,
// reply and send without leaving the CRM.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Archive, ArchiveRestore, ArrowLeft, Bot, Inbox, MailOpen, Languages, Loader2, Mail, Paperclip, PenLine, Plus, RefreshCw, Reply, Search, Send, Settings2, ShieldCheck, Sparkles, Star, Trash2, Wand2, X } from "lucide-react";
import { toast } from "sonner";
import { MAIL_PRESETS, presetById } from "@/lib/mail/presets";
import { AgentsView, CAT_STYLE, ReviewView } from "./mail-agents";

interface Box { id: string; address: string; display_name: string | null; provider: string; status: string; last_sync_at: string | null; last_error: string | null; signature: string | null; unread: number }
interface Addr { name: string; address: string }
interface Msg { id: string; mail_account_id: string; folder: string; direction: "in" | "out"; from_addr: string | null; from_name: string | null; to_addrs: Addr[]; subject: string | null; snippet: string | null; sent_at: string; seen: boolean; starred: boolean; attachments: { filename: string; size: number }[]; thread_key: string | null; ai_category?: string | null; ai_priority?: string | null; ai_summary?: string | null }
interface Full extends Msg { body_text: string | null; body_html: string | null; cc_addrs: Addr[]; message_id: string | null }
type Folder = "INBOX" | "SENT" | "STARRED" | "ARCHIVE" | "REVIEW" | "AGENTS";

const when = (iso: string) => {
  const d = new Date(iso);
  const now = new Date();
  return d.toDateString() === now.toDateString() ? d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }) : d.toLocaleDateString(undefined, { day: "numeric", month: "short", ...(d.getFullYear() !== now.getFullYear() ? { year: "numeric" } : {}) });
};
const initials = (s: string) => s.replace(/[^A-Za-z ]/g, "").split(" ").filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "?";
const hue = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 0);

function Avatar({ name }: { name: string }) {
  return <span className="grid size-9 shrink-0 place-items-center rounded-full text-xs font-semibold text-white" style={{ background: `hsl(${hue(name)} 55% 45%)` }}>{initials(name)}</span>;
}

/** Shows the email's own HTML in a locked frame: no scripts, remote images only when asked. */
function HtmlBody({ html, images }: { html: string; images: boolean }) {
  const csp = `default-src 'none'; style-src 'unsafe-inline'; img-src data: ${images ? "https: http:" : ""}; font-src data:`;
  const doc = `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${csp}"><base target="_blank"><style>body{font:14px/1.55 -apple-system,Segoe UI,Roboto,sans-serif;color:#1f1830;margin:0;padding:4px;word-wrap:break-word}img{max-width:100%;height:auto}table{max-width:100%}</style></head><body>${html}</body></html>`;
  const ref = useRef<HTMLIFrameElement>(null);
  const [h, setH] = useState(400);
  return (
    <iframe
      ref={ref}
      title="Email"
      sandbox="allow-popups allow-popups-to-escape-sandbox allow-same-origin"
      srcDoc={doc}
      className="w-full border-0"
      style={{ height: h }}
      onLoad={() => {
        const b = ref.current?.contentDocument?.body;
        if (b) setH(Math.min(4000, Math.max(200, b.scrollHeight + 24)));
      }}
    />
  );
}

async function ai(body: Record<string, unknown>): Promise<Record<string, unknown> | null> {
  const r = await fetch("/api/mail/ai", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) { toast.error(d.error || "The AI did not answer"); return null; }
  return d;
}

function Connect({ onDone, onClose }: { onDone: () => void; onClose: () => void }) {
  const [provider, setProvider] = useState("titan");
  const [f, setF] = useState({ address: "", display_name: "", username: "", password: "", imapHost: "", imapPort: "993", smtpHost: "", smtpPort: "465" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const p = presetById(provider);
  const inp = "h-10 w-full rounded-xl border bg-background px-3 text-sm";
  async function save() {
    setBusy(true);
    setErr("");
    const r = await fetch("/api/mail/accounts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ provider, address: f.address, display_name: f.display_name, username: f.username || undefined, password: f.password, imap: { host: f.imapHost, port: Number(f.imapPort) }, smtp: { host: f.smtpHost, port: Number(f.smtpPort) } }),
    });
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { setErr(d.error || "Could not connect."); return; }
    toast.success(`Connected. ${d.added ?? 0} emails loaded.`);
    onDone();
  }
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-label="Connect a mailbox" onClick={onClose}>
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-y-auto rounded-t-3xl bg-card p-5 sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-start gap-3">
          <div className="flex-1"><p className="text-xs uppercase tracking-wider text-muted-foreground">Mail</p><h2 className="font-display text-3xl">Connect a mailbox</h2></div>
          <button type="button" aria-label="Close" onClick={onClose} className="rounded-lg p-2 hover:bg-muted"><X className="size-4" /></button>
        </div>
        <p className="mb-2 text-sm font-medium">Where is the mailbox?</p>
        <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
          {MAIL_PRESETS.map((x) => (
            <button key={x.id} type="button" onClick={() => setProvider(x.id)} aria-pressed={provider === x.id}
              className={`rounded-xl border px-3 py-2.5 text-left text-sm transition ${provider === x.id ? "border-primary bg-primary/5 font-medium ring-2 ring-primary/20" : "hover:bg-muted"}`}>{x.name}</button>
          ))}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-sm">Email address<input className={inp} type="email" value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} placeholder="sales@yourbrand.com" autoComplete="off" /></label>
          <label className="flex flex-col gap-1 text-sm">Your name (shown to people)<input className={inp} value={f.display_name} onChange={(e) => setF({ ...f, display_name: e.target.value })} placeholder="Your company sales" /></label>
          <label className="flex flex-col gap-1 text-sm sm:col-span-2">Password<input className={inp} type="password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} autoComplete="new-password" /><span className="text-xs text-muted-foreground">{p.passwordHint}{p.helpUrl && <> <a href={p.helpUrl} target="_blank" rel="noopener noreferrer" className="underline">How</a></>}</span></label>
          {provider === "custom" && (
            <>
              <label className="flex flex-col gap-1 text-sm">Username (if not the email)<input className={inp} value={f.username} onChange={(e) => setF({ ...f, username: e.target.value })} autoComplete="off" /></label>
              <span />
              <label className="flex flex-col gap-1 text-sm">IMAP server<input className={inp} value={f.imapHost} onChange={(e) => setF({ ...f, imapHost: e.target.value })} placeholder="imap.yourhost.com" /></label>
              <label className="flex flex-col gap-1 text-sm">IMAP port<select className={inp} value={f.imapPort} onChange={(e) => setF({ ...f, imapPort: e.target.value })}><option value="993">993 (SSL)</option><option value="143">143 (STARTTLS)</option></select></label>
              <label className="flex flex-col gap-1 text-sm">SMTP server<input className={inp} value={f.smtpHost} onChange={(e) => setF({ ...f, smtpHost: e.target.value })} placeholder="smtp.yourhost.com" /></label>
              <label className="flex flex-col gap-1 text-sm">SMTP port<select className={inp} value={f.smtpPort} onChange={(e) => setF({ ...f, smtpPort: e.target.value })}><option value="465">465 (SSL)</option><option value="587">587 (STARTTLS)</option><option value="2525">2525</option></select></label>
            </>
          )}
        </div>
        {provider !== "custom" && <p className="mt-3 text-xs text-muted-foreground">Server settings: {p.imap.host}:{p.imap.port} (read) and {p.smtp.host}:{p.smtp.port} (send).</p>}
        {err && <p role="alert" className="mt-3 rounded-xl bg-red-500/10 p-3 text-sm text-red-700">{err}</p>}
        <div className="mt-4 flex items-center gap-3 border-t pt-4">
          <p className="flex-1 text-xs text-muted-foreground">The password is stored encrypted and only used to read and send this mailbox&apos;s mail.</p>
          <button type="button" onClick={() => void save()} disabled={busy || !f.address || !f.password} className="flex h-11 items-center gap-2 rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground disabled:opacity-50">{busy ? <><Loader2 className="size-4 animate-spin" /> Checking…</> : "Connect"}</button>
        </div>
      </div>
    </div>
  );
}

function Compose({ boxes, start, onClose, onSent }: { boxes: Box[]; start: { account?: string; to?: string; subject?: string; text?: string; replyTo?: string }; onClose: () => void; onSent: () => void }) {
  const [account, setAccount] = useState(start.account ?? boxes[0]?.id ?? "");
  const [to, setTo] = useState(start.to ?? "");
  const [cc, setCc] = useState("");
  const [subject, setSubject] = useState(start.subject ?? "");
  const [text, setText] = useState(start.text ?? "");
  const [busy, setBusy] = useState(false);
  const [aiBusy, setAiBusy] = useState<string | null>(null);
  const [brief, setBrief] = useState("");
  const [menu, setMenu] = useState(false);
  const inp = "h-10 w-full rounded-xl border bg-background px-3 text-sm";
  // Keep the quoted email below the cursor out of AI rewrites.
  const split = (t: string) => { const i = t.search(/\n\nOn .+wrote:\n|\n\n-{5,} Forwarded message/); return i >= 0 ? [t.slice(0, i), t.slice(i)] : [t, ""]; };
  async function rewrite(style: string) {
    setMenu(false);
    const [mine, quote] = split(text);
    if (!mine.trim()) { toast.error("Write something first, or use Write with AI."); return; }
    setAiBusy(style);
    const d = await ai({ action: "rewrite", text: mine, style });
    setAiBusy(null);
    if (d?.text) setText(`${String(d.text)}${quote}`);
  }
  async function write() {
    if (!brief.trim()) return;
    setAiBusy("write");
    const d = await ai({ action: "write", prompt: brief });
    setAiBusy(null);
    if (!d) return;
    if (d.subject && !subject) setSubject(String(d.subject));
    setText(`${String(d.text ?? "")}${split(text)[1]}`);
    setBrief("");
  }
  async function send() {
    setBusy(true);
    const r = await fetch("/api/mail/send", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ account, to, cc, subject, text, reply_to_id: start.replyTo }) });
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { toast.error(d.error || "Could not send"); return; }
    toast.success("Sent");
    onSent();
  }
  return (
    <div className="fixed inset-x-0 bottom-0 z-50 flex justify-end sm:bottom-4 sm:right-4 sm:left-auto" role="dialog" aria-label="New email">
      <div className="flex w-full flex-col overflow-hidden rounded-t-3xl border bg-card shadow-2xl sm:w-[560px] sm:rounded-3xl">
        <div className="flex items-center gap-2 bg-gradient-to-r from-indigo-600 to-violet-600 px-4 py-3 text-white">
          <PenLine className="size-4" /><span className="flex-1 text-sm font-semibold">{start.replyTo ? "Reply" : "New email"}</span>
          <button type="button" aria-label="Close" onClick={onClose} className="rounded-lg p-1 hover:bg-white/10"><X className="size-4" /></button>
        </div>
        <div className="flex flex-col gap-2 p-4">
          {boxes.length > 1 && <select className={inp} value={account} onChange={(e) => setAccount(e.target.value)} aria-label="From">{boxes.map((b) => <option key={b.id} value={b.id}>From: {b.display_name ? `${b.display_name} <${b.address}>` : b.address}</option>)}</select>}
          <input className={inp} placeholder="To (separate several with commas)" aria-label="To" value={to} onChange={(e) => setTo(e.target.value)} />
          <input className={inp} placeholder="Cc" aria-label="Cc" value={cc} onChange={(e) => setCc(e.target.value)} />
          <input className={inp} placeholder="Subject" aria-label="Subject" value={subject} onChange={(e) => setSubject(e.target.value)} />
          {!split(text)[0].trim() && (
            <div className="flex items-center gap-2 rounded-xl border border-primary/30 bg-primary/5 p-1.5 pl-3">
              <Sparkles className="size-4 shrink-0 text-primary" />
              <input className="h-8 min-w-0 flex-1 bg-transparent text-sm outline-none" placeholder="Write with AI: e.g. thank them and ask for their order quantity" aria-label="Write with AI" value={brief} onChange={(e) => setBrief(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") void write(); }} />
              <button type="button" onClick={() => void write()} disabled={!brief.trim() || !!aiBusy} className="flex h-8 items-center gap-1 rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground disabled:opacity-50">{aiBusy === "write" ? <Loader2 className="size-3.5 animate-spin" /> : <Wand2 className="size-3.5" />} Write</button>
            </div>
          )}
          <textarea className="min-h-56 w-full resize-y rounded-xl border bg-background p-3 text-sm leading-relaxed" placeholder="Write your message…" aria-label="Message" value={text} onChange={(e) => setText(e.target.value)} />
          <div className="flex items-center gap-2">
            <div className="relative">
              <button type="button" onClick={() => setMenu(!menu)} aria-expanded={menu} disabled={!!aiBusy} className="flex h-10 items-center gap-1.5 rounded-xl border px-3 text-sm hover:bg-muted">{aiBusy && aiBusy !== "write" ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4 text-primary" />} AI</button>
              {menu && (
                <div className="absolute bottom-12 left-0 z-10 w-52 overflow-hidden rounded-2xl border bg-card p-1 shadow-xl" role="menu">
                  {([["improve", "Improve writing"], ["shorter", "Make shorter"], ["friendlier", "Make friendlier"], ["formal", "Make more formal"], ["sales", "More persuasive"], ["fix", "Fix spelling & grammar"]] as const).map(([k, l]) => <button key={k} type="button" role="menuitem" onClick={() => void rewrite(k)} className="block w-full rounded-xl px-3 py-2 text-left text-sm hover:bg-muted">{l}</button>)}
                  <div className="my-1 border-t" />
                  {(["English", "Spanish", "French", "Arabic", "Hindi"] as const).map((l) => <button key={l} type="button" role="menuitem" onClick={() => void rewrite(`translate:${l}`)} className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm hover:bg-muted"><Languages className="size-3.5" /> To {l}</button>)}
                </div>
              )}
            </div>
            <span className="flex-1 text-xs text-muted-foreground">Signature added on send.</span>
            <button type="button" onClick={() => void send()} disabled={busy || !to.trim()} className="flex h-10 items-center gap-2 rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground disabled:opacity-50">{busy ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />} Send</button>
          </div>
        </div>
      </div>
    </div>
  );
}

function BoxSettings({ box, onClose, onDone }: { box: Box; onClose: () => void; onDone: () => void }) {
  const [name, setName] = useState(box.display_name ?? "");
  const [sig, setSig] = useState(box.signature ?? "");
  async function save() {
    const r = await fetch("/api/mail/accounts", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: box.id, display_name: name, signature: sig }) });
    if (r.ok) { toast.success("Saved"); onDone(); } else toast.error("Could not save");
  }
  async function remove() {
    if (!window.confirm(`Disconnect ${box.address}? Its mail copied into OrchidBird is removed here. Nothing is deleted in the mailbox itself.`)) return;
    const r = await fetch(`/api/mail/accounts?id=${box.id}`, { method: "DELETE" });
    if (r.ok) { toast.success("Disconnected"); onDone(); } else toast.error("Could not disconnect");
  }
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-label="Mailbox settings" onClick={onClose}>
      <div className="w-full max-w-lg rounded-t-3xl bg-card p-5 sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <h2 className="mb-1 text-lg font-semibold">{box.address}</h2>
        <p className="mb-4 text-xs text-muted-foreground">{presetById(box.provider).name}{box.last_sync_at ? ` · last checked ${new Date(box.last_sync_at).toLocaleString()}` : ""}</p>
        <label className="mb-3 flex flex-col gap-1 text-sm">Name shown to people<input className="h-10 rounded-xl border bg-background px-3 text-sm" value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label className="mb-4 flex flex-col gap-1 text-sm">Signature<textarea className="min-h-28 rounded-xl border bg-background p-3 text-sm" value={sig} onChange={(e) => setSig(e.target.value)} placeholder={"Your name\nYour company\nhttps://yourbrand.com"} /></label>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => void remove()} className="flex h-10 items-center gap-1.5 rounded-xl px-3 text-sm text-red-600 hover:bg-red-500/10"><Trash2 className="size-4" /> Disconnect</button>
          <span className="flex-1" />
          <button type="button" onClick={onClose} className="h-10 rounded-xl px-4 text-sm hover:bg-muted">Cancel</button>
          <button type="button" onClick={() => void save()} className="h-10 rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground">Save</button>
        </div>
      </div>
    </div>
  );
}

export function MailApp() {
  const [boxes, setBoxes] = useState<Box[] | null>(null);
  const [missing, setMissing] = useState(false);
  const [box, setBox] = useState<string | "all">("all");
  const [folder, setFolder] = useState<Folder>("INBOX");
  const [q, setQ] = useState("");
  const [list, setList] = useState<Msg[] | null>(null);
  const [open, setOpen] = useState<{ message: Full; thread: Msg[] } | null>(null);
  const [images, setImages] = useState(false);
  const [connect, setConnect] = useState(false);
  const [compose, setCompose] = useState<null | { account?: string; to?: string; subject?: string; text?: string; replyTo?: string }>(null);
  // /mail?compose=1 (the phone's + button) opens a new email straight away.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("compose") === "1") setCompose({});
  }, []);
  const [settings, setSettings] = useState<Box | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [review, setReview] = useState(0);
  const [aiOut, setAiOut] = useState<{ id: string; summary?: string; chips?: string[] } | null>(null);
  const [aiBusy, setAiBusy] = useState<string | null>(null);
  const [tone, setTone] = useState("friendly");
  const [picked, setPicked] = useState<Set<string>>(new Set());

  const loadBoxes = useCallback(async () => {
    const d = await fetch("/api/mail/accounts").then((r) => r.json()).catch(() => ({ accounts: [] }));
    setMissing(!!d.missing);
    setBoxes(d.accounts ?? []);
  }, []);
  const loadList = useCallback(async () => {
    const p = new URLSearchParams({ folder });
    if (box !== "all") p.set("account", box);
    if (q.trim()) p.set("q", q.trim());
    const d = await fetch(`/api/mail/messages?${p}`).then((r) => r.json()).catch(() => ({ messages: [] }));
    setList(d.messages ?? []);
  }, [box, folder, q]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load once
    void loadBoxes();
  }, [loadBoxes]);
  useEffect(() => {
    // Waiting drafts count for the Review badge.
    fetch("/api/mail/drafts?status=pending").then((r) => r.json()).then((d) => setReview(d.pending ?? 0)).catch(() => {});
  }, []);
  useEffect(() => {
    if (folder === "REVIEW" || folder === "AGENTS") return;
    const t = setTimeout(() => void loadList(), q ? 300 : 0);
    return () => clearTimeout(t);
  }, [loadList, q]);

  async function openMsg(m: Msg) {
    setImages(false);
    setAiOut(null);
    const d = await fetch(`/api/mail/messages?id=${m.id}`).then((r) => r.json()).catch(() => null);
    if (d?.message) {
      setOpen(d);
      setList((l) => l?.map((x) => (x.id === m.id ? { ...x, seen: true } : x)) ?? l);
      setBoxes((b) => b?.map((x) => (x.id === m.mail_account_id && !m.seen ? { ...x, unread: Math.max(0, x.unread - 1) } : x)) ?? b);
    }
  }
  async function star(m: Msg) {
    await fetch("/api/mail/messages", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: m.id, starred: !m.starred }) });
    setList((l) => l?.map((x) => (x.id === m.id ? { ...x, starred: !m.starred } : x)) ?? l);
  }
  async function sync() {
    setSyncing(true);
    const r = await fetch("/api/mail/sync", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(box !== "all" ? { account: box } : {}) });
    const d = await r.json().catch(() => ({}));
    setSyncing(false);
    if (!r.ok) { toast.error(d.error || "Could not check mail"); return; }
    if (d.errors?.length) toast.error(d.errors[0]); else toast.success([d.added ? `${d.added} new` : "Up to date", d.sent ? `${d.sent} answered by agents` : "", d.drafted ? `${d.drafted} drafts to review` : ""].filter(Boolean).join(" · "));
    if (d.drafted) setReview((n) => n + d.drafted);
    void loadBoxes();
    void loadList();
  }
  const unread = useMemo(() => (boxes ?? []).reduce((s, b) => s + b.unread, 0), [boxes]);
  const replyFor = (m: Full) => ({
    account: m.mail_account_id,
    to: m.direction === "in" ? m.from_addr ?? "" : m.to_addrs.map((a) => a.address).join(", "),
    subject: /^re:/i.test(m.subject ?? "") ? m.subject ?? "" : `Re: ${m.subject ?? ""}`,
    text: `\n\nOn ${new Date(m.sent_at).toLocaleString()}, ${m.from_name || m.from_addr} wrote:\n${(m.body_text ?? "").split("\n").slice(0, 40).map((l) => `> ${l}`).join("\n")}`,
    replyTo: m.id,
  });

  async function move(ids: string[], action: "trash" | "archive" | "unarchive") {
    if (!ids.length) return;
    if (action === "trash" && !window.confirm(ids.length > 1 ? `Delete ${ids.length} emails? They go to the Trash of your mailbox too.` : "Delete this email? It goes to the Trash of your mailbox too.")) return;
    const r = await fetch("/api/mail/messages", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids, action }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { toast.error(d.error || "Could not do that"); return; }
    if (d.error) toast.error(d.error);
    if (d.done) toast.success(action === "trash" ? `Deleted ${d.done}` : action === "archive" ? `Archived ${d.done}` : `Moved ${d.done} to Inbox`);
    setPicked(new Set());
    if (open && ids.includes(open.message.id)) setOpen(null);
    setList((l) => l?.filter((x) => !ids.includes(x.id)) ?? l);
    void loadBoxes();
  }
  async function markUnread(m: Full) {
    await fetch("/api/mail/messages", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: m.id, seen: false }) });
    setList((l) => l?.map((x) => (x.id === m.id ? { ...x, seen: false } : x)) ?? l);
    setOpen(null);
    void loadBoxes();
  }
  async function summarize(m: Full) {
    setAiBusy("summary");
    const d = await ai({ action: "summary", id: m.id });
    setAiBusy(null);
    if (d?.text) setAiOut((o) => ({ ...(o?.id === m.id ? o : {}), id: m.id, summary: String(d.text) }));
  }
  async function suggest(m: Full) {
    setAiBusy("chips");
    const d = await ai({ action: "chips", id: m.id });
    setAiBusy(null);
    if (Array.isArray(d?.chips)) setAiOut((o) => ({ ...(o?.id === m.id ? o : {}), id: m.id, chips: d!.chips as string[] }));
  }
  async function draft(m: Full, hint?: string) {
    setAiBusy("draft");
    const d = await ai({ action: "draft", id: m.id, tone, hint });
    setAiBusy(null);
    if (d?.text) { const r = replyFor(m); setCompose({ ...r, text: `${String(d.text)}${r.text}` }); }
  }

  if (missing) return <div className="p-6 text-sm text-muted-foreground">Mail needs migration 111. Run it in Supabase, then refresh.</div>;
  if (boxes === null) return <div className="p-6"><Loader2 className="size-5 animate-spin" /></div>;

  if (boxes.length === 0) {
    return (
      <div className="mx-auto flex w-full max-w-4xl flex-col gap-5 p-4 sm:p-6">
        <div className="relative overflow-hidden rounded-3xl border bg-card/70 p-8 text-foreground shadow-sm backdrop-blur dark:bg-[#140f22] dark:text-white">
          <div className="pointer-events-none absolute -right-20 -top-24 size-72 rounded-full bg-violet-300/35 blur-3xl dark:bg-[#4f46e5]/40" />
          <p className="relative text-xs uppercase tracking-[0.2em] text-muted-foreground dark:text-white/60">Mail</p>
          <h1 className="relative mt-2 font-display text-4xl leading-none sm:text-5xl">Your email, inside <span className="text-brand-hero">OrchidBird</span></h1>
          <p className="relative mt-3 max-w-xl text-sm text-muted-foreground dark:text-white/70">Connect sales@, info@ or any mailbox. Read, reply and send next to your WhatsApp chats, leads and buyers. Works with Titan, Google Workspace, Zoho, Microsoft 365, Hostinger, GoDaddy and any IMAP mailbox.</p>
          <button type="button" onClick={() => setConnect(true)} className="relative mt-6 flex h-12 items-center gap-2 rounded-2xl bg-gradient-to-r from-indigo-600 to-violet-600 px-5 text-sm font-semibold text-white shadow-lg shadow-indigo-500/25"><Plus className="size-4" /> Connect a mailbox</button>
        </div>
        <div className="rounded-3xl border bg-card p-6 shadow-[var(--shadow-card)]">
          <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-primary"><Sparkles className="size-3.5" /> Agentic Mail</p>
          <h2 className="mt-1 text-2xl font-semibold">AI agents that answer your email</h2>
          <p className="mt-1 text-sm text-muted-foreground">Connect a mailbox above, then open <b>Agents</b> in Mail to turn one on.</p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {([
              [Bot, "Mail agents", "Each agent works one mailbox: sorts new mail (lead, order, support, invoice…), sets a priority and writes the reply in your voice."],
              [ShieldCheck, "Review queue", "Replies wait for a one-tap check, with the reason and how sure the agent is. Edit, send or discard."],
              [Sparkles, "Sends on its own, within rules", "Only when you allow it: confidence level, sending hours, daily limit, known contacts, words you always check yourself."],
              [Wand2, "AI in every email", "Summarize a thread, quick replies, draft in a chosen tone, rewrite, fix grammar and translate."],
            ] as const).map(([Icon, t, d]) => (
              <div key={t} className="flex gap-3 rounded-2xl bg-muted/50 p-4"><Icon className="mt-0.5 size-5 shrink-0 text-primary" /><div><p className="text-sm font-semibold">{t}</p><p className="mt-0.5 text-xs text-muted-foreground">{d}</p></div></div>
            ))}
          </div>
        </div>
        {connect && <Connect onClose={() => setConnect(false)} onDone={() => { setConnect(false); void loadBoxes(); void loadList(); }} />}
      </div>
    );
  }

  const cur = open?.message;
  return (
    <div className="flex h-[calc(100dvh-4rem)] w-full overflow-hidden">
      {/* folders and mailboxes */}
      <aside className="hidden w-60 shrink-0 flex-col gap-1 border-r bg-card/60 p-3 lg:flex">
        <button type="button" onClick={() => setCompose({})} className="mb-3 flex h-11 items-center justify-center gap-2 rounded-2xl bg-primary text-sm font-semibold text-primary-foreground shadow"><PenLine className="size-4" /> Compose</button>
        {([["INBOX", "Inbox", Inbox, unread], ["STARRED", "Starred", Star, 0], ["SENT", "Sent", Send, 0], ["ARCHIVE", "Archive", Archive, 0], ["REVIEW", "Review", ShieldCheck, review], ["AGENTS", "Agents", Bot, 0]] as const).map(([id, label, Icon, n]) => (
          <button key={id} type="button" onClick={() => { setFolder(id); setOpen(null); setPicked(new Set()); }} aria-pressed={folder === id}
            className={`flex items-center gap-2 rounded-xl px-3 py-2 text-sm ${folder === id ? "bg-primary/10 font-semibold text-primary" : "hover:bg-muted"}`}>
            <Icon className="size-4" /><span className="flex-1 text-left">{label}</span>{n > 0 && <span className="rounded-full bg-primary px-1.5 text-[11px] text-primary-foreground">{n}</span>}
          </button>
        ))}
        <p className="mt-4 px-3 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Mailboxes</p>
        <button type="button" onClick={() => { setBox("all"); setOpen(null); }} className={`rounded-xl px-3 py-2 text-left text-sm ${box === "all" ? "bg-muted font-medium" : "hover:bg-muted"}`}>All mailboxes</button>
        {boxes.map((b) => (
          <div key={b.id} className={`group flex items-center gap-1 rounded-xl ${box === b.id ? "bg-muted" : "hover:bg-muted"}`}>
            <button type="button" onClick={() => { setBox(b.id); setOpen(null); }} className="min-w-0 flex-1 px-3 py-2 text-left text-sm">
              <span className="flex items-center gap-1.5"><span className={`size-1.5 shrink-0 rounded-full ${b.status === "ok" ? "bg-emerald-500" : "bg-red-500"}`} /><span className="truncate">{b.address}</span></span>
              {b.status !== "ok" && b.last_error && <span className="block truncate text-[11px] text-red-600">{b.last_error}</span>}
            </button>
            {b.unread > 0 && <span className="text-[11px] text-muted-foreground">{b.unread}</span>}
            <button type="button" aria-label={`Settings for ${b.address}`} onClick={() => setSettings(b)} className="rounded-lg p-1.5 opacity-0 group-hover:opacity-100 focus:opacity-100"><Settings2 className="size-3.5" /></button>
          </div>
        ))}
        <button type="button" onClick={() => setConnect(true)} className="mt-1 flex items-center gap-2 rounded-xl px-3 py-2 text-sm text-muted-foreground hover:bg-muted"><Plus className="size-4" /> Connect mailbox</button>
      </aside>

      {(folder === "REVIEW" || folder === "AGENTS") ? (
        <section className="min-w-0 flex-1 overflow-y-auto">
          <div className="flex gap-1 overflow-x-auto border-b px-3 py-2 lg:hidden">
            {(["INBOX", "REVIEW", "AGENTS"] as const).map((f) => <button key={f} type="button" onClick={() => setFolder(f)} className={`shrink-0 rounded-full px-3 py-1 text-xs ${folder === f ? "bg-foreground text-background" : "bg-muted"}`}>{f === "INBOX" ? "Inbox" : f === "REVIEW" ? `Review${review ? ` ${review}` : ""}` : "Agents"}</button>)}
          </div>
          {folder === "REVIEW" ? <ReviewView onCount={setReview} /> : <AgentsView boxes={boxes} />}
        </section>
      ) : (<>
      {/* list */}
      <section className={`flex w-full flex-col border-r md:w-[380px] md:shrink-0 ${cur ? "hidden md:flex" : "flex"}`}>
        <div className="flex items-center gap-2 border-b p-3">
          <label className="relative flex-1">
            <span className="sr-only">Search mail</span>
            <Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search mail" className="h-9 w-full rounded-xl border bg-background pl-8 pr-2 text-sm" />
          </label>
          <button type="button" aria-label="Check for new mail" onClick={() => void sync()} disabled={syncing} className="rounded-xl border p-2 hover:bg-muted"><RefreshCw className={`size-4 ${syncing ? "animate-spin" : ""}`} /></button>
          <button type="button" aria-label="Compose" onClick={() => setCompose({})} className="rounded-xl bg-primary p-2 text-primary-foreground lg:hidden"><PenLine className="size-4" /></button>
        </div>
        <div className="flex gap-1 overflow-x-auto border-b px-3 py-2 lg:hidden">
          {(["INBOX", "STARRED", "SENT", "ARCHIVE", "REVIEW", "AGENTS"] as const).map((f) => <button key={f} type="button" onClick={() => { setFolder(f); setOpen(null); }} className={`shrink-0 rounded-full px-3 py-1 text-xs ${folder === f ? "bg-foreground text-background" : "bg-muted"}`}>{f === "INBOX" ? "Inbox" : f === "SENT" ? "Sent" : f === "STARRED" ? "Starred" : f === "ARCHIVE" ? "Archive" : f === "REVIEW" ? `Review${review ? ` ${review}` : ""}` : "Agents"}</button>)}
          <button type="button" onClick={() => setConnect(true)} className="ml-auto rounded-full bg-muted px-3 py-1 text-xs">+ Mailbox</button>
        </div>
        {picked.size > 0 && (
          <div className="flex items-center gap-1 border-b bg-primary/5 px-3 py-2 text-sm">
            <button type="button" onClick={() => setPicked(new Set())} aria-label="Clear selection" className="rounded-lg p-1.5 hover:bg-muted"><X className="size-4" /></button>
            <span className="flex-1 font-medium">{picked.size} selected</span>
            {folder === "ARCHIVE"
              ? <button type="button" onClick={() => void move([...picked], "unarchive")} className="flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs hover:bg-muted"><ArchiveRestore className="size-4" /> To Inbox</button>
              : <button type="button" onClick={() => void move([...picked], "archive")} className="flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs hover:bg-muted"><Archive className="size-4" /> Archive</button>}
            <button type="button" onClick={() => void move([...picked], "trash")} className="flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs text-red-600 hover:bg-red-500/10"><Trash2 className="size-4" /> Delete</button>
          </div>
        )}
        <ul className="flex-1 overflow-y-auto">
          {list === null && <li className="p-4"><Loader2 className="size-4 animate-spin" /></li>}
          {list?.length === 0 && <li className="p-6 text-center text-sm text-muted-foreground">{q ? "Nothing matches." : folder === "INBOX" ? "No mail yet. Press refresh to check." : folder === "ARCHIVE" ? "Nothing archived." : "Nothing here yet."}</li>}
          {list?.map((m) => {
            const who = folder === "SENT" ? `To: ${m.to_addrs.map((a) => a.name || a.address).join(", ")}` : m.from_name || m.from_addr || "Unknown";
            return (
              <li key={m.id}>
                <div className={`group flex cursor-pointer gap-3 border-b px-3 py-3 transition ${open?.message.id === m.id ? "bg-primary/5" : "hover:bg-muted/60"}`} onClick={() => void openMsg(m)} role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === "Enter") void openMsg(m); }}>
                  <span className="relative">
                    <span className={picked.size ? "hidden" : "group-hover:hidden"}><Avatar name={m.from_name || m.from_addr || "?"} /></span>
                    <input type="checkbox" aria-label="Select" checked={picked.has(m.id)} onClick={(e) => e.stopPropagation()} onChange={() => setPicked((p) => { const n = new Set(p); if (n.has(m.id)) n.delete(m.id); else n.add(m.id); return n; })}
                      className={`size-9 cursor-pointer accent-[var(--primary)] ${picked.size ? "block" : "hidden group-hover:block"}`} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2"><span className={`min-w-0 flex-1 truncate text-sm ${m.seen ? "" : "font-semibold"}`}>{who}</span><span className="shrink-0 text-[11px] text-muted-foreground">{when(m.sent_at)}</span></div>
                    <p className={`truncate text-sm ${m.seen ? "text-muted-foreground" : "font-medium"}`}>{m.subject || "(no subject)"}</p>
                    <p className="flex items-center gap-1 truncate text-xs text-muted-foreground">
                      {m.ai_priority === "high" && <span className="size-1.5 shrink-0 rounded-full bg-red-500" title="High priority" />}
                      {m.ai_category && m.ai_category !== "other" && <span className={`shrink-0 rounded-full px-1.5 py-px text-[10px] capitalize ${CAT_STYLE[m.ai_category] ?? ""}`}>{m.ai_category}</span>}
                      {m.attachments?.length > 0 && <Paperclip className="size-3 shrink-0" />}
                      <span className="truncate">{m.ai_summary ? <><Sparkles className="mr-0.5 inline size-3 text-primary" />{m.ai_summary}</> : m.snippet}</span>
                    </p>
                  </div>
                  <span className="hidden flex-col gap-1 self-start group-hover:flex">
                    {folder !== "SENT" && <button type="button" aria-label={folder === "ARCHIVE" ? "Move to Inbox" : "Archive"} title={folder === "ARCHIVE" ? "Move to Inbox" : "Archive"} onClick={(e) => { e.stopPropagation(); void move([m.id], folder === "ARCHIVE" ? "unarchive" : "archive"); }} className="text-muted-foreground hover:text-foreground">{folder === "ARCHIVE" ? <ArchiveRestore className="size-4" /> : <Archive className="size-4" />}</button>}
                    <button type="button" aria-label="Delete" title="Delete" onClick={(e) => { e.stopPropagation(); void move([m.id], "trash"); }} className="text-muted-foreground hover:text-red-600"><Trash2 className="size-4" /></button>
                  </span>
                  <button type="button" aria-label={m.starred ? "Unstar" : "Star"} onClick={(e) => { e.stopPropagation(); void star(m); }} className={`self-start ${m.starred ? "text-amber-500" : "text-muted-foreground opacity-0 group-hover:opacity-100"}`}><Star className={`size-4 ${m.starred ? "fill-current" : ""}`} /></button>
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      {/* reader */}
      <section className={`min-w-0 flex-1 flex-col overflow-y-auto bg-background ${cur ? "flex" : "hidden md:flex"}`}>
        {!cur ? (
          <div className="m-auto flex flex-col items-center gap-2 p-10 text-center text-muted-foreground"><Mail className="size-10 opacity-40" /><p className="text-sm">Pick an email to read it.</p></div>
        ) : (
          <div className="mx-auto w-full max-w-3xl p-4 sm:p-6">
            <div className="mb-4 flex items-center gap-2">
              <button type="button" onClick={() => setOpen(null)} aria-label="Back" className="rounded-xl p-2 hover:bg-muted md:hidden"><ArrowLeft className="size-4" /></button>
              <h1 className="min-w-0 flex-1 font-display text-3xl leading-tight">{cur.subject || "(no subject)"}</h1>
              <div className="flex shrink-0 items-center gap-1">
                {cur.direction === "in" && <button type="button" onClick={() => void markUnread(cur)} aria-label="Mark unread" title="Mark unread" className="rounded-xl p-2 hover:bg-muted"><MailOpen className="size-4" /></button>}
                {cur.folder === "ARCHIVE"
                  ? <button type="button" onClick={() => void move([cur.id], "unarchive")} aria-label="Move to Inbox" title="Move to Inbox" className="rounded-xl p-2 hover:bg-muted"><ArchiveRestore className="size-4" /></button>
                  : cur.direction === "in" && <button type="button" onClick={() => void move([cur.id], "archive")} aria-label="Archive" title="Archive" className="rounded-xl p-2 hover:bg-muted"><Archive className="size-4" /></button>}
                <button type="button" onClick={() => void move([cur.id], "trash")} aria-label="Delete" title="Delete" className="rounded-xl p-2 text-red-600 hover:bg-red-500/10"><Trash2 className="size-4" /></button>
              </div>
            </div>
            {open && open.thread.length > 0 && (
              <div className="mb-3 flex flex-col gap-1">
                {open.thread.map((t) => (
                  <button key={t.id} type="button" onClick={() => void openMsg(t)} className="flex items-center gap-2 rounded-xl border px-3 py-2 text-left text-xs hover:bg-muted">
                    <span className="font-medium">{t.direction === "out" ? "You" : t.from_name || t.from_addr}</span><span className="min-w-0 flex-1 truncate text-muted-foreground">{t.snippet}</span><span className="text-muted-foreground">{when(t.sent_at)}</span>
                  </button>
                ))}
              </div>
            )}
            {cur.direction === "in" && (
              <div className="mb-3 rounded-3xl border border-primary/20 bg-gradient-to-br from-primary/[0.06] via-card to-fuchsia-500/[0.05] p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="flex items-center gap-1.5 px-1 text-xs font-semibold text-primary"><Sparkles className="size-3.5" /> AI</span>
                  <button type="button" onClick={() => void summarize(cur)} disabled={!!aiBusy} className="flex h-8 items-center gap-1.5 rounded-xl bg-card px-3 text-xs shadow-sm hover:bg-muted">{aiBusy === "summary" && <Loader2 className="size-3 animate-spin" />}Summarize</button>
                  <button type="button" onClick={() => void suggest(cur)} disabled={!!aiBusy} className="flex h-8 items-center gap-1.5 rounded-xl bg-card px-3 text-xs shadow-sm hover:bg-muted">{aiBusy === "chips" && <Loader2 className="size-3 animate-spin" />}Quick replies</button>
                  <span className="flex items-center overflow-hidden rounded-xl bg-card shadow-sm">
                    <button type="button" onClick={() => void draft(cur)} disabled={!!aiBusy} className="flex h-8 items-center gap-1.5 bg-primary px-3 text-xs font-semibold text-primary-foreground">{aiBusy === "draft" ? <Loader2 className="size-3 animate-spin" /> : <Wand2 className="size-3" />}Draft reply</button>
                    <select aria-label="Tone" value={tone} onChange={(e) => setTone(e.target.value)} className="h-8 bg-transparent px-2 text-xs outline-none">{["friendly", "formal", "short", "warm", "sales"].map((t) => <option key={t} value={t}>{t[0].toUpperCase() + t.slice(1)}</option>)}</select>
                  </span>
                  {cur.ai_category && <span className={`ml-auto rounded-full px-2 py-0.5 text-[11px] capitalize ${CAT_STYLE[cur.ai_category] ?? ""}`}>{cur.ai_category}{cur.ai_priority === "high" ? " · high priority" : ""}</span>}
                </div>
                {(aiOut?.id === cur.id && aiOut.summary) ? <p className="mt-3 whitespace-pre-wrap rounded-2xl bg-card p-3 text-sm leading-relaxed">{aiOut.summary}</p> : cur.ai_summary ? <p className="mt-2 px-1 text-sm text-muted-foreground">{cur.ai_summary}</p> : null}
                {aiOut?.id === cur.id && aiOut.chips && aiOut.chips.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {aiOut.chips.map((c, i) => <button key={i} type="button" onClick={() => void draft(cur, c)} className="max-w-full rounded-2xl border bg-card px-3 py-2 text-left text-xs hover:border-primary hover:bg-primary/5">{c}</button>)}
                  </div>
                )}
              </div>
            )}
            <div className="rounded-3xl border bg-card p-5 shadow-[var(--shadow-card)]">
              <div className="mb-4 flex items-start gap-3">
                <Avatar name={cur.from_name || cur.from_addr || "?"} />
                <div className="min-w-0 flex-1 text-sm">
                  <p><b>{cur.from_name || cur.from_addr}</b> {cur.from_name && <span className="text-muted-foreground">&lt;{cur.from_addr}&gt;</span>}</p>
                  <p className="truncate text-xs text-muted-foreground">To {cur.to_addrs.map((a) => a.address).join(", ")}{cur.cc_addrs?.length ? ` · Cc ${cur.cc_addrs.map((a) => a.address).join(", ")}` : ""}</p>
                </div>
                <span className="shrink-0 text-xs text-muted-foreground">{new Date(cur.sent_at).toLocaleString()}</span>
              </div>
              {cur.body_html ? (
                <>
                  {!images && /<img/i.test(cur.body_html) && <button type="button" onClick={() => setImages(true)} className="mb-2 rounded-lg bg-muted px-3 py-1.5 text-xs">Images are hidden to protect your privacy. Show images</button>}
                  <HtmlBody key={`${cur.id}-${images}`} html={cur.body_html} images={images} />
                </>
              ) : <pre className="whitespace-pre-wrap break-words font-sans text-sm leading-relaxed">{cur.body_text}</pre>}
              {cur.attachments?.length > 0 && (
                <div className="mt-4 flex flex-wrap gap-2 border-t pt-3">
                  {cur.attachments.map((a, i) => <span key={i} className="flex items-center gap-1 rounded-lg bg-muted px-2.5 py-1 text-xs"><Paperclip className="size-3" />{a.filename} <span className="text-muted-foreground">{Math.ceil(a.size / 1024)} KB</span></span>)}
                  <span className="w-full text-[11px] text-muted-foreground">Open the attachments in your mail app.</span>
                </div>
              )}
            </div>
            <div className="mt-4 flex gap-2">
              <button type="button" onClick={() => setCompose(replyFor(cur))} className="flex h-10 items-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground"><Reply className="size-4" /> Reply</button>
              <button type="button" onClick={() => setCompose({ account: cur.mail_account_id, subject: /^fwd?:/i.test(cur.subject ?? "") ? cur.subject ?? "" : `Fwd: ${cur.subject ?? ""}`, text: `\n\n---------- Forwarded message ----------\nFrom: ${cur.from_name ?? ""} <${cur.from_addr}>\nDate: ${new Date(cur.sent_at).toLocaleString()}\nSubject: ${cur.subject}\n\n${cur.body_text ?? ""}` })} className="h-10 rounded-xl border px-4 text-sm">Forward</button>
            </div>
          </div>
        )}
      </section>
      </>)}

      {connect && <Connect onClose={() => setConnect(false)} onDone={() => { setConnect(false); void loadBoxes(); void loadList(); }} />}
      {compose && <Compose boxes={boxes} start={compose} onClose={() => setCompose(null)} onSent={() => { setCompose(null); if (folder === "SENT") void loadList(); }} />}
      {settings && <BoxSettings box={settings} onClose={() => setSettings(null)} onDone={() => { setSettings(null); setBox("all"); void loadBoxes(); void loadList(); }} />}
    </div>
  );
}
