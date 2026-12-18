import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { isPersonalEmail } from "@/lib/personal-email";
import { requireRecruiter, isAuthError } from "@/lib/recruiter-session";
import { statusAfterProfileSave } from "@/lib/recruiter-approval";

export const dynamic = "force-dynamic";

/**
 * POST /api/auth/profile — save the signed-in recruiter's company details.
 *
 * The email comes from the session cookie, never the body, and Clerk has
 * proved it. That proves the address, not the company: since 2026-12-17
 * only an admin approves an employer (/api/admin/recruiters), so a new or
 * changed company is saved as "pending".
 *
 * Body: { companyName, recruiterName, jobTitle, companyWebsite? }
 */
function clean(v: unknown, max = 120): string {
  return typeof v === "string" ? v.trim().slice(0, max) : "";
}

export async function POST(req: Request) {
  const who = requireRecruiter(req);
  if (isAuthError(who)) return who;
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const companyName = clean(body.companyName);
  const recruiterName = clean(body.recruiterName);
  const jobTitle = clean(body.jobTitle, 60);
  const companyWebsite = clean(body.companyWebsite, 300) || null;
  if (!companyName || !recruiterName || !jobTitle) {
    return NextResponse.json(
      { error: "Company name, your name and job title are required." },
      { status: 400 }
    );
  }
  if (!companyWebsite && isPersonalEmail(who.email)) {
    return NextResponse.json(
      { error: "We need your company website when you use a personal email." },
      { status: 400 }
    );
  }
  if (companyWebsite && !/^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(companyWebsite)) {
    return NextResponse.json({ error: "Company website must start with http:// or https://" }, { status: 400 });
  }
  const current = await prisma.recruiterVerification.findUnique({
    where: { workEmail: who.email },
    select: { status: true, companyName: true, companyWebsite: true },
  });
  const status = statusAfterProfileSave(current, { companyName, companyWebsite });
  const row = await prisma.recruiterVerification.upsert({
    where: { workEmail: who.email },
    create: {
      workEmail: who.email,
      companyName,
      recruiterName,
      jobTitle,
      companyWebsite,
      status: "pending",
    },
    // This path may lower a status, never raise one: an unchanged company
    // leaves status alone, so it can't undo an admin's revoke mid-save.
    update: {
      companyName, recruiterName, jobTitle, companyWebsite,
      ...(status === "verified" ? {} : { status: "pending", verifiedAt: null }),
    },
    select: { companyName: true, recruiterName: true, jobTitle: true, companyWebsite: true, status: true },
  });
  return NextResponse.json({ ok: true, email: who.email, profile: row });
}
