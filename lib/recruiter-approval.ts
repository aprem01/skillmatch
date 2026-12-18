/**
 * Only a Skilmatch admin can make an employer "verified" (Prem, 2026-12-17).
 * A recruiter's own form can save details, never approve them.
 *
 * status: "pending" → waiting for an admin; "verified" → approved;
 * "rejected" → an admin said no (or revoked an approval).
 */
export type ApprovalStatus = "pending" | "verified" | "rejected";

const norm = (v: string | null | undefined) => (v ?? "").trim().toLowerCase().replace(/\/+$/, "");

/**
 * The status after a recruiter saves their company details. An approval is
 * for a named company: changing the name or website sends it back to review.
 */
export function statusAfterProfileSave(
  current: { status: string; companyName: string; companyWebsite: string | null } | null,
  next: { companyName: string; companyWebsite: string | null }
): ApprovalStatus {
  if (!current || current.status !== "verified") return "pending";
  const same = norm(current.companyName) === norm(next.companyName) && norm(current.companyWebsite) === norm(next.companyWebsite);
  return same ? "verified" : "pending";
}

export const PENDING_MESSAGE =
  "Your company is waiting for approval by the Skilmatch team. You can post jobs and contact candidates once it's approved.";
export const REJECTED_MESSAGE =
  "Your company wasn't approved for Skilmatch. Please contact us if you think this is a mistake.";
