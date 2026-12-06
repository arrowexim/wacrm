"use client";

import { useParams } from "next/navigation";
import { BuyerProfile } from "@/components/insights/buyers-manager";

export default function MobileBuyer() {
  const { id } = useParams<{ id: string }>();
  return id ? <BuyerProfile id={id} invoiceHref={(i) => `/app/invoices/${i}`} /> : null;
}
