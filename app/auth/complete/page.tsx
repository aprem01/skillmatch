"use client";

import { Suspense, useEffect, useState } from "react";
import { useAuth } from "@clerk/nextjs";
import { useRouter, useSearchParams } from "next/navigation";
import { Loader2 } from "lucide-react";
import SkillmatchHeader from "@/components/SkillmatchHeader";
import RecruiterProfileForm from "@/components/RecruiterProfileForm";
import { safeReturnTo } from "@/lib/return-to";
import { writeRecruiterBlob } from "@/lib/recruiter-client";

/**
 * /auth/complete — the hop between Clerk and Skilmatch. Trades the Clerk
 * session for skilmatch_session, mirrors the recruiter into localStorage,
 * and asks for company details once if this is a new recruiter.
 */
type Step = "working" | "profile" | "not-signed-in" | "failed";

function CompleteInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { isLoaded, isSignedIn } = useAuth();
  const [step, setStep] = useState<Step>("working");
  const [email, setEmail] = useState("");
  const [initial, setInitial] = useState<Record<string, string> | null>(null);
  const [attempt, setAttempt] = useState(0);
  const dest = safeReturnTo(searchParams.get("returnTo")) || "/dashboard";

  useEffect(() => {
    if (!isLoaded) return;
    if (!isSignedIn) {
      setStep("not-signed-in");
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/auth/session", { method: "POST", credentials: "include" });
        if (res.status === 401) {
          if (!cancelled) setStep("not-signed-in");
          return;
        }
        const data = await res.json();
        if (!res.ok || !data.email) throw new Error(data.error || `HTTP ${res.status}`);
        writeRecruiterBlob(data.email, data.profile);
        if (cancelled) return;
        setEmail(data.email);
        setInitial(data.profile);
        if (data.needsProfile) setStep("profile");
        else router.replace(dest);
      } catch {
        if (!cancelled) setStep("failed");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isLoaded, isSignedIn, attempt, router, dest]);

  return (
    <div className="min-h-screen bg-[#FAFAF8]">
      <SkillmatchHeader />
      <main className="max-w-md mx-auto px-6 pt-12 pb-16">
        {step === "working" && (
          <div className="text-center pt-6">
            <Loader2 className="mx-auto mb-4 animate-spin text-teal" size={28} />
            <p className="text-gray-600" aria-live="polite">Signing you in…</p>
          </div>
        )}
        {step === "profile" && (
          <>
            <h1 className="text-2xl font-bold text-gray-900 mb-2">Tell us about your company</h1>
            <p className="text-sm text-gray-600 mb-6">
              Candidates see your company name when you contact them. One time only.
            </p>
            <RecruiterProfileForm email={email} initial={initial} onSaved={() => router.replace(dest)} />
          </>
        )}
        {step === "not-signed-in" && (
          <div className="text-center pt-6">
            <h1 className="text-2xl font-bold text-gray-900 mb-2">Sign-in didn&apos;t finish</h1>
            <p className="text-sm text-gray-600 mb-6">Your code may have expired. Start again and we&apos;ll send a new one.</p>
            <a href={`/login?returnTo=${encodeURIComponent(dest)}`} className="inline-flex rounded-xl bg-skTeal px-6 py-3 font-semibold text-white hover:opacity-90">
              Back to log in
            </a>
          </div>
        )}
        {step === "failed" && (
          <div className="text-center pt-6">
            <h1 className="text-2xl font-bold text-gray-900 mb-2">Something went wrong</h1>
            <p className="text-sm text-gray-600 mb-6">You&apos;re verified, but we couldn&apos;t finish setting up your session.</p>
            <button type="button" onClick={() => { setStep("working"); setAttempt((n) => n + 1); }} className="inline-flex rounded-xl bg-skTeal px-6 py-3 font-semibold text-white hover:opacity-90">
              Try again
            </button>
          </div>
        )}
      </main>
    </div>
  );
}

export default function AuthCompletePage() {
  return (
    <Suspense>
      <CompleteInner />
    </Suspense>
  );
}
