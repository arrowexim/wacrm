'use client';

// AI agents at work: what each agent did, the chats waiting for a
// person, follow-ups sent, and the tasks agents made and closed.
// Setup lives in Settings → AI agents setup.

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { BellRing, Bot, Boxes, CheckCircle2, Circle, Clock, HandHelping, Loader2, MessageCircle, RefreshCw, Send } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';

interface Agent {
  id: string;
  name: string;
  does: string;
  on: boolean;
  today: string;
  week: string;
}
interface Activity {
  agents: Agent[];
  waiting: { conversation_id: string; name: string; summary: string | null; unread: number; since: string }[];
  followups: { kind: string; name: string; detail: string; at: string; conversation_id: string | null }[];
  tasks: {
    open: { id: string; title: string; agent: string; priority: string; due_at: string | null; conversation_id: string | null }[];
    done: { id: string; title: string; agent: string; done_at: string }[];
  };
}

const ICONS: Record<string, typeof Bot> = { sales: MessageCircle, handoff: HandHelping, followup: BellRing, service: Send, stock: Boxes };

function ago(iso: string | null | undefined): string {
  if (!iso) return '';
  const m = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  return `${Math.round(h / 24)} d ago`;
}

export function AgentsBoard() {
  const [data, setData] = useState<Activity | null>(null);
  const [busy, setBusy] = useState(false);
  const [closing, setClosing] = useState<string | null>(null);

  const load = useCallback(async () => {
    setBusy(true);
    try {
      const res = await fetch('/api/agents/activity', { cache: 'no-store' });
      const b = await res.json();
      if (!res.ok) throw new Error(b?.error ?? 'Could not load agents');
      setData(b as Activity);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }, []);
  useEffect(() => {
    void load();
    const t = setInterval(() => void load(), 60_000);
    return () => clearInterval(t);
  }, [load]);

  const done = async (id: string) => {
    setClosing(id);
    try {
      const res = await fetch(`/api/tasks/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ done: true }) });
      if (!res.ok) throw new Error((await res.json().catch(() => ({})))?.error ?? 'Could not update the task');
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setClosing(null);
    }
  };

  if (!data) return <div className="flex h-40 items-center justify-center"><Loader2 className="size-5 animate-spin text-muted-foreground" /></div>;

  const card = 'rounded-2xl border bg-card p-4';
  return (
    <div className="flex flex-col gap-5">
      <section aria-label="Agents" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {data.agents.map((a) => {
          const Icon = ICONS[a.id] ?? Bot;
          return (
            <div key={a.id} className={cn(card, 'flex flex-col gap-2')}>
              <div className="flex items-center gap-2">
                <span className={cn('flex size-9 items-center justify-center rounded-xl', a.on ? 'bg-primary/10 text-primary' : 'bg-muted text-muted-foreground')}><Icon className="size-4" /></span>
                <span className="flex-1 font-semibold">{a.name}</span>
                <span className={cn('flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium', a.on ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' : 'bg-muted text-muted-foreground')}>
                  <span className={cn('size-1.5 rounded-full', a.on ? 'bg-emerald-500' : 'bg-muted-foreground')} />
                  {a.on ? 'Working' : 'Off'}
                </span>
              </div>
              <p className="m-0 text-xs text-muted-foreground">{a.does}</p>
              <div className="mt-auto grid grid-cols-2 gap-2 pt-1 text-xs">
                <div className="rounded-lg bg-muted/60 p-2"><div className="text-muted-foreground">Today</div><div className="font-medium">{a.today}</div></div>
                <div className="rounded-lg bg-muted/60 p-2"><div className="text-muted-foreground">7 days</div><div className="font-medium">{a.week}</div></div>
              </div>
            </div>
          );
        })}
      </section>

      <div className="grid gap-5 lg:grid-cols-2">
        <section aria-label="Waiting for you" className={card}>
          <h2 className="m-0 flex items-center gap-2 text-base font-semibold"><HandHelping className="size-4" /> Waiting for you <span className="text-sm font-normal text-muted-foreground">({data.tasks.open.filter((t) => t.agent === 'Handoff desk').length + data.waiting.length})</span></h2>
          <p className="m-0 mt-1 text-xs text-muted-foreground">Chats the bot handed to a person. Reply in the chat and the task closes itself.</p>
          <ul className="m-0 mt-3 flex list-none flex-col divide-y p-0">
            {data.tasks.open.filter((t) => t.agent === 'Handoff desk').map((t) => (
              <li key={t.id} className="flex items-start gap-3 py-2.5">
                <Circle className="mt-0.5 size-4 flex-none text-amber-500" />
                <div className="min-w-0 flex-1 text-sm">
                  <div className="font-medium">{t.title}</div>
                  <div className="text-xs text-muted-foreground">{ago(t.due_at)}</div>
                </div>
                {t.conversation_id && <Link href={`/inbox?c=${t.conversation_id}`} className="rounded-lg border px-2.5 py-1 text-xs font-medium">Open chat</Link>}
              </li>
            ))}
            {data.waiting
              .filter((w) => !data.tasks.open.some((t) => t.conversation_id === w.conversation_id))
              .map((w) => (
                <li key={w.conversation_id} className="flex items-start gap-3 py-2.5">
                  <Clock className="mt-0.5 size-4 flex-none text-muted-foreground" />
                  <div className="min-w-0 flex-1 text-sm">
                    <div className="font-medium">{w.name} <span className="text-xs font-normal text-muted-foreground">· {w.unread} unread · bot off</span></div>
                    {w.summary && <div className="truncate text-xs text-muted-foreground">{w.summary}</div>}
                    <div className="text-xs text-muted-foreground">{ago(w.since)}</div>
                  </div>
                  <Link href={`/inbox?c=${w.conversation_id}`} className="rounded-lg border px-2.5 py-1 text-xs font-medium">Open chat</Link>
                </li>
              ))}
            {!data.waiting.length && !data.tasks.open.some((t) => t.agent === 'Handoff desk') && <li className="py-6 text-center text-xs text-muted-foreground">Nobody is waiting. 🎉</li>}
          </ul>
        </section>

        <section aria-label="Follow-ups" className={card}>
          <h2 className="m-0 flex items-center gap-2 text-base font-semibold"><BellRing className="size-4" /> Follow-ups <span className="text-sm font-normal text-muted-foreground">(7 days)</span></h2>
          <p className="m-0 mt-1 text-xs text-muted-foreground">Reminders and updates the agents sent or drafted.</p>
          <ul className="m-0 mt-3 flex list-none flex-col divide-y p-0">
            {data.followups.slice(0, 15).map((f, i) => (
              <li key={i} className="flex items-center gap-3 py-2.5 text-sm">
                <Send className="size-4 flex-none text-muted-foreground" />
                <div className="min-w-0 flex-1">
                  <div className="font-medium">{f.name}</div>
                  <div className="text-xs text-muted-foreground">{f.detail} · {ago(f.at)}</div>
                </div>
                {f.conversation_id && <Link href={`/inbox?c=${f.conversation_id}`} className="rounded-lg border px-2.5 py-1 text-xs font-medium">Chat</Link>}
              </li>
            ))}
            {!data.followups.length && <li className="py-6 text-center text-xs text-muted-foreground">No follow-ups this week.</li>}
          </ul>
        </section>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <section aria-label="Agent tasks" className={card}>
          <h2 className="m-0 flex items-center gap-2 text-base font-semibold"><Circle className="size-4" /> Open tasks from agents <span className="text-sm font-normal text-muted-foreground">({data.tasks.open.length})</span></h2>
          <ul className="m-0 mt-3 flex list-none flex-col divide-y p-0">
            {data.tasks.open.slice(0, 20).map((t) => (
              <li key={t.id} className="flex items-start gap-3 py-2.5 text-sm">
                <button type="button" aria-label={`Mark "${t.title}" done`} disabled={closing === t.id} onClick={() => void done(t.id)} className="mt-0.5 flex-none text-muted-foreground hover:text-emerald-600">
                  {closing === t.id ? <Loader2 className="size-4 animate-spin" /> : <Circle className="size-4" />}
                </button>
                <div className="min-w-0 flex-1">
                  <div className={cn('font-medium', t.priority === 'high' && 'text-foreground')}>{t.title}</div>
                  <div className="text-xs text-muted-foreground">{t.agent}{t.priority === 'high' ? ' · high priority' : ''}</div>
                </div>
                {t.conversation_id && <Link href={`/inbox?c=${t.conversation_id}`} className="rounded-lg border px-2.5 py-1 text-xs font-medium">Chat</Link>}
              </li>
            ))}
            {!data.tasks.open.length && <li className="py-6 text-center text-xs text-muted-foreground">No open tasks.</li>}
          </ul>
          <Link href="/tasks" className="mt-2 inline-block text-xs font-medium text-primary">All tasks →</Link>
        </section>

        <section aria-label="Completed" className={card}>
          <h2 className="m-0 flex items-center gap-2 text-base font-semibold"><CheckCircle2 className="size-4 text-emerald-600" /> Completed <span className="text-sm font-normal text-muted-foreground">(7 days)</span></h2>
          <ul className="m-0 mt-3 flex list-none flex-col divide-y p-0">
            {data.tasks.done.slice(0, 20).map((t) => (
              <li key={t.id} className="flex items-start gap-3 py-2.5 text-sm">
                <CheckCircle2 className="mt-0.5 size-4 flex-none text-emerald-600" />
                <div className="min-w-0 flex-1">
                  <div className="text-muted-foreground line-through decoration-muted-foreground/40">{t.title}</div>
                  <div className="text-xs text-muted-foreground">{t.agent} · {ago(t.done_at)}</div>
                </div>
              </li>
            ))}
            {!data.tasks.done.length && <li className="py-6 text-center text-xs text-muted-foreground">Nothing completed yet this week.</li>}
          </ul>
        </section>
      </div>

      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span>Agents run every 30 minutes. This page refreshes every minute.</span>
        <button type="button" onClick={() => void load()} disabled={busy} className="flex items-center gap-1 rounded-lg border px-2.5 py-1 font-medium">
          <RefreshCw className={cn('size-3.5', busy && 'animate-spin')} /> Refresh
        </button>
      </div>
    </div>
  );
}
