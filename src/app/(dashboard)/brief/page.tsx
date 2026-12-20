import { PageHero } from "@/components/layout/page-hero";
import { DailyBrief } from "@/components/brief/daily-brief";

export default function BriefPage() {
  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <PageHero title="Daily brief" description={<>What happened since yesterday and what needs you today.</>} />
      <DailyBrief />
    </div>
  );
}
