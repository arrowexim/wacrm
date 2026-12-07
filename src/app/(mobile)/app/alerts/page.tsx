"use client";

import { NotificationCenter } from "@/components/notifications/notification-center";

export default function MobileAlerts() {
  return <NotificationCenter compact settingsHref="/app/alerts/settings" />;
}
