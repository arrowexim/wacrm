"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { AlertSettings } from "@/components/notifications/alert-settings";

export default function MobileAlertSettings() {
  return (
    <div className="flex flex-col gap-3">
      <Link href="/app/alerts" className="flex items-center gap-1 text-sm text-muted-foreground">
        <ArrowLeft className="size-4" /> Alerts
      </Link>
      <AlertSettings />
    </div>
  );
}
