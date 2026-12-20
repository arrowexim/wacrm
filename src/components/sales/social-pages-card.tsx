"use client";

import { useCallback, useEffect, useState } from "react";
import { Copy, Loader2, MessagesSquare, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { loadSdk } from "@/lib/meta/fb-sdk";

interface Page {
  id: string;
  page_id: string;
  page_name: string | null;
  instagram_username: string | null;
  messages_on: boolean;
  lead_ads_on: boolean;
  status: string;
  last_error: string | null;
}
interface Data {
  pages: Page[];
  webhook: { url: string; verifyToken: string | null; appReady: boolean } | null;
}

function CopyRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center gap-2 text-xs">
      <span className="w-24 shrink-0 text-muted-foreground">{label}</span>
      <code className="min-w-0 flex-1 truncate rounded-lg bg-muted px-2 py-1.5">{value}</code>
      <button
        type="button"
        aria-label={`Copy ${label}`}
        onClick={() => void navigator.clipboard.writeText(value).then(() => toast.success("Copied"))}
        className="rounded-lg border p-1.5 hover:bg-muted"
      >
        <Copy className="size-3.5" />
      </button>
    </div>
  );
}

/** Opens Meta's sign-in popup and connects the Pages and Instagram accounts
 *  the customer ticks. Shows its own messages; true when something connected. */
export async function connectFacebookPages(): Promise<boolean> {
  try {
    const cfg = (await fetch("/api/social-pages/connect").then((r) => (r.ok ? r.json() : null))) as { appId: string | null; configId: string | null } | null;
    if (!cfg?.appId || !cfg.configId) throw new Error("Facebook connect is not available yet");
    await loadSdk(cfg.appId);
    const code = await new Promise<string>((resolve, reject) =>
      window.FB!.login(
        (r) => (r.authResponse?.code ? resolve(r.authResponse.code) : reject(new Error("Facebook sign-in was closed before it finished"))),
        { config_id: cfg.configId, response_type: "code", override_default_response_type: true },
      ),
    );
    const r = await fetch("/api/social-pages/connect", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code }) });
    const j = (await r.json()) as { error?: string; connected?: { pageName: string; instagram: string | null }[]; skipped?: string[] };
    if (!r.ok) throw new Error(j.error ?? "Could not connect");
    const names = (j.connected ?? []).map((c) => c.pageName + (c.instagram ? ` + @${c.instagram}` : "")).join(", ");
    if (names) toast.success(`Connected ${names}`);
    if (j.skipped?.length) toast.warning(j.skipped.join("\n"));
    return !!names;
  } catch (e) {
    toast.error(e instanceof Error ? e.message : "Could not connect");
    return false;
  }
}

