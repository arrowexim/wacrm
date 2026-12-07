"use client";

import { NotificationCenter } from "@/components/notifications/notification-center";
import { AlertSettings } from "@/components/notifications/alert-settings";

export default function NotificationsPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <NotificationCenter settingsHref="#alerts" />
      <AlertSettings />
    </div>
  );
}
