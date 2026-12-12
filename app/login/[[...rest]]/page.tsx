"use client";

import { Suspense } from "react";
import { SignIn } from "@clerk/nextjs";
import { useSearchParams } from "next/navigation";
import SkillmatchHeader from "@/components/SkillmatchHeader";
import { safeReturnTo } from "@/lib/return-to";

/**
 * /login — recruiters sign in or sign up with their work email and a
 * 6-digit code. Clerk sends the code itself, so this works with no email
 * provider of ours. Replaces the emailed verification link that never
 * arrived (Linmayu, Caroline, 12/11) and the token-gated test helper.
 */
function LoginInner() {
  const searchParams = useSearchParams();
  const returnTo = safeReturnTo(searchParams.get("returnTo"));
  const dest = `/auth/complete${returnTo ? `?returnTo=${encodeURIComponent(returnTo)}` : ""}`;
  return (
    <div className="min-h-screen bg-[#FAFAF8]">
      <SkillmatchHeader />
      <main className="max-w-md mx-auto px-6 pt-12 pb-16">
        <h1 className="text-3xl font-bold text-gray-900 mb-2">Log in or sign up</h1>
        <p className="text-gray-600 mb-8">
          Enter your work email and we&apos;ll send you a 6-digit code. No password.
        </p>
        <SignIn
          path="/login"
          routing="path"
          withSignUp
          forceRedirectUrl={dest}
          signUpForceRedirectUrl={dest}
          fallback={<p className="text-sm text-gray-500" aria-live="polite">Loading sign-in…</p>}
        />
      </main>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginInner />
    </Suspense>
  );
}
