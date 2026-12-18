import { NextResponse } from "next/server";
import { sessionFromCookieHeader } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { PENDING_MESSAGE, REJECTED_MESSAGE } from "@/lib/recruiter-approval";

/**
 * Who is calling this employer API?
 *
 * Until 2026-12-11 every employer route trusted a `recruiterEmail` /
 * `email` the client put in the body or query string, and /jobs even
 * defaulted to a demo account. Identity now comes from the signed
 * skilmatch_session cookie. Clients may still send the email they think
 * they are (the pages do); if it disagrees with the cookie the request is
 * refused rather than silently rebound, so a stale localStorage blob
 * surfaces as a clear error instead of acting on the wrong account.
 */
export type RecruiterAuth = { email: string };

export function requireRecruiter(
  req: Request,
  claimed?: unknown
): RecruiterAuth | NextResponse {
  const session = sessionFromCookieHeader(req.headers.get("cookie"));
  if (!session) {
    return NextResponse.json(
      { error: "Please log in to continue.", code: "not_signed_in" },
      { status: 401 }
    );
  }
  if (typeof claimed === "string" && claimed.trim()) {
    const c = claimed.trim().toLowerCase();
    if (c !== session.email) {
      return NextResponse.json(
        { error: "You're logged in as a different account. Refresh and try again.", code: "account_mismatch" },
        { status: 403 }
      );
    }
  }
  return { email: session.email };
}

export function isAuthError(x: unknown): x is NextResponse {
  return x instanceof NextResponse;
}

export type VerifiedRecruiter = { email: string; companyName: string };

/**
 * A signed-in recruiter who has also finished verification: a confirmed
 * email plus company details an admin has approved
 * (RecruiterVerification.status "verified").
 * Required to post a job, choose a plan or contact a candidate. The pages
 * check this too, but only the server check counts.
 */
export async function requireVerifiedRecruiter(
  req: Request,
  claimed?: unknown
): Promise<VerifiedRecruiter | NextResponse> {
  const who = requireRecruiter(req, claimed);
  if (isAuthError(who)) return who;
  const row = await prisma.recruiterVerification.findUnique({
    where: { workEmail: who.email },
    select: { status: true, companyName: true },
  });
  const companyName = row?.companyName?.trim() ?? "";
  if (companyName && row?.status === "pending") {
    return NextResponse.json({ error: PENDING_MESSAGE, code: "pending_approval" }, { status: 403 });
  }
  if (companyName && row?.status === "rejected") {
    return NextResponse.json({ error: REJECTED_MESSAGE, code: "not_approved" }, { status: 403 });
  }
  if (row?.status !== "verified" || !companyName) {
    return NextResponse.json(
      { error: "Please finish verifying your company first.", code: "not_verified" },
      { status: 403 }
    );
  }
  return { email: who.email, companyName };
}
