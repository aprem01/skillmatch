import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { classifySkillCluster } from "@/lib/taxonomy";
import { expandWithSynonyms } from "@/lib/equivalencies";
import { expandWithAliases } from "@/lib/skill-aliases";
import { expandWithConcepts } from "@/lib/skill-concepts.generated";

export const dynamic = "force-dynamic";

interface Candidate {
  handle: string;
  matchScore: number;
  matchedRequired: string[];
  matchedOptional: string[];
  missingRequired: string[];
  missingOptional: string[];
  totalRequired: number;
  totalOptional: number;
  /** "real" = pulled from UserSkill table; "mock" = generated for demo */
  source: "real" | "mock";
}

/** Fire-and-forget analytics log — never blocks user response */
async function logEvent(event: string, metadata: Record<string, unknown>) {
  try {
    await prisma.analyticsEvent.create({
      data: { event, metadata: JSON.stringify(metadata) },
    });
  } catch {
    // analytics never blocks the user flow
  }
}

export async function POST(req: Request) {
  const startTime = Date.now();
  try {
    const { requiredSkills, optionalSkills, role } = await req.json();
    const required: string[] = requiredSkills || [];
    const optional: string[] = optionalSkills || [];

    // ── Real candidates only (Caroline 8/26 Round 8 rule) ──────────
    // Query the shared UserSkill pool. FPO / mock candidates must never
    // be presented as real matches — the recruiter sees a proper empty
    // state instead. generateMockCandidates() is kept for explicit UI
    // testing but is gated behind NEXT_PUBLIC_ALLOW_MOCK_CANDIDATES.
    const realCandidates = await queryRealCandidates(required, optional);
    const allowMock =
      process.env.NEXT_PUBLIC_ALLOW_MOCK_CANDIDATES === "1" &&
      (req.headers.get("x-mock-candidates") === "1");
    const candidates: Candidate[] =
      realCandidates.length > 0
        ? realCandidates
        : allowMock
          ? generateMockCandidates(required, optional)
          : [];

    // Cluster check on the recruiter's basket. Surfaces industry-incoherent
    // searches (e.g. "Solar Panel Installation" + "Patient Care") in
    // analytics so we can spot bad rolldefs early.
    const cluster = classifySkillCluster([...required, ...optional]);

    void logEvent("employer_candidate_search", {
      role: role || null,
      requiredSkillCount: required.length,
      optionalSkillCount: optional.length,
      requiredSkills: required.slice(0, 12),
      candidatesReturned: candidates.length,
      realCandidatesCount: realCandidates.length,
      perfectMatches: candidates.filter((c) => c.matchScore >= 90).length,
      clusterIndustry: cluster.industry,
      clusterConfidence: cluster.confidence,
      clusterOutliers: cluster.outliers,
      clusterUnknown: cluster.unknown,
      durationMs: Date.now() - startTime,
      isEmpty: candidates.length === 0,
      source: realCandidates.length > 0 ? "real" : "mock",
    });

    return NextResponse.json({
      candidates,
      cluster: {
        industry: cluster.industry,
        confidence: cluster.confidence,
      },
      source: realCandidates.length > 0 ? "real" : "mock",
    });
  } catch (error) {
    const errMsg = error instanceof Error ? error.message : "Unknown";
    void logEvent("employer_candidate_search", {
      error: errMsg,
      durationMs: Date.now() - startTime,
    });
    return NextResponse.json({ candidates: [] });
  }
}

/**
 * Real candidates from the shared PayRanker user pool.
 *
 * Implementation: pull every UserSkill row whose normalizedTerm matches a
 * basket skill (case-insensitive via lowercased compare in JS — Prisma
 * `mode: insensitive` is Postgres-only and works, but doing it in code
 * keeps the query simple and works if anyone runs this against SQLite
 * locally). Group by user, score, sort, take top 50.
 *
 * Users without an anonymousHandle are excluded — they haven't completed
 * the profile step so they're not contactable.
 */
