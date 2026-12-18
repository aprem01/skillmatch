import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/admin";

export const dynamic = "force-dynamic";

/**
 * Employer approval (admins only). Since 2026-12-17 an employer can post
 * jobs, pay and contact candidates only after an admin approves them here.
 *
 * GET  → every employer with company details, pending first.
 * POST { email, action: "approve" | "reject" }
 *      reject also closes that employer's open jobs, so PayRanker stops
 *      showing them; approving later does not reopen them.
 */
export async function GET(req: Request) {
  const ok = requireAdmin(req);
  if (ok !== true) return ok;
  const rows = await prisma.recruiterVerification.findMany({
    where: { companyName: { not: "" } },
    select: { workEmail: true, companyName: true, recruiterName: true, jobTitle: true, companyWebsite: true, status: true, verifiedAt: true, createdAt: true, updatedAt: true },
    orderBy: { updatedAt: "desc" },
  });
  const counts = await prisma.job.groupBy({
    by: ["recruiterEmail"],
    where: { isActive: true, recruiterEmail: { in: rows.map((r) => r.workEmail) } },
    _count: { _all: true },
  });
  const open = new Map(counts.map((c) => [c.recruiterEmail, c._count._all]));
  const rank = (s: string) => (s === "pending" ? 0 : s === "verified" ? 1 : 2);
  const recruiters = rows
    .map((r) => ({ ...r, openJobs: open.get(r.workEmail) ?? 0 }))
    .sort((a, b) => rank(a.status) - rank(b.status));
  return NextResponse.json({ recruiters });
}

export async function POST(req: Request) {
  const ok = requireAdmin(req);
  if (ok !== true) return ok;
  let body: { email?: unknown; action?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const action = body.action;
  if (!email || (action !== "approve" && action !== "reject")) {
    return NextResponse.json({ error: "email and action (approve|reject) required" }, { status: 400 });
  }
  const row = await prisma.recruiterVerification.findUnique({ where: { workEmail: email }, select: { companyName: true } });
  if (!row?.companyName?.trim()) {
    return NextResponse.json({ error: "No employer with company details for that email" }, { status: 404 });
  }
  let jobsClosed = 0;
  if (action === "approve") {
    await prisma.recruiterVerification.update({ where: { workEmail: email }, data: { status: "verified", verifiedAt: new Date() } });
  } else {
    await prisma.recruiterVerification.update({ where: { workEmail: email }, data: { status: "rejected", verifiedAt: null } });
    ({ count: jobsClosed } = await prisma.job.updateMany({
      where: { recruiterEmail: email, isActive: true },
      data: { isActive: false, closedAt: new Date(), closedReason: "Employer not approved" },
    }));
  }
  await prisma.analyticsEvent
    .create({ data: { event: "admin_recruiter_" + action, metadata: JSON.stringify({ email, jobsClosed }) } })
    .catch(() => {});
  return NextResponse.json({ ok: true, email, status: action === "approve" ? "verified" : "rejected", jobsClosed });
}
