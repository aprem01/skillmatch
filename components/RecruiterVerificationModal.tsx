"use client";

import { useEffect, useState } from "react";
import { Loader2, Mail } from "lucide-react";
import RecruiterProfileForm from "@/components/RecruiterProfileForm";
import {
  VERIFICATION_KEY,
  writeRecruiterBlob,
  loginHrefForHere,
  type RecruiterProfile,
} from "@/lib/recruiter-client";

/**
 * Recruiter gate before contacting a candidate (Caroline 5/22).
 *
 * Until 2026-12-11 this collected an email and promised a verification
 * link that never sent (no email provider), so Linmayu and Caroline were
 * stuck. Verification is now the sign-in itself: logging in with a
 * 6-digit code proves the work email. This modal only has to:
 *   - send a visitor who isn't logged in to /login (and back here), or
 *   - collect company details once for a recruiter who has none.
 */
export function isRecruiterVerified(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const raw = localStorage.getItem(VERIFICATION_KEY);
    if (!raw) return false;
    return JSON.parse(raw).status === "verified";
  } catch {
    return false;
  }
}

/** Re-read the signed-in recruiter from the server into localStorage. */
export async function refreshRecruiterVerification(): Promise<boolean> {
  if (typeof window === "undefined") return false;
  try {
    const res = await fetch("/api/recruiter/status", { credentials: "include" });
    if (res.status === 401) {
      // A pre-Clerk browser can still hold an identity blob with no
      // session behind it. Drop it so pages stop treating it as signed in.
      try { localStorage.removeItem(VERIFICATION_KEY); } catch {}
      return false;
    }
    if (!res.ok) return false;
    const data = await res.json();
    if (data.email) writeRecruiterBlob(data.email, data.profile);
    return !!data.verified;
  } catch {
    return isRecruiterVerified();
  }
}

interface Props {
  open: boolean;
  onClose: () => void;
  /** Called once the recruiter is signed in with company details saved. */
  onVerified: () => void;
}

type Step = "checking" | "login" | "profile" | "waiting" | "error";

export default function RecruiterVerificationModal({ open, onClose, onVerified }: Props) {
  const [step, setStep] = useState<Step>("checking");
  const [email, setEmail] = useState("");
  const [initial, setInitial] = useState<Partial<RecruiterProfile> | null>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setStep("checking");
    (async () => {
      try {
        const res = await fetch("/api/recruiter/status", { credentials: "include" });
        if (cancelled) return;
        if (res.status === 401) {
          setStep("login");
          return;
        }
        const data = await res.json();
        if (!res.ok) throw new Error();
        writeRecruiterBlob(data.email, data.profile);
        if (data.verified && data.profile?.companyName) {
          onVerified();
          return;
        }
        setEmail(data.email);
        setInitial(data.profile);
        // Details saved, approval pending (or refused): an admin decides.
        setStep(data.profile?.companyName && data.status !== "verified" ? "waiting" : "profile");
      } catch {
        if (!cancelled) setStep("error");
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center" style={{ background: "rgba(0, 191, 165, 0.96)" }}>
      <div className="w-full max-w-md mx-4 bg-white rounded-2xl shadow-2xl p-6 sm:p-8 animate-fade-in">
        {step === "checking" && (
          <div className="text-center py-6">
            <Loader2 className="mx-auto animate-spin text-teal" size={28} />
          </div>
        )}

        {step === "login" && (
          <div className="text-center">
            <div className="mx-auto mb-5 w-16 h-16 rounded-full bg-teal/10 flex items-center justify-center">
              <Mail size={28} className="text-teal" strokeWidth={2} />
            </div>
            <h2 className="text-xl sm:text-2xl font-bold text-gray-900 mb-2">
              Only verified recruiters can contact candidates.
            </h2>
            <p className="text-sm text-gray-600 mb-6">
              Log in with your work email and we&apos;ll send you a 6-digit code.
              The Skilmatch team then approves your company.
            </p>
            <div className="flex items-center justify-center gap-3">
              <button type="button" onClick={onClose} className="px-5 py-2.5 rounded-full text-sm font-bold text-gray-600 bg-gray-200 hover:bg-gray-300 transition-colors">
                Cancel
              </button>
              <a href={loginHrefForHere()} className="inline-flex items-center px-6 py-2.5 rounded-full text-sm font-bold text-white bg-teal hover:bg-teal-dark transition-colors">
                Log in to continue
              </a>
            </div>
          </div>
        )}

        {step === "profile" && (
          <>
            <h2 className="text-xl sm:text-2xl font-bold text-gray-900 mb-2">One more step</h2>
            <p className="text-sm text-gray-600 mb-6">
              Candidates see your company name when you contact them.
            </p>
            <RecruiterProfileForm email={email} initial={initial} onCancel={onClose} onSaved={(p) => (p.status === "verified" ? onVerified() : setStep("waiting"))} />
          </>
        )}

        {step === "waiting" && (
          <div className="text-center">
            <h2 className="text-xl sm:text-2xl font-bold text-gray-900 mb-2">Waiting for approval</h2>
            <p className="text-sm text-gray-600 mb-6">
              The Skilmatch team reviews every employer before they can contact candidates.
              We&apos;ll approve your company as soon as we&apos;ve checked it.
            </p>
            <button type="button" onClick={onClose} className="px-5 py-2.5 rounded-full text-sm font-bold text-gray-600 bg-gray-200 hover:bg-gray-300">
              Close
            </button>
          </div>
        )}

        {step === "error" && (
          <div className="text-center">
            <p className="text-sm text-gray-700 mb-6">We couldn&apos;t check your account. Please try again.</p>
            <button type="button" onClick={onClose} className="px-5 py-2.5 rounded-full text-sm font-bold text-gray-600 bg-gray-200 hover:bg-gray-300">
              Close
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
