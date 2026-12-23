"use client";

// After an order is placed the saved basket is emptied.
import { useEffect } from "react";
import { clearCart } from "./basket";

export function ClearCart({ token }: { token: string }) {
  useEffect(() => clearCart(token), [token]);
  return null;
}