async function queryRealCandidates(
  required: string[],
  optional: string[]
): Promise<Candidate[]> {
  if (required.length === 0 && optional.length === 0) return [];

  const basket = [...required, ...optional];

  // Phase 2 equivalency expansion: searching "Customer Service" should
  // also find candidates who wrote "Client Relations" or "Customer
  // Support". expandWithSynonyms folds each basket skill through the
  // EQUIVALENCIES map and returns the full synonym family.
  // Caroline 9/11: both sides of the marketplace must expand skills the
  // same way, or an employer and a jobseeker describing the same job in
  // different words never meet. Curated aliases supplement O*NET here
  // exactly as they do in PayRanker's match route.
  // Same three expansion sources as PayRanker's match route. Both sides of
  // the marketplace must expand identically, or an employer and a
  // jobseeker describing the same job in different words never meet.
  const expanded = new Set<string>();
  for (const s of basket) {
    for (const variant of expandWithSynonyms(s)) expanded.add(variant);
    for (const variant of expandWithAliases(s)) expanded.add(variant);
    for (const variant of expandWithConcepts(s)) expanded.add(variant);
  }
  const expandedLower = new Set(
    Array.from(expanded).map((s) => s.toLowerCase())
  );

  // Find every UserSkill whose normalizedTerm matches ANY variant.
  const userSkills = await prisma.userSkill.findMany({
    where: {
      normalizedTerm: {
        in: Array.from(expanded),
        mode: "insensitive",
      },
      // Caroline / pre-launch integrity, 2026-11-04: this used to require
      // only an anonymousHandle, so 92 of 100 "candidates" shown to
      // employers were seeded fixtures with no email address — handles
      // like demoloori137 and test_anna_60660. An employer paying to
      // contact one would be contacting nobody.
      //
      // profileComplete is NOT a usable filter: the fixtures were seeded
      // with it set to true. Reachability is the real test — an email to
      // send to, and a password, meaning a person actually registered.
      user: {
        anonymousHandle: { not: null },
        email: { not: null },
        passwordHash: { not: null },
        // example.com / .invalid / .test are IANA-reserved and can never
        // belong to a real person, so a seeded fixture that happens to
        // carry credentials still cannot reach an employer. Belt and
        // braces: one such row (test_r8_hha_top_60660) survived the
        // reachability filter because it had both an email and a hash.
        NOT: [
          { email: { endsWith: "@example.com" } },
          { email: { endsWith: "@example.org" } },
          { email: { endsWith: ".invalid" } },
          { email: { endsWith: ".test" } },
        ],
      },
    },
    select: {
      normalizedTerm: true,
      user: {
        select: { anonymousHandle: true },
      },
    },
  });

  // Group by handle, then collect each candidate's matched skills.
  // We now accept any synonym variant — a candidate who wrote
  // "Client Relations" counts as having matched the recruiter's
  // "Customer Service" requirement.
  const byHandle = new Map<string, Set<string>>();
  for (const row of userSkills) {
    const handle = row.user.anonymousHandle;
    if (!handle) continue;
    const lower = row.normalizedTerm.toLowerCase();
    if (!expandedLower.has(lower)) continue;
    if (!byHandle.has(handle)) byHandle.set(handle, new Set());
    byHandle.get(handle)!.add(lower);
  }

  // Caroline 8/26 Round 8: generic skills (Communication, Management,
  // Customer Service, Problem Solving, Training, Time Management) must
  // NOT by themselves qualify a candidate as a Top match. If the ONLY
  // required skills the candidate shares are generic ones, they are
  // demoted below any candidate matching a domain-specific required
  // skill. We compute a `specificMatched` count and use it as the
  // primary sort key; Top Candidate = specificMatched === totalRequired
  // when specific requirements exist.
  const GENERIC_SKILLS = new Set(
    [
      "customer service",
      "communication",
      "management",
      "problem solving",
      "training",
      "time management",
      "leadership",
      "teamwork",
      "team management",
    ].map((s) => s.toLowerCase())
  );
  const isGeneric = (s: string) => GENERIC_SKILLS.has(s.toLowerCase());
  const requiredSpecific = required.filter((s) => !isGeneric(s));

  // A candidate is counted as having a basket skill if ANY variant of
  // that skill is in their UserSkill set.
  const candidates: Candidate[] = [];
  byHandle.forEach((skillSet, handle) => {
    const matchedRequired = required.filter((s) => {
      const variants = [...expandWithSynonyms(s), ...expandWithAliases(s), ...expandWithConcepts(s)].map((v) => v.toLowerCase());
      return variants.some((v) => skillSet.has(v));
    });
    const matchedOptional = optional.filter((s) => {
      const variants = [...expandWithSynonyms(s), ...expandWithAliases(s), ...expandWithConcepts(s)].map((v) => v.toLowerCase());
      return variants.some((v) => skillSet.has(v));
    });
    const matchedSpecific = matchedRequired.filter((s) => !isGeneric(s));
    // Only-generic overlap → drop before Top/Close classification.
    if (requiredSpecific.length > 0 && matchedSpecific.length === 0) {
      return;
    }
    const reqScore = required.length > 0 ? matchedRequired.length / required.length : 0;
    const optScore = optional.length > 0 ? matchedOptional.length / optional.length : 0;
    // Weight specific-skill match higher than generic — a candidate
    // matching 3 of 4 specific required skills beats one matching all
    // 4 including 3 generic ones.
    const specificScore =
      requiredSpecific.length > 0
        ? matchedSpecific.length / requiredSpecific.length
        : reqScore;
    const matchScore = Math.round(
      (specificScore * 0.55 + reqScore * 0.25 + optScore * 0.2) * 100
    );

    candidates.push({
      handle,
      matchScore,
      matchedRequired,
      matchedOptional,
      missingRequired: required.filter((s) => {
        const variants = [...expandWithSynonyms(s), ...expandWithAliases(s), ...expandWithConcepts(s)].map((v) => v.toLowerCase());
        return !variants.some((v) => skillSet.has(v));
      }),
      missingOptional: optional.filter((s) => {
        const variants = [...expandWithSynonyms(s), ...expandWithAliases(s), ...expandWithConcepts(s)].map((v) => v.toLowerCase());
        return !variants.some((v) => skillSet.has(v));
      }),
      totalRequired: required.length,
      totalOptional: optional.length,
      source: "real",
    });
  });

  candidates.sort((a, b) => b.matchScore - a.matchScore);
  return candidates.slice(0, 50);
}

