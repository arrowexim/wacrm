"use client";

// Some Supabase emails (an invite sent from the Supabase dashboard, for
// example) come back with the sign-in in the address's #fragment:
//   https://orchidbird.com/#access_token=…&refresh_token=…&type=invite
// The server never sees a fragment, so without this the person just lands
// on the homepage, not signed in. Here the browser picks it up, signs them
// in, wipes it from the address bar, and sends invites and password
// resets to the "choose a password" page.

import { useEffect } from "react";
import { createClient } from "@/lib/supabase/client";

export function AuthHashHandler() {
  useEffect(() => {
    const hash = window.location.hash;
    if (!hash.includes("access_token=") && !hash.includes("error_description=")) return;
    const p = new URLSearchParams(hash.slice(1));
    // Never leave a sign-in token in the address bar or history.
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
    if (p.get("error_description")) {
      window.location.replace("/login?error=link_invalid");
      return;
    }
    const access_token = p.get("access_token");
    const refresh_token = p.get("refresh_token");
    if (!access_token || !refresh_token) return;
    const type = p.get("type");
    void createClient()
      .auth.setSession({ access_token, refresh_token })
      .then(({ error }) => {
        if (error) window.location.replace("/login?error=link_invalid");
        else window.location.replace(type === "invite" || type === "recovery" ? "/reset-password" : "/home");
      });
  }, []);
  return null;
}
