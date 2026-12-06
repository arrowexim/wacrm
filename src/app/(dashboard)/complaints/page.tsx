import { ComplaintsManager } from "@/components/complaints/complaints-manager";

export default function ComplaintsPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4 md:p-6">
      <div>
        <h1 className="text-2xl font-semibold">Complaints</h1>
        <p className="text-sm text-muted-foreground">Order problems from report to solved. Each new one adds a follow-up task.</p>
      </div>
      <ComplaintsManager />
    </div>
  );
}
