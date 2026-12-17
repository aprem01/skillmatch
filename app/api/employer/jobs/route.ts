import { payProblem } from "@/lib/job-pay";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRecruiter, requireVerifiedRecruiter, isAuthError } from "@/lib/recruiter-session";
import { screenInput, BLOCK_MESSAGE_EMPLOYER } from "@/lib/safety";
import { jobTagsFromEmployerSkills } from "@/lib/match-engine/employer-tags";
import { DICTIONARY_VERSION, TAGGER_VERSION } from "@/lib/match-engine/version";

export const dynamic = "force-dynamic";

/**
 * GET /api/employer/jobs?email=<recruiterEmail>&status=open|closed
 *
 * Returns the recruiter's jobs (open by default). Powers the
 * Skilmatch dashboard, which used to render hardcoded fixture data.
 *
 * Session-scoped: 401 when not logged in.
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  // Identity is the session, never the query string. The old default to a
  // demo recruiter showed Caroline another company's jobs (9/20 #15).
  const who = requireRecruiter(req, url.searchParams.get("email"));
  if (isAuthError(who)) return who;
  const email = who.email;
  const status = url.searchParams.get("status") === "closed" ? "closed" : "open";

  try {
    const jobs = await prisma.job.findMany({
      where: {
        recruiterEmail: email,
        isActive: status === "open",
      },
      include: {
        // The employer's own words only, not the matching tags beside them.
        requiredSkills: { where: { skillId: null }, select: { normalizedTerm: true } },
        _count: { select: { applications: true } },
      },
      orderBy: { postedAt: "desc" },
    });

    const shaped = jobs.map((j) => ({
      id: j.id,
      title: j.title,
      employer: j.employer,
      location: j.location,
      vertical: j.vertical,
      payMin: j.payMin,
      payMax: j.payMax,
      payType: j.payType,
      shiftType: j.shiftType,
      postedAt: j.postedAt.toISOString(),
      closedAt: j.closedAt?.toISOString() ?? null,
      closedReason: j.closedReason,
      requiredSkills: j.requiredSkills.map((s) => s.normalizedTerm),
      optionalSkills: j.optionalSkills,
      applicationCount: j._count.applications,
    }));

    return NextResponse.json({ jobs: shaped, count: shaped.length });
  } catch (error) {
    const errMsg = error instanceof Error ? error.message : "unknown";
    console.error("list jobs error:", errMsg);
    // Never answer a failed lookup with an empty list and a 200. The
    // dashboard renders that as "No jobs yet", which tells a recruiter
    // their postings are gone when the truth is we could not look. An
    // empty array is a factual claim; a failure has to look like one.
    return NextResponse.json(
      { error: "could not load jobs", detail: errMsg },
      { status: 503 }
    );
  }
}

/**
 * POST /api/employer/jobs
 *
 * Persists a new Job row + its required skills. Called by /post-job
 * on submission so the dashboard sees the new posting.
 *
 * Body:
 *   {
 *     recruiterEmail: string,
 *     role: string,
 *     location: string,
 *     vertical?: string,
 *     description?: string,
 *     payMin: number (hourly cents),
 *     payMax: number (hourly cents),
 *     payType: "hourly" | "salary" | "contract",
 *     shiftType: string,
 *     requiredSkills: string[],
 *     optionalSkills: string[],
 *   }
 */
