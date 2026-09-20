/**
 * Who is the recruiter, and which job are we acting on?
 *
 * Caroline 9/20 (#15, #19): both of her worst findings trace here.
 *
 *  - Her Dashboard showed two jobs that were not hers. The loader fell
 *    back to a demo recruiter whenever identity was missing, so she was
 *    shown someone else's postings as if they were her own. Her four real
 *    jobs existed and the API returned them correctly; she was simply
 *    never identified.
 *  - "Request to Interview" failed with "Missing recruiter email or job
 *    identifier" on a job she had just created, because the job id was
 *    read from a localStorage key that only the post-job flow writes.
 *
 * Two rules come out of that:
 *  1. Never substitute demo data for a real recruiter. An unidentified
 *     session must say so, the same reason we do not invent numbers.
 *  2. The job being acted on belongs in the URL, not in localStorage.
 *     A link must be enough to land on the right job's candidates.
 */

export interface RecruiterIdentity {
  email: string;
  companyName: string;
  /** false when we could not establish who this is. Never guess. */
  known: boolean;
}

const VERIFICATION_KEY = "skillmatch_verification";

export function readRecruiterIdentity(): RecruiterIdentity {
  if (typeof window === "undefined") {
    return { email: "", companyName: "", known: false };
  }
  try {
    const raw = localStorage.getItem(VERIFICATION_KEY);
    if (!raw) return { email: "", companyName: "", known: false };
    const v = JSON.parse(raw);
    const email = String(v.workEmail || "").trim().toLowerCase();
    if (!email) return { email: "", companyName: "", known: false };
    let companyName = String(v.companyName || v.company || "").trim();
    if (!companyName) {
      // Derive something readable from the domain rather than showing a
      // blank chip. This is cosmetic, not identity.
      const domain = email.split("@")[1]?.split(".")[0] || "";
      companyName = domain ? domain.charAt(0).toUpperCase() + domain.slice(1) : "";
    }
    return { email, companyName, known: true };
  } catch {
    return { email: "", companyName: "", known: false };
  }
}

/**
 * The job a page is acting on. URL wins over localStorage: a link to a
 * job's candidates must work on its own, and the stored draft is only a
 * convenience for someone who just came from the post-job flow.
 */
export function readActiveJobId(search?: string): string {
  if (typeof window === "undefined") return "";
  const params = new URLSearchParams(search ?? window.location.search);
  const fromUrl = (params.get("jobId") || params.get("job") || "").trim();
  if (fromUrl) return fromUrl;
  try {
    const raw = localStorage.getItem("skillmatch_job");
    if (!raw) return "";
    const j = JSON.parse(raw);
    return String(j.id || j.jobId || "").trim();
  } catch {
    return "";
  }
}

/** Remember the job just posted, so the next screen has context. */
export function rememberActiveJob(job: { id?: string; jobId?: string } | null) {
  if (typeof window === "undefined" || !job) return;
  try {
    const existing = localStorage.getItem("skillmatch_job");
    const base = existing ? JSON.parse(existing) : {};
    localStorage.setItem("skillmatch_job", JSON.stringify({ ...base, ...job }));
  } catch {
    // Non-fatal: the URL is the source of truth.
  }
}
