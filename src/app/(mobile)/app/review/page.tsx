"use client";

import { useState } from "react";
import { ReviewView } from "@/components/mail/mail-agents";

// Replies written by the mail agents, waiting for a one-tap check.
export default function MobileReview() {
  const [, setCount] = useState(0);
  return <div className="-mx-4 -mt-2"><ReviewView onCount={setCount} /></div>;
}
