'use client';

// Settings → AI: the connector hub. Pick a model provider (fills the form
// below), and connect OrchidBird to AI assistants through its MCP server.

import { useMemo, useState } from 'react';
import { Check, Copy, ExternalLink, MessageSquareText, Plug, Search, ShieldCheck, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { AI_CONNECTORS, MCP_CLIENTS, connectorFor, type AiConnector } from '@/lib/ai/connectors';
import type { AiProvider } from '@/lib/ai/types';

const ASK = [
  { group: 'Start here', items: ['Give me my OrchidBird overview.', 'What needs my attention today?'] },
  { group: 'WhatsApp inbox', items: ['Which buyers wrote today and still wait for a reply?', 'Show the last messages from Ana and draft a reply, but don\'t send it yet.'] },
  { group: 'Leads and tasks', items: ['List my hot leads from this week.', 'Make a task to call Ana tomorrow at 11 and note she wants 20 pieces.'] },
  { group: 'Products and orders', items: ['Which products are below their stock alert?', 'Show unpaid invoices and orders not shipped yet.'] },
  { group: 'Marketing', items: ['Draft a social post about our new arrivals for Instagram and Facebook.', 'How did my last email campaign do?'] },
];

const CAN = [
  { title: 'Read', text: 'Chats, contacts, leads, tasks, products and stock, orders, invoices, quotations, campaigns and posts.' },
  { title: 'Change inside OrchidBird', text: 'Save contacts, leads, tasks and notes, adjust stock, update quotations and invoice status, mark chats done.' },
  { title: 'Reach buyers (asks you first)', text: 'Send WhatsApp messages and templates, start email campaigns, publish posts, switch ads on or off.' },
];

function Mark({ c, size = 'size-11' }: { c: { mark: string; color: string }; size?: string }) {
  return (
    <span className={`${size} grid shrink-0 place-items-center rounded-2xl text-sm font-bold text-white shadow-inner`} style={{ background: `linear-gradient(135deg, ${c.color}, color-mix(in srgb, ${c.color} 60%, #000))` }}>
      {c.mark}
    </span>
  );
}

export function AiConnectorHub({ active, onPick, disabled }: {
  active: { provider: AiProvider; baseUrl: string; model: string; configured: boolean; on: boolean };
  onPick: (c: AiConnector) => void;
  disabled?: boolean;
}) {
  const [q, setQ] = useState('');
  const [showAll, setShowAll] = useState(false);
  const [client, setClient] = useState(MCP_CLIENTS[0].id);
  const current = active.configured ? connectorFor(active.provider, active.baseUrl) : null;
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    const all = s ? AI_CONNECTORS.filter((c) => `${c.name} ${c.maker} ${c.tags.join(' ')}`.toLowerCase().includes(s)) : AI_CONNECTORS;
    return showAll || s ? all : all.filter((c) => c.featured || c.id === current?.id);
  }, [q, showAll, current]);
  const mcpUrl = typeof window !== 'undefined' ? `${window.location.origin}/api/mcp` : 'https://orchidbird.com/api/mcp';
  const cl = MCP_CLIENTS.find((m) => m.id === client) ?? MCP_CLIENTS[0];

  return (
    <div className="mb-6 flex flex-col gap-5">
      <div className="relative overflow-hidden rounded-3xl border bg-card/70 p-6 text-foreground shadow-sm backdrop-blur dark:bg-[#140f22] dark:text-white">
        <div className="pointer-events-none absolute -right-20 -top-24 size-72 rounded-full bg-violet-300/35 blur-3xl dark:bg-[#4f46e5]/40" />
        <div className="pointer-events-none absolute -bottom-28 left-1/4 size-64 rounded-full bg-pink-200/40 blur-3xl dark:bg-[#7c3aed]/20" />
        <div className="relative flex flex-wrap items-end gap-5">
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-2 text-xs uppercase tracking-[0.2em] text-muted-foreground dark:text-white/60"><Sparkles className="size-3.5" /> AI connectors</p>
            <h2 className="mt-1 font-display text-4xl leading-tight">Every leading AI, <span className="text-brand-hero">one switch away</span></h2>
            <p className="mt-1 max-w-xl text-sm text-muted-foreground dark:text-white/70">Run replies, drafts and the assistant on Claude, GPT, Gemini, Grok, DeepSeek, Mistral and more with your own key. Change model any time; nothing else changes.</p>
          </div>
          <div className="rounded-2xl border border-border bg-card dark:border-white/15 dark:bg-white/[0.06] px-4 py-3">
            <p className="text-[10px] uppercase tracking-wider text-muted-foreground dark:text-white/60">In use</p>
            <p className="mt-0.5 flex items-center gap-2 font-medium">
              {current ? <><Mark c={current} size="size-6" /> {current.name}</> : 'Not connected'}
            </p>
            {current && <p className="mt-0.5 font-mono text-[11px] text-muted-foreground dark:text-white/60">{active.model}{active.on ? '' : ' · paused'}</p>}
          </div>
        </div>
      </div>

      <div className="rounded-3xl border bg-card p-5 shadow-[var(--shadow-card)]">
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <h3 className="font-semibold">Model providers</h3>
          <span className="text-xs text-muted-foreground">{AI_CONNECTORS.length} connectors</span>
          <label className="relative ml-auto">
            <span className="sr-only">Search providers</span>
            <Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search, e.g. fast, free, open" className="h-9 w-56 rounded-xl border bg-background pl-8 pr-2 text-sm" />
          </label>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {list.map((c) => {
            const on = current?.id === c.id;
            return (
              <div key={c.id} className={`flex flex-col gap-3 rounded-2xl border p-4 transition ${on ? 'border-primary ring-2 ring-primary/20' : 'hover:-translate-y-0.5 hover:shadow-md'}`}>
                <div className="flex items-start gap-3">
                  <Mark c={c} />
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-1.5 font-semibold">{c.name}{on && <span className="flex items-center gap-0.5 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-600"><Check className="size-3" /> Connected</span>}</p>
                    <p className="text-xs text-muted-foreground">{c.maker}</p>
                  </div>
                </div>
                <p className="flex-1 text-sm text-muted-foreground">{c.blurb}</p>
                <div className="flex flex-wrap gap-1">
                  {c.tags.map((tg) => <span key={tg} className="rounded-full bg-muted px-2 py-0.5 text-[11px]">{tg}</span>)}
                </div>
                <div className="flex items-center gap-2">
                  <button type="button" disabled={disabled} onClick={() => onPick(c)} className={`h-9 flex-1 rounded-xl text-sm font-medium disabled:opacity-50 ${on ? 'border' : 'bg-foreground text-background'}`}>
                    {on ? 'Change settings' : 'Use this'}
                  </button>
                  {c.keyUrl && (
                    <a href={c.keyUrl} target="_blank" rel="noopener noreferrer" className="flex h-9 items-center gap-1 rounded-xl border px-3 text-xs" aria-label={`Get a ${c.name} API key`}>
                      Get key <ExternalLink className="size-3" />
                    </a>
                  )}
                </div>
              </div>
            );
          })}
        </div>
        {!q && (
          <button type="button" onClick={() => setShowAll((v) => !v)} className="mt-4 w-full rounded-xl border py-2 text-sm text-muted-foreground hover:bg-muted">
            {showAll ? 'Show fewer' : `Show all ${AI_CONNECTORS.length} providers`}
          </button>
        )}
      </div>

      <div id="mcp" className="scroll-mt-24 rounded-3xl border bg-card p-5 shadow-[var(--shadow-card)]">
        <div className="mb-1 flex items-center gap-2"><Plug className="size-4 text-primary" /><h3 className="font-semibold">Use OrchidBird inside your AI assistant</h3></div>
        <p className="mb-4 text-sm text-muted-foreground">Connect Claude, ChatGPT, Cursor or VS Code to your CRM through MCP. Ask them to read your inbox, update leads or check stock in plain words.</p>
        <div className="mb-4 flex items-center gap-2 rounded-2xl border bg-muted/40 px-3 py-2.5">
          <span className="text-xs font-medium text-muted-foreground">Server URL</span>
          <code className="min-w-0 flex-1 truncate text-sm">{mcpUrl}</code>
          <button type="button" onClick={() => void navigator.clipboard?.writeText(mcpUrl).then(() => toast.success('Copied'))} className="flex items-center gap-1 rounded-lg border bg-background px-2.5 py-1 text-xs"><Copy className="size-3.5" /> Copy</button>
        </div>
        <div className="grid gap-4 md:grid-cols-[220px_1fr]">
          <div className="flex gap-1.5 overflow-x-auto md:flex-col">
            {MCP_CLIENTS.map((m) => (
              <button key={m.id} type="button" onClick={() => setClient(m.id)} aria-pressed={client === m.id}
                className={`flex shrink-0 items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-sm transition ${client === m.id ? 'bg-foreground text-background' : 'hover:bg-muted'}`}>
                <Mark c={m} size="size-7" />{m.name}
              </button>
            ))}
          </div>
          <ol className="flex flex-col gap-3 rounded-2xl border p-4">
            {cl.steps.map((s, i) => (
              <li key={i} className="flex gap-3 text-sm">
                <span className="grid size-6 shrink-0 place-items-center rounded-full bg-primary/10 text-xs font-semibold text-primary">{i + 1}</span>
                <span className="pt-0.5">{s.replace('<server URL>', mcpUrl)}</span>
              </li>
            ))}
            <li className="flex gap-3 text-sm">
              <span className="grid size-6 shrink-0 place-items-center rounded-full bg-emerald-100 text-xs font-semibold text-emerald-800"><Check className="size-3.5" /></span>
              <span className="pt-0.5">Check it works: in {cl.name}, ask <b>&ldquo;Give me my OrchidBird overview&rdquo;</b>. It should answer with your own numbers.</span>
            </li>
          </ol>
        </div>

        <div className="mt-5 grid gap-3 md:grid-cols-3">
          {CAN.map((c) => (
            <div key={c.title} className="rounded-2xl border bg-muted/30 p-3">
              <div className="text-sm font-semibold">{c.title}</div>
              <p className="m-0 mt-1 text-xs text-muted-foreground">{c.text}</p>
            </div>
          ))}
        </div>

        <div className="mt-5">
          <div className="mb-2 flex items-center gap-2"><MessageSquareText className="size-4 text-primary" /><h4 className="m-0 text-sm font-semibold">Things to ask</h4><span className="text-xs text-muted-foreground">Tap to copy, then paste in your AI app.</span></div>
          <div className="grid gap-3 sm:grid-cols-2">
            {ASK.map((a) => (
              <div key={a.group}>
                <div className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">{a.group}</div>
                <div className="flex flex-col gap-1.5">
                  {a.items.map((t) => (
                    <button key={t} type="button" onClick={() => void navigator.clipboard?.writeText(t).then(() => toast.success('Copied. Paste it in your AI app.'))}
                      className="group flex items-start gap-2 rounded-xl border bg-background px-3 py-2 text-left text-sm hover:border-primary/40 hover:bg-primary/5">
                      <span className="flex-1">&ldquo;{t}&rdquo;</span>
                      <Copy className="mt-0.5 size-3.5 shrink-0 text-muted-foreground opacity-0 transition group-hover:opacity-100" />
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="mt-5 flex gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/60 p-3 text-sm dark:border-emerald-900 dark:bg-emerald-950/30">
          <ShieldCheck className="mt-0.5 size-4 shrink-0 text-emerald-700" />
          <div>
            <div className="font-semibold">Safe by design</div>
            <p className="m-0 text-xs text-muted-foreground">The assistant works in the workspace you sign in to. Tools that message buyers, post publicly or spend money are marked as reaching real people, so your AI app shows you what will go out and asks before running them. To stop access, remove the connector in your AI app or delete its API key in Settings → API keys.</p>
            <p className="m-0 mt-1 text-xs text-muted-foreground">Not connecting? Sign in to the right OrchidBird workspace when asked, and for Claude Code, Cursor or Gemini make sure the API key has the <code>mcp:full</code> scope.</p>
          </div>
        </div>
      </div>
    </div>
  );
}
