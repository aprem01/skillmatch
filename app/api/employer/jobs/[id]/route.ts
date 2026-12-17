import { payProblem } from "@/lib/job-pay";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRecruiter, requireVerifiedRecruiter, isAuthError } from "@/lib/recruiter-session";
import { screenInput, BLOCK_MESSAGE_EMPLOYER } from "@/lib/safety";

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
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const body = await req.json();
    const { action, reason, recruiterEmail, ...rest } = body;

    // Pre-existing IDOR, found while fixing the GET above: this closed and
    // edited jobs by id with no ownership check at all, so anyone could
    // close another employer's posting. Every write is now scoped to the
    // owner, and a non-owner gets the same 404 as a missing job.
    // Anyone signed in may close their own job. Reopening or editing puts
    // content in front of jobseekers, so it needs the same gate as posting.
    const who =
      action === "close"
        ? requireRecruiter(req, recruiterEmail)
        : await requireVerifiedRecruiter(req, recruiterEmail);
    if (isAuthError(who)) return who;
    const owner = who.email;
    const owned = await prisma.job.findFirst({
      where: { id, recruiterEmail: owner },
      select: { id: true },
    });
    if (!owned) {
      return NextResponse.json({ error: "job not found" }, { status: 404 });
    }

    if (action === "close") {
      if (!reason || typeof reason !== "string") {
        return NextResponse.json(
          { error: "reason required when closing" },
          { status: 400 }
        );
      }
      await prisma.job.update({
        where: { id: id },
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
              jobId: id,
              reason,
            }),
          },
        })
        .catch(() => {});
      return NextResponse.json({ ok: true });
    }

    if (action === "reopen") {
      await prisma.job.update({
        where: { id: id },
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
    // An edit can change the pay but never remove it.
    if (allowed.payMin !== undefined || allowed.payMax !== undefined) {
      const now = await prisma.job.findUnique({ where: { id }, select: { payMin: true, payMax: true } });
      const min = allowed.payMin !== undefined ? allowed.payMin : now?.payMin;
      const max = allowed.payMax !== undefined ? allowed.payMax : now?.payMax;
      const badPay = payProblem(min, max);
      if (badPay) return NextResponse.json({ error: "pay_required", message: badPay }, { status: 400 });
    }
    // Same screening as a new post, or an edit could slip past it.
    if (allowed.title !== undefined || allowed.description !== undefined) {
      const current = await prisma.job.findUnique({
        where: { id },
        select: { title: true, description: true },
      });
      const screen = await screenInput({
        input: String(allowed.title ?? current?.title ?? ""),
        context: [String(allowed.description ?? current?.description ?? "").slice(0, 400)].filter(Boolean),
        surface: "employer_role",
      });
      if (screen.verdict !== "allow") {
        return NextResponse.json(
          {
            error: screen.verdict === "block" ? "prohibited_activity" : "needs_clarification",
            message:
              screen.verdict === "block"
                ? BLOCK_MESSAGE_EMPLOYER
                : screen.clarifyPrompt || "Please clarify the legitimate work this role describes.",
          },
          { status: 422 }
        );
      }
    }
    await prisma.job.update({ where: { id: id }, data: allowed });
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
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    // Scoped to the owning recruiter. Without this, any job id returned
    // another employer's posting — pay, location and full skill
    // requirements — to anyone who asked, and ids are enumerable.
    //
    // NOTE: the email is supplied by the client, which matches the
    // pattern already used by /api/employer/interview-request, but it is
    // scoping, not authentication. Skilmatch has no signed session (unlike
    // PayRanker's HMAC cookie). Real sessions are the actual fix and are
    // flagged separately; this stops casual enumeration today.
    const who = requireRecruiter(req, new URL(req.url).searchParams.get("email"));
    if (isAuthError(who)) return who;
    const job = await prisma.job.findFirst({
      where: { id, recruiterEmail: who.email },
      include: { requiredSkills: { where: { skillId: null }, select: { normalizedTerm: true } } },
    });
    if (!job) {
      // Same response whether the job is absent or owned by someone else,
      // so this cannot be used to probe which ids exist.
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
