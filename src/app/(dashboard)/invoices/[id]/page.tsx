"use client";

import { useParams } from "next/navigation";
import { InvoiceView } from "@/components/invoices/invoice-view";

export default function InvoicePage() {
  const { id } = useParams<{ id: string }>();
  return id ? <InvoiceView id={id} /> : null;
}