export async function POST(req: Request) {
  try {
    const body = await req.json();
    const {
      recruiterEmail,
      role,
      location,
      vertical,
      description,
      payMin,
      payMax,
      payType,
      shiftType,
      requiredSkills,
      optionalSkills,
    } = body;

    const who = await requireVerifiedRecruiter(req, recruiterEmail);
    if (isAuthError(who)) return who;
    if (!role || !location) {
      return NextResponse.json(
        { error: "role, location required" },
        { status: 400 }
      );
    }
    const badPay = payProblem(payMin, payMax);
    if (badPay) {
      return NextResponse.json({ error: "pay_required", message: badPay }, { status: 400 });
    }

    // Caroline 9/4 Round 9: prohibited-activity screening via the shared
    // safety module (fast-path + protective allowlist + AI context).
    // The role title is screened with the full skill list as context so
    // an innocuous title can't hide illicit required skills, and vice
    // versa. Any block rejects the posting before DB insert.
    const allSkills: string[] = [
      ...(Array.isArray(requiredSkills) ? requiredSkills : []),
      ...(Array.isArray(optionalSkills) ? optionalSkills : []),
    ].filter((t): t is string => typeof t === "string" && t.trim().length > 0);
    const roleScreen = await screenInput({
      input: role,
      context: [...allSkills, ...(description ? [String(description).slice(0, 400)] : [])],
      surface: "employer_role",
    });
    if (roleScreen.verdict !== "allow") {
      return NextResponse.json(
        {
          error: roleScreen.verdict === "block" ? "prohibited_activity" : "needs_clarification",
          message:
            roleScreen.verdict === "block"
              ? BLOCK_MESSAGE_EMPLOYER
              : roleScreen.clarifyPrompt ||
                "Please clarify the legitimate work this role describes before posting.",
        },
        { status: 422 }
      );
    }
    // Screen each skill individually with the role + other skills as context.
    for (const sk of allSkills) {
      const r = await screenInput({
        input: sk,
        context: [role, ...allSkills.filter((x) => x !== sk)],
        surface: "employer_skill",
        skipAI: true, // fast-path only per-skill; role screen above already ran AI
      });
      if (r.verdict === "block") {
        return NextResponse.json(
          { error: "prohibited_activity", message: BLOCK_MESSAGE_EMPLOYER },
          { status: 422 }
        );
      }
    }

    const strings = (v: unknown): string[] =>
      Array.isArray(v) ? v.filter((t): t is string => typeof t === "string" && t.trim().length > 0) : [];
    const required = strings(requiredSkills);
    const optional = strings(optionalSkills);
    // PayRanker only matches on tagged skills. Tag now, from the employer's
    // own list, so workers see the job at once instead of after the next
    // tagging run. If nothing maps, leave it for that run.
    const { tags } = jobTagsFromEmployerSkills(required, optional);

    // One nested write: a job can never be saved without its skills.
    const created = await prisma.job.create({
      data: {
        title: role,
        // From the verified profile, never the request: jobseekers see it.
        employer: who.companyName,
        source: "employer",
        location,
        vertical: vertical || "other",
        description: description || "",
        // Exactly what the employer entered, checked by payProblem above.
        payMin: Math.round(payMin),
        payMax: Math.round(payMax ?? payMin),
        payType: payType || "hourly",
        shiftType: shiftType || "full_time",
        isActive: true,
        recruiterEmail: who.email,
        optionalSkills: optional,
        ...(tags.length > 0
          ? { taggedVersion: TAGGER_VERSION * 1000 + DICTIONARY_VERSION, taggedAt: new Date() }
          : {}),
        requiredSkills: {
          create: [
            ...required.map((s) => ({
              normalizedTerm: s,
              proficiencyLevel: "intermediate",
              isRequired: true,
            })),
            ...tags.map((t) => ({
              normalizedTerm: t.evidence ?? t.skillId,
              proficiencyLevel: "unspecified",
              isRequired: t.importance === "required",
              skillId: t.skillId,
              importance: t.importance,
              evidence: t.evidence,
              taggerVersion: TAGGER_VERSION,
            })),
          ],
        },
      },
    });

    return NextResponse.json({ ok: true, jobId: created.id });
  } catch (error) {
    const errMsg = error instanceof Error ? error.message : "unknown";
    console.error("create job error:", errMsg);
    return NextResponse.json({ error: errMsg }, { status: 500 });
  }
}
