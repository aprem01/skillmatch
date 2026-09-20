import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

/**
 * PATCH /api/employer/jobs/[id]
 *
 * Caroline 6/27 Round 4: manual close-job with reason capture.
 * Also used for editing other job fields if needed.
 *
 * Body shapes:
 *   { action: "close", reason: string }
 *   { action: "reopen" }
 *   { title?, payMin?, payMax?, location?, description? } — partial edit
 */
export async function PATCH(
  req: Request,
  { params }: { params: { id: string } }
) {
  try {
    const body = await req.json();
    const { action, reason, ...rest } = body;

    if (action === "close") {
      if (!reason || typeof reason !== "string") {
        return NextResponse.json(
          { error: "reason required when closing" },
          { status: 400 }
        );
      }
      await prisma.job.update({
        where: { id: params.id },
        data: {
          isActive: false,
          closedAt: new Date(),
          closedReason: reason,
        },
      });
      // Analytics: capture the close + reason for the product loop.
      await prisma.analyticsEvent
        .create({
          data: {
            event: "employer_job_closed",
            metadata: JSON.stringify({
              jobId: params.id,
              reason,
            }),
          },
        })
        .catch(() => {});
      return NextResponse.json({ ok: true });
    }

    if (action === "reopen") {
      await prisma.job.update({
        where: { id: params.id },
        data: { isActive: true, closedAt: null, closedReason: null },
      });
      return NextResponse.json({ ok: true });
    }

    // Partial edit
    const allowed: Record<string, unknown> = {};
    for (const k of [
      "title",
      "payMin",
      "payMax",
      "location",
      "description",
      "shiftType",
    ]) {
      if (rest[k] !== undefined) allowed[k] = rest[k];
    }
    if (Object.keys(allowed).length === 0) {
      return NextResponse.json({ error: "no editable fields" }, { status: 400 });
    }
    await prisma.job.update({ where: { id: params.id }, data: allowed });
    return NextResponse.json({ ok: true });
  } catch (error) {
    const errMsg = error instanceof Error ? error.message : "unknown";
    console.error("PATCH job error:", errMsg);
    return NextResponse.json({ error: errMsg }, { status: 500 });
  }
}

/**
 * GET /api/employer/jobs/<id>
 *
 * Caroline 9/20 #16/#19: the candidates page could only be entered from
 * the post-job flow, because it read the role from localStorage and
 * bounced to /post-job otherwise. Arriving from the Dashboard's View
 * Candidates had no way to say which job it meant. A job id in the URL
 * now resolves here, so a link is a sufficient entry point.
 */
export async function GET(
  _req: Request,
  { params }: { params: { id: string } }
) {
  try {
    const job = await prisma.job.findUnique({
      where: { id: params.id },
      include: { requiredSkills: { select: { normalizedTerm: true } } },
    });
    if (!job) {
      return NextResponse.json({ error: "job not found" }, { status: 404 });
    }
    return NextResponse.json({
      job: {
        id: job.id,
        role: job.title,
        title: job.title,
        location: job.location,
        payMin: job.payMin,
        payMax: job.payMax,
        payType: job.payType,
        shiftType: job.shiftType,
        requiredSkills: job.requiredSkills.map((s) => s.normalizedTerm),
        optionalSkills: job.optionalSkills,
      },
    });
  } catch (error) {
    const msg = error instanceof Error ? error.message : "unknown";
    console.error("job fetch error:", msg);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
