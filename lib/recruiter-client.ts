"use client";

/**
 * Client-side mirror of the signed-in recruiter, kept in the same
 * localStorage blob (skillmatch_verification) every page already reads via
 * readRecruiterIdentity(). The server is the source of truth: this is
 * written only from /api/auth/session, /api/auth/profile or
 * /api/recruiter/status responses.
 */
export const VERIFICATION_KEY = "skillmatch_verification";

export interface RecruiterProfile {
  companyName: string;
  recruiterName: string;
  jobTitle: string;
  companyWebsite?: string | null;
  status?: string | null;
}

export function writeRecruiterBlob(email: string, profile: RecruiterProfile | null) {
  try {
    if (!profile) {
      localStorage.setItem(
        VERIFICATION_KEY,
        JSON.stringify({ workEmail: email, companyName: "", recruiterName: "", jobTitle: "", status: "pending" })
      );
      return;
    }
    localStorage.setItem(
      VERIFICATION_KEY,
      JSON.stringify({
        workEmail: email,
        companyName: profile.companyName,
        recruiterName: profile.recruiterName,
        jobTitle: profile.jobTitle,
        companyWebsite: profile.companyWebsite || undefined,
        status: profile.status === "verified" ? "verified" : "pending",
        verifiedAt: new Date().toISOString(),
      })
    );
  } catch {}
}

export function clearRecruiterStorage() {
  const sweep = (store: Storage) => {
    const doomed: string[] = [];
    for (let i = 0; i < store.length; i++) {
      const k = store.key(i);
      if (k && k.startsWith("skillmatch_")) doomed.push(k);
    }
    for (const k of doomed) store.removeItem(k);
  };
  try { sweep(localStorage); } catch {}
  try { sweep(sessionStorage); } catch {}
}

/** Where to send someone who must log in first, coming back here after. */
export function loginHrefForHere(): string {
  const here = `${window.location.pathname}${window.location.search}`;
  return `/login?returnTo=${encodeURIComponent(here)}`;
}
