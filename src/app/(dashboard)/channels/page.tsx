"use client";

import { ChannelsManager } from "@/components/channels/channels-manager";

export default function ChannelsPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4 md:p-6">
      <div>
        <h1 className="text-2xl font-semibold">Stores & marketplaces</h1>
        <p className="text-sm text-muted-foreground">Connect your website store: its products join your stock, its orders arrive here, and stock stays in step.</p>
      </div>
      <ChannelsManager />
    </div>
  );
}
