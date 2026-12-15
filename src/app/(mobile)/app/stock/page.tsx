import { redirect } from "next/navigation";

// Old link: Products now lives at /app/products.
export default function MobileStock() {
  redirect("/app/products");
}
