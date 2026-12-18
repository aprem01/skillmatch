import { NextResponse } from "next/server";
import { auth, clerkClient } from "@clerk/nextjs/server";
import { prisma } from "@/lib/prisma";
import { signSessionCookie, SESSION_COOKIE, SESSION_COOKIE_OPTIONS } from "@/lib/session";
import { isValidWorkEmail } from "@/lib/recruiter-tokens";

export const dynamic = "force-dynamic";

/**
 * POST /api/auth/session — turn a Clerk sign-in into a Skilmatch session.
 *
 * Clerk proved the recruiter owns the email (6-digit code). That is exactly
 * what the old emailed verification link was for — and that link never
 * sent, because there is no email provider. So: a Clerk-verified address
 * IS a verified recruiter address. But a PENDING row's company details
 * were typed by whoever submitted the address before anyone proved they
 * owned it, so they are never promoted here: the signed-in owner sees them
 * pre-filled and must confirm through /api/auth/profile, the only place a
 * row becomes verified.
 *
 * This is the ONLY place the skilmatch_session cookie is minted.
 */
export async function POST() {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: "Not signed in" }, { status: 401 });
    }
    const client = await clerkClient();
    const clerkUser = await client.users.getUser(userId);
    const verified = clerkUser.emailAddresses.filter(
      (e) => e.verification?.status === "verified"
    );
    const primary =
      verified.find((e) => e.id === clerkUser.primaryEmailAddressId) ?? verified[0];
    const email = primary?.emailAddress?.trim().toLowerCase();
    if (!email || !isValidWorkEmail(email)) {
      return NextResponse.json(
        { error: "Your account has no usable verified email address." },
        { status: 422 }
      );
    }

    const row = await prisma.recruiterVerification.findUnique({
      where: { workEmail: email },
      select: { companyName: true, recruiterName: true, jobTitle: true, companyWebsite: true, status: true },
    });

    const { value, expires } = signSessionCookie(email);
    const res = NextResponse.json({
      ok: true,
      email,
      profile: row,
      // Details saved once are enough; approval itself is an admin's job.
      needsProfile: !row?.companyName?.trim(),
    });
    res.cookies.set(SESSION_COOKIE, value, { ...SESSION_COOKIE_OPTIONS, expires });
    return res;
  } catch (error) {
    console.error("auth/session error:", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
