'use client';
import { PageHeroShell } from "@/components/layout/page-hero";

import { useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { Activity, Bot, Settings2, Sparkles } from 'lucide-react';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { AiPlayground } from '@/components/agents/ai-playground';
import { AgentsBoard } from '@/components/agents/agents-board';
import { useAuth } from '@/hooks/use-auth';
import { canEditSettings } from '@/lib/auth/roles';

type Tab = 'work' | 'playground';

// AI agents at work. Setup and routing (keys, instructions, who gets
// handed-off chats, usage) live in Settings → AI agents setup.
export default function AgentsPage() {
  const t = useTranslations('Agents');
  const { accountRole } = useAuth();
  const canSetup = accountRole ? canEditSettings(accountRole) : false;
  const [tab, setTab] = useState<Tab>('work');

  return (
    <div>
      <PageHeroShell className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-foreground">{t('title')}</h1>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">Your AI team: what each agent is doing, who is waiting for you, follow-ups sent and tasks done.</p>
        </div>
        {canSetup && (
          <Link href="/settings?tab=ai" className="flex items-center gap-1.5 rounded-xl border px-3 py-2 text-sm font-medium">
            <Settings2 className="h-4 w-4" /> Setup
          </Link>
        )}
      </PageHeroShell>

      <Tabs value={tab} onValueChange={(v) => setTab(v as Tab)} className="mt-6">
        <TabsList>
          <TabsTrigger value="work"><Activity className="mr-1.5 h-4 w-4" /> Agents at work</TabsTrigger>
          <TabsTrigger value="playground"><Sparkles className="mr-1.5 h-4 w-4" /> {t('tabPlayground')}</TabsTrigger>
        </TabsList>
        <TabsContent value="work" className="mt-4">
          <AgentsBoard />
        </TabsContent>
        <TabsContent value="playground" className="mt-4">
          <AiPlayground onGoToSetup={() => { window.location.href = '/settings?tab=ai'; }} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
