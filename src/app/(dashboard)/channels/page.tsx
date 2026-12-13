// Stores & marketplaces moved into Stores → Marketplaces.
import { redirect } from "next/navigation";

export default function ChannelsPage() {
  redirect("/store/marketplaces");
}
