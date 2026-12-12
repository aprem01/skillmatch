import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { sessionFromCookieHeader } from "@/lib/session";

export const dynamic = "force-dynamic";

/**
 * GET /api/recruiter/status — who am I, and am I a verified recruiter?
 *
 * Session-scoped since the Clerk migration: it answers only for the
 * signed-in recruiter, so it can return their own profile fields without
 * becoming an enumeration endpoint (the old ?email= form could be asked
 * about anyone). 401 when there is no session.
 */
export async function GET(req: Request) {
  const session = sessionFromCookieHeader(req.headers.get("cookie"));
  if (!session) {
    return NextResponse.json({ signedIn: false, verified: false }, { status: 401 });
  }
  try {
    const row = await prisma.recruiterVerification.findUnique({
      where: { workEmail: session.email },
      select: { companyName: true, recruiterName: true, jobTitle: true, companyWebsite: true, status: true, verifiedAt: true },
    });
    return NextResponse.json({
      signedIn: true,
      email: session.email,
      verified: row?.status === "verified",
      status: row?.status ?? null,
      profile: row,
    });
  } catch (error) {
    console.error("recruiter status error:", error instanceof Error ? error.message : error);
    return NextResponse.json({ signedIn: true, verified: false, error: "Internal error" }, { status: 500 });
  }
}
