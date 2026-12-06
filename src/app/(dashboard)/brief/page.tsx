import { DailyBrief } from "@/components/brief/daily-brief";

export default function BriefPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4 md:p-6">
      <div>
        <h1 className="text-2xl font-semibold">Daily brief</h1>
        <p className="text-sm text-muted-foreground">What happened since yesterday and what needs you today.</p>
      </div>
      <DailyBrief />
    </div>
  );
}
