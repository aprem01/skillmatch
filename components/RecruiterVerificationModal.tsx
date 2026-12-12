"use client";

import { useState, useEffect } from "react";
import { ArrowRight, Mail, Loader2 } from "lucide-react";

const STORAGE_KEY = "skillmatch_verification";

const PERSONAL_EMAIL_DOMAINS = [
  "gmail.com",
  "yahoo.com",
  "outlook.com",
  "hotmail.com",
  "icloud.com",
  "aol.com",
  "live.com",
  "proton.me",
  "protonmail.com",
];

const JOB_TITLES = [
  "Recruiter",
  "HR Manager",
  "Hiring Manager",
  "Talent Acquisition Manager",
  "CEO / Founder",
  "Other",
];

interface VerificationData {
  companyName: string;
  recruiterName: string;
  workEmail: string;
  jobTitle: string;
  companyWebsite?: string;
  status: "pending" | "verified";
  submittedAt: string;
  verifiedAt?: string;
}

export function isRecruiterVerified(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return false;
    const data: VerificationData = JSON.parse(raw);
    return data.status === "verified";
  } catch {
    return false;
  }
}

/**
 * Hit /api/recruiter/status to refresh the cached verification state.
 * Called by the candidates page after the magic-link returns with
 * ?verified=1.
 */
export async function refreshRecruiterVerification(
  email?: string
): Promise<boolean> {
  if (typeof window === "undefined") return false;
  let target = email;
  if (!target) {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) target = (JSON.parse(raw) as VerificationData).workEmail;
    } catch {}
  }
  if (!target) return false;
  try {
    const res = await fetch(
      `/api/recruiter/status?email=${encodeURIComponent(target)}`
    );
    const data = await res.json();
    if (data.verified) {
      const raw = localStorage.getItem(STORAGE_KEY);
      const merged: VerificationData = raw
        ? JSON.parse(raw)
        : ({
            companyName: "",
            recruiterName: "",
            workEmail: target,
            jobTitle: "",
            status: "pending",
            submittedAt: new Date().toISOString(),
          } as VerificationData);
      merged.status = "verified";
      merged.verifiedAt = new Date().toISOString();
      localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
      return true;
    }
    return false;
  } catch {
    return isRecruiterVerified();
  }
}

interface Props {
  open: boolean;
  onClose: () => void;
  /** Called when verification is complete + email confirmed. */
  onVerified: () => void;
}

