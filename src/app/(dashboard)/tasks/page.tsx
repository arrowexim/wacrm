"use client";

import { TasksManager } from "@/components/sales/tasks-manager";

export default function TasksPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4 md:p-6">
      <div>
        <h1 className="text-2xl font-semibold">Tasks</h1>
        <p className="text-sm text-muted-foreground">Reminders for you and your team, and the follow-up agent that chases unpaid quotes.</p>
      </div>
      <TasksManager />
    </div>
  );
}
