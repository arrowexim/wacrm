'use client'

// Team performance, like WATI's agent report: how fast each person
// answers buyers, how many replies they sent and how many chats they
// hold open, for the dashboard's period.

import { Timer } from 'lucide-react'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import type { DashboardOverview } from '@/lib/dashboard/overview'
import { initialsOf } from './initials'
import { Skeleton } from './skeleton'

function mins(m: number | null): string {
  if (m === null || !Number.isFinite(m)) return '—'
  if (m < 1) return `${Math.max(1, Math.round(m * 60))} s`
  if (m < 60) return `${Math.round(m)} min`
  if (m < 1440) return `${(m / 60).toFixed(1)} h`
  return `${(m / 1440).toFixed(1)} days`
}

function tone(m: number | null): string {
  if (m === null) return 'text-muted-foreground'
  return m <= 15 ? 'text-emerald-600' : m <= 60 ? 'text-amber-600' : 'text-red-600'
}

export function TeamResponseCard({ data }: { data: DashboardOverview | null }) {
  const team = [...(data?.replies.team ?? [])].sort((a, b) => b.replies - a.replies)
  const ai = data?.replies.ai
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><Timer className="size-4 text-primary" />Team response times</CardTitle>
        <CardDescription>How fast each person answers a buyer&apos;s first message, in this period. Faster replies win more orders.</CardDescription>
      </CardHeader>
      <CardContent>
        {!data ? (
          <Skeleton className="h-32 w-full" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[460px] text-sm">
              <thead>
                <tr className="border-b text-left text-xs text-muted-foreground">
                  <th className="py-2 font-medium">Person</th>
                  <th className="py-2 text-right font-medium">Typical first reply</th>
                  <th className="py-2 text-right font-medium">Replies</th>
                  <th className="py-2 text-right font-medium">Open chats</th>
                </tr>
              </thead>
              <tbody>
                {team.map((m) => (
                  <tr key={m.userId} className="border-b last:border-0">
                    <td className="py-2">
                      <span className="flex items-center gap-2">
                        <Avatar className="size-7">{m.avatarUrl && <AvatarImage src={m.avatarUrl} alt="" />}<AvatarFallback className="text-[10px]">{initialsOf(m.name ?? '?')}</AvatarFallback></Avatar>
                        <span className="truncate">{m.name ?? 'Teammate'}</span>
                        {m.presence === 'online' && <span className="size-2 rounded-full bg-emerald-500" aria-label="Online" />}
                      </span>
                    </td>
                    <td className={`py-2 text-right font-semibold tabular-nums ${tone(m.medianMinutes)}`}>{mins(m.medianMinutes)}</td>
                    <td className="py-2 text-right tabular-nums">{m.replies}</td>
                    <td className="py-2 text-right tabular-nums">{m.open}</td>
                  </tr>
                ))}
                {ai && ai.replies > 0 && (
                  <tr>
                    <td className="py-2"><span className="flex items-center gap-2"><span className="grid size-7 place-items-center rounded-full bg-violet-100 text-[10px] font-bold text-violet-700">AI</span>AI agent</span></td>
                    <td className={`py-2 text-right font-semibold tabular-nums ${tone(ai.medianMinutes)}`}>{mins(ai.medianMinutes)}</td>
                    <td className="py-2 text-right tabular-nums">{ai.replies}</td>
                    <td className="py-2 text-right text-muted-foreground">—</td>
                  </tr>
                )}
              </tbody>
            </table>
            {team.length === 0 && <p className="mt-3 text-sm text-muted-foreground">No replies yet in this period.</p>}
          </div>
        )}
      </CardContent>
    </Card>
  )
}