export default function RecruiterVerificationModal({
  open,
  onClose,
  onVerified,
}: Props) {
  // Form state
  const [companyName, setCompanyName] = useState("");
  const [recruiterName, setRecruiterName] = useState("");
  const [workEmail, setWorkEmail] = useState("");
  const [jobTitle, setJobTitle] = useState("");
  const [companyWebsite, setCompanyWebsite] = useState("");

  // Flow state
  const [step, setStep] = useState<"form" | "email-sent" | "verifying">("form");
  const [error, setError] = useState<string | null>(null);
  // Caroline 12/11: the modal said "Check your email" unconditionally.
  // /api/recruiter/send-verification answers `fallback: true` when no
  // provider is configured, meaning it never even created a token — so
  // claiming an email is on its way sends people to an empty inbox and
  // then to a Resend button that cannot help. Track what the server
  // actually did and show that instead.
  const [emailConfigured, setEmailConfigured] = useState(true);
  const [resendState, setResendState] = useState<"idle" | "sending" | "sent">(
    "idle"
  );

  // Reset state when modal opens
  useEffect(() => {
    if (open) {
      setStep("form");
      setError(null);
    }
  }, [open]);

  if (!open) return null;

  const emailDomain = workEmail.split("@")[1]?.toLowerCase().trim() || "";
  const isPersonalEmail =
    !!emailDomain && PERSONAL_EMAIL_DOMAINS.includes(emailDomain);
  const requiresWebsite = isPersonalEmail;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    // Basic validation
    if (!companyName.trim() || !recruiterName.trim() || !jobTitle) {
      setError("Please fill in all required fields.");
      return;
    }
    if (!workEmail.includes("@") || !emailDomain.includes(".")) {
      setError("Please enter a valid email address.");
      return;
    }
    if (requiresWebsite && !companyWebsite.trim()) {
      setError(
        "We need your company website to verify accounts using a personal email."
      );
      return;
    }

    // Persist as pending (client-side cache; the server also writes a
    // RecruiterVerification row inside the API call below).
    const data: VerificationData = {
      companyName: companyName.trim(),
      recruiterName: recruiterName.trim(),
      workEmail: workEmail.trim().toLowerCase(),
      jobTitle,
      companyWebsite: companyWebsite.trim() || undefined,
      status: "pending",
      submittedAt: new Date().toISOString(),
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));

    const sent = await postVerification(data);
    if (sent === "error") return;

    setStep("email-sent");
  }

  /**
   * POST the verification request. Shared by first submit and Resend so
   * the two can never drift — the original Resend button was a no-op
   * stub, which is why "Resend" did nothing at all for Caroline 12/11.
   *
   * Returns "error" only for a failure worth stopping on; a configured
   * provider that refused is surfaced through setError, while an
   * unconfigured one is recorded via setEmailConfigured(false) and still
   * lets the flow continue to the (honest) waiting step.
   */
  async function postVerification(
    data: VerificationData
  ): Promise<"sent" | "unconfigured" | "error"> {
    try {
      const res = await fetch("/api/recruiter/send-verification", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          companyName: data.companyName,
          recruiterName: data.recruiterName,
          workEmail: data.workEmail,
          jobTitle: data.jobTitle,
          companyWebsite: data.companyWebsite,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || "Could not send the verification email.");
        return "error";
      }
      if (json.fallback) {
        setEmailConfigured(false);
        return "unconfigured";
      }
      setEmailConfigured(true);
      return "sent";
    } catch {
      // Network failure. Don't claim delivery; let the waiting step show
      // the unconfigured copy, which offers a path that works.
      setEmailConfigured(false);
      return "unconfigured";
    }
  }

  async function handleResendEmail() {
    setError(null);
    setResendState("sending");
    const data: VerificationData = {
      companyName: companyName.trim(),
      recruiterName: recruiterName.trim(),
      workEmail: workEmail.trim().toLowerCase(),
      jobTitle,
      companyWebsite: companyWebsite.trim() || undefined,
      status: "pending",
      submittedAt: new Date().toISOString(),
    };
    await postVerification(data);
    setResendState("sent");
  }

  function handleEditEmail() {
    setStep("form");
  }

  function simulateVerificationClick() {
    // For MVP — simulates user clicking the email verification link.
    // In production, this happens via a separate page or polling.
    setStep("verifying");
    setTimeout(() => {
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) {
          const data: VerificationData = JSON.parse(raw);
          data.status = "verified";
          data.verifiedAt = new Date().toISOString();
          localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
        }
      } catch {}
      onVerified();
    }, 800);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center"
      style={{ background: "rgba(0, 191, 165, 0.96)" }}
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-md mx-4 bg-white rounded-2xl shadow-2xl p-6 sm:p-8 animate-fade-in">
        {/* ─── STEP 1: FORM ─────────────────────────────────────── */}
        {step === "form" && (
          <>
            <h2 className="text-xl sm:text-2xl font-bold text-gray-900 mb-2">
              Only verified recruiters can contact candidates.
            </h2>
            <p className="text-sm text-gray-600 mb-6">
              This helps ensure candidates only hear from real recruiters.
            </p>

            <div className="bg-gray-50 rounded-xl p-4 mb-5">
              <p className="text-sm font-bold text-gray-900">
                Verify your account
              </p>
              <p className="text-xs text-gray-500">Takes 1-2 minutes</p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-gray-600 mb-1">
                  Company Name
                </label>
                <input
                  type="text"
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl border-2 border-gray-200 bg-white focus:outline-none focus:border-teal text-sm"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-gray-600 mb-1">
                  Recruiter Name
                </label>
                <input
                  type="text"
                  value={recruiterName}
                  onChange={(e) => setRecruiterName(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl border-2 border-gray-200 bg-white focus:outline-none focus:border-teal text-sm"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-gray-600 mb-1">
                  Work Email
                </label>
                <input
                  type="email"
                  value={workEmail}
                  onChange={(e) => setWorkEmail(e.target.value)}
                  placeholder="you@company.com"
                  className="w-full px-4 py-2.5 rounded-xl border-2 border-gray-200 bg-white focus:outline-none focus:border-teal text-sm"
                  required
                />
                {requiresWebsite && (
                  <p className="text-xs text-amber-600 mt-1.5">
                    Personal email detected — please add your company website
                    below.
                  </p>
                )}
              </div>

              {/* Conditional: company website if personal email */}
              {requiresWebsite && (
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-gray-600 mb-1">
                    Company Website
                  </label>
                  <input
                    type="url"
                    value={companyWebsite}
                    onChange={(e) => setCompanyWebsite(e.target.value)}
                    placeholder="https://yourcompany.com"
                    className="w-full px-4 py-2.5 rounded-xl border-2 border-gray-200 bg-white focus:outline-none focus:border-teal text-sm"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-gray-600 mb-1">
                  Job Title
                </label>
                <select
                  value={jobTitle}
                  onChange={(e) => setJobTitle(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl border-2 border-gray-200 bg-white focus:outline-none focus:border-teal text-sm appearance-none cursor-pointer"
                  required
                >
                  <option value="">Select your role…</option>
                  {JOB_TITLES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>

              {error && (
                <p className="text-sm text-red-600 font-medium">{error}</p>
              )}

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-5 py-2.5 rounded-full text-sm font-bold text-gray-600 bg-gray-200 hover:bg-gray-300 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-6 py-2.5 rounded-full text-sm font-bold text-white bg-teal hover:bg-teal-dark transition-colors"
                >
                  Continue <ArrowRight size={14} />
                </button>
              </div>
            </form>
          </>
        )}

        {/* ─── STEP 2: EMAIL SENT WAITING ─────────────────────────── */}
        {step === "email-sent" && (
          <div className="text-center">
            <div className="mx-auto mb-5 w-16 h-16 rounded-full bg-teal/10 flex items-center justify-center">
              <Mail size={28} className="text-teal" strokeWidth={2} />
            </div>

            {emailConfigured ? (
              <>
                <h2 className="text-xl sm:text-2xl font-bold text-gray-900 mb-2">
                  Check your email to verify
                </h2>
                <p className="text-sm text-gray-600">
                  We sent a verification link to:
                </p>
                <p className="text-sm font-bold text-gray-900 mb-4 break-all">
                  {workEmail}
                </p>
                <p className="text-xs text-gray-500 italic mb-6">
                  Once verified, this page will update automatically.
                </p>
              </>
            ) : (
              <>
                <h2 className="text-xl sm:text-2xl font-bold text-gray-900 mb-2">
                  We can&apos;t email your link yet
                </h2>
                <p className="text-sm text-gray-600 mb-4">
                  Your request is saved for{" "}
                  <span className="font-bold text-gray-900 break-all">
                    {workEmail}
                  </span>
                  , but automatic verification emails aren&apos;t switched on
                  yet &mdash; nothing will arrive in your inbox.
                </p>
                <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-left mb-6">
                  <p className="text-xs text-amber-800">
                    Email us from this address and we&apos;ll verify you by
                    hand, usually the same day.
                  </p>
                  <a
                    href={`mailto:hello@skilmatch.io?subject=${encodeURIComponent(
                      "Verify my Skilmatch account"
                    )}&body=${encodeURIComponent(
                      `Please verify my Skilmatch account.\n\nWork email: ${workEmail}\nCompany: ${companyName}\n`
                    )}`}
                    className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-amber-900 px-3 py-2 text-xs font-semibold text-white hover:bg-amber-800"
                  >
                    Email hello@skilmatch.io <ArrowRight size={13} />
                  </a>
                </div>
              </>
            )}

            <div className="space-y-3 text-left">
              {emailConfigured && (
                <div className="flex items-center justify-between bg-gray-50 rounded-xl p-3">
                  <span className="text-sm text-gray-600">
                    {resendState === "sent"
                      ? "Sent again — check your inbox."
                      : "Did not receive an email?"}
                  </span>
                  <button
                    onClick={handleResendEmail}
                    disabled={resendState === "sending"}
                    className="text-sm font-bold text-teal hover:underline disabled:opacity-50"
                  >
                    {resendState === "sending" ? "Sending…" : "Resend"}
                  </button>
                </div>
              )}

              <div className="flex items-center justify-between bg-gray-50 rounded-xl p-3">
                <span className="text-sm text-gray-600">Wrong email?</span>
                <button
                  onClick={handleEditEmail}
                  className="text-sm font-bold text-teal hover:underline"
                >
                  Edit
                </button>
              </div>
            </div>

            {/* Dev-only shortcut for MVP — simulates clicking the email link */}
            <button
              onClick={simulateVerificationClick}
              className="mt-6 w-full py-2.5 rounded-full text-xs font-semibold text-gray-500 bg-gray-100 hover:bg-gray-200 transition-colors"
            >
              [Demo] I clicked the link — continue
            </button>
          </div>
        )}

        {/* ─── STEP 3: VERIFYING SPINNER ──────────────────────────── */}
        {step === "verifying" && (
          <div className="text-center py-8">
            <Loader2 className="w-10 h-10 mx-auto mb-4 text-teal animate-spin" />
            <p className="text-sm font-medium text-gray-600">
              Verifying your account…
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
