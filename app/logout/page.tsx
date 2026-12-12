"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useClerk } from "@clerk/nextjs";
import { clearRecruiterStorage } from "@/lib/recruiter-client";

/**
 * /logout — clears every Skilmatch-scoped localStorage key and returns
 * the recruiter to the marketing home. Kept as a page rather than a
 * dropdown handler so the nav item works even without JavaScript
 * enabled on the previous page (the redirect is a client-side
 * `router.replace` since Skilmatch has no server session yet — only
 * localStorage state).
 */
export default function LogoutPage() {
  const router = useRouter();
  const { signOut, loaded } = useClerk();
  useEffect(() => {
    if (!loaded) return;
    clearRecruiterStorage();
    // End both sessions: our cookie, and Clerk's (otherwise /login would
    // sign the recruiter straight back in without a code).
    void fetch("/api/auth/logout", { method: "POST", credentials: "include" })
      .catch(() => {})
      .finally(() => {
        void signOut({ redirectUrl: "/" }).catch(() => router.replace("/"));
      });
  }, [loaded, signOut, router]);
  return (
    <div className="min-h-screen flex items-center justify-center bg-white text-gray-500 text-sm">
      Logging you out…
    </div>
  );
}