/** Instagram + Messenger DMs and Lead Ads → leads. */
export function SocialPagesCard() {
  const [d, setD] = useState<Data | null>(null);
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [oneClick, setOneClick] = useState<{ ready: boolean; appId: string | null; configId: string | null } | null>(null);

  const load = useCallback(async () => {
    const r = await fetch("/api/social-pages");
    if (r.ok) setD((await r.json()) as Data);
  }, []);
  useEffect(() => {
    void load();
    void fetch("/api/social-pages/connect")
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => setOneClick(j))
      .catch(() => setOneClick(null));
  }, [load]);

  /** Meta's own popup: sign in, tick the Pages and Instagram accounts, done. */
  const connectFacebook = async () => {
    setBusy(true);
    try {
      if (await connectFacebookPages()) await load();
    } finally {
      setBusy(false);
    }
  };

  const connect = async () => {
    setBusy(true);
    try {
      const r = await fetch("/api/social-pages", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token }) });
      const j = (await r.json()) as { error?: string; pageName?: string; instagram?: string | null };
      if (!r.ok) throw new Error(j.error ?? "Could not connect");
      setToken("");
      toast.success(`Connected ${j.pageName}${j.instagram ? ` and @${j.instagram}` : ""}`);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not connect");
    } finally {
      setBusy(false);
    }
  };
  const patch = async (id: string, body: Partial<Page>) => {
    await fetch("/api/social-pages", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ id, ...body }) });
    await load();
  };
  const remove = async (id: string) => {
    await fetch(`/api/social-pages?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    toast.success("Disconnected");
    await load();
  };

  return (
    <section className="flex flex-col gap-3 rounded-2xl border bg-card p-4">
      <div className="flex items-center gap-2">
        <MessagesSquare className="size-4 text-primary" />
        <h2 className="font-semibold">Instagram &amp; Facebook</h2>
      </div>
      <p className="text-sm text-muted-foreground">
        New Instagram and Messenger DMs become leads (one per person), and every Facebook or Instagram Lead Ads form becomes a hot lead. When the form has a phone
        number, your instant WhatsApp reply goes out too. You reply to DMs in Meta Business Suite; the link is on each lead.
      </p>
      {!d ? (
        <Loader2 className="size-4 animate-spin text-muted-foreground" />
      ) : (
        <>
          {d.pages.map((p) => (
            <div key={p.id} className="flex flex-col gap-2 rounded-xl border p-3 text-sm">
              <div className="flex items-center gap-2">
                <span className="font-medium">{p.page_name ?? p.page_id}</span>
                {p.instagram_username && <span className="text-muted-foreground">· @{p.instagram_username}</span>}
                <span className={`ml-auto rounded-full px-2 py-0.5 text-xs ${p.status === "ok" ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400" : "bg-red-500/10 text-red-600"}`}>
                  {p.status === "ok" ? "Connected" : "Problem"}
                </span>
                {d.webhook && (
                  <button type="button" aria-label="Disconnect" onClick={() => void remove(p.id)} className="rounded-lg p-1 text-muted-foreground hover:text-red-600">
                    <Trash2 className="size-4" />
                  </button>
                )}
              </div>
              {p.last_error && <p className="text-xs text-red-600">{p.last_error}</p>}
              <label className="flex items-center gap-2">
                <Switch checked={p.messages_on} disabled={!d.webhook} onCheckedChange={(v: boolean) => void patch(p.id, { messages_on: v })} />
                DMs make leads
              </label>
              <label className="flex items-center gap-2">
                <Switch checked={p.lead_ads_on} disabled={!d.webhook} onCheckedChange={(v: boolean) => void patch(p.id, { lead_ads_on: v })} />
                Lead Ads make leads
              </label>
            </div>
          ))}
          {d.webhook && oneClick?.ready && (
            <div className="flex flex-col gap-2 rounded-xl border bg-muted/30 p-3 text-sm">
              <button
                type="button"
                disabled={busy}
                onClick={() => void connectFacebook()}
                className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[#1877f2] px-4 font-medium text-white disabled:opacity-60"
              >
                {busy ? <Loader2 className="size-4 animate-spin" /> : null}
                {d.pages.length ? "Connect another Facebook Page / Instagram" : "Connect Facebook Page & Instagram"}
              </button>
              <p className="text-xs text-muted-foreground">
                Sign in with Facebook and tick your Page and its Instagram account. Your Instagram must be a professional account linked to the Page.
              </p>
            </div>
          )}
          {d.webhook && (
            <details className="rounded-xl border p-3 text-sm" open={!d.pages.length && !oneClick?.ready}>
              <summary className="cursor-pointer font-medium">
                {oneClick?.ready ? "Advanced: connect with your own Meta app and a Page token" : d.pages.length ? "Connect another Page" : "Connect your Page"}
              </summary>
              <ol className="mt-2 flex list-decimal flex-col gap-1.5 pl-5 text-muted-foreground">
                <li>
                  In your Meta app (developers.facebook.com → your app → Webhooks), pick <b>Page</b>, add this callback URL and verify token, and subscribe to
                  <b> messages</b>, <b>leadgen</b> and <b>feed</b>. Do the same for <b>Instagram</b> with <b>messages</b> and <b>comments</b>.
                </li>
                <li>Make sure your Instagram professional account is linked to the Facebook Page.</li>
                <li>
                  In Graph API Explorer pick your app, add pages_show_list, pages_manage_metadata, pages_messaging, pages_read_engagement, pages_manage_posts, pages_manage_engagement,
                  leads_retrieval, instagram_basic, instagram_manage_messages, instagram_content_publish and instagram_manage_comments, then under &quot;User or Page&quot; choose your Page and copy its token. Paste it below yourself.
                </li>
              </ol>
              <div className="mt-2 flex flex-col gap-1.5">
                <CopyRow label="Callback URL" value={d.webhook.url} />
                {d.webhook.verifyToken ? (
                  <CopyRow label="Verify token" value={d.webhook.verifyToken} />
                ) : (
                  <p className="text-xs text-amber-700">Set META_APP_SECRET on the server first.</p>
                )}
              </div>
              <div className="mt-3 flex gap-2">
                <input
                  type="password"
                  autoComplete="off"
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                  placeholder="Page access token"
                  className="h-10 min-w-0 flex-1 rounded-xl border bg-background px-3"
                />
                <button
                  type="button"
                  disabled={busy || !token.trim()}
                  onClick={() => void connect()}
                  className="h-10 rounded-xl bg-primary px-4 text-sm font-medium text-primary-foreground disabled:opacity-50"
                >
                  {busy ? <Loader2 className="size-4 animate-spin" /> : "Connect"}
                </button>
              </div>
            </details>
          )}
        </>
      )}
    </section>
  );
}
