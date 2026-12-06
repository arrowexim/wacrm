"use client";

import { useParams } from "next/navigation";
import { BuyerProfile } from "@/components/insights/buyers-manager";

export default function BuyerPage() {
  const { id } = useParams<{ id: string }>();
  return <div className="mx-auto max-w-3xl p-4 md:p-6">{id ? <BuyerProfile id={id} /> : null}</div>;
}
