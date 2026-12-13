// Products & stock moved into Stores → Products.
import { redirect } from "next/navigation";

export default function ProductsPage() {
  redirect("/store/products");
}
