import { TeamChat } from "@/components/team/team-chat";

export default function TeamPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4 md:p-6">
      <div>
        <h1 className="text-2xl font-semibold">Team chat</h1>
        <p className="text-sm text-muted-foreground">Private chat for your staff. Buyers never see it.</p>
      </div>
      <TeamChat />
    </div>
  );
}
