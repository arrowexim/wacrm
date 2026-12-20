"use client";

import { PageHero } from "@/components/layout/page-hero";

import { TasksManager } from "@/components/sales/tasks-manager";

export default function TasksPage() {
  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <PageHero title="Tasks" description={<>Reminders for you and your team, and the follow-up agent that chases unpaid quotes.</>} />
      <TasksManager />
    </div>
  );
}