function generateMockCandidates(required: string[], optional: string[]): Candidate[] {
  // Generate syllable-based handles like PayRanker
  const syllables = [
    "kee","joo","mee","too","noo","bee","zee","loo","poo","roo",
    "ka","to","bu","mi","ze","ri",
  ];
  function handle() {
    const s1 = syllables[Math.floor(Math.random() * syllables.length)];
    const s2 = syllables[Math.floor(Math.random() * syllables.length)];
    return `${s1}${s2}${Math.floor(100 + Math.random() * 900)}`;
  }

  const count = Math.min(required.length * 15, 200);
  const candidates: Candidate[] = [];

  for (let i = 0; i < count; i++) {
    const reqMatchRate =
      i < count * 0.2 ? 1.0 : i < count * 0.5 ? 0.85 : 0.7;
    const optMatchRate = Math.random() * 0.6 + 0.1;

    const matchedRequired = required.filter(() => Math.random() < reqMatchRate);
    const matchedOptional = optional.filter(() => Math.random() < optMatchRate);

    const reqScore =
      required.length > 0 ? matchedRequired.length / required.length : 0;
    const optScore =
      optional.length > 0 ? matchedOptional.length / optional.length : 0;
    const totalScore = Math.round((reqScore * 0.7 + optScore * 0.3) * 100);

    candidates.push({
      handle: handle(),
      matchScore: totalScore,
      matchedRequired,
      matchedOptional,
      missingRequired: required.filter((s) => !matchedRequired.includes(s)),
      missingOptional: optional.filter((s) => !matchedOptional.includes(s)),
      totalRequired: required.length,
      totalOptional: optional.length,
      source: "mock",
    });
  }

  candidates.sort((a, b) => b.matchScore - a.matchScore);
  return candidates.slice(0, 50);
}
