/**
 * Candidate ranking with the shared skill-match engine (lib/match-engine,
 * synced from PayRanker). Used by /api/employer/candidates when
 * MATCH_ENGINE=v2; the v1 ranker in that route is untouched otherwise.
 *
 * Job side: the job's own verified tags (JobSkill rows with skillId set) when
 * it has any; otherwise the employer's required/optional strings, mapped to
 * dictionary skills. Candidate side: every UserSkill normalizedTerm and
 * rawInput, mapped the same way (so "Forklift Operation (Logistics)" meets
 * "Forklift Operation"). Rarity weights come from SkillStat; none → 1.
 */
import type { PrismaClient } from "@prisma/client";
import { loadDictionary, type DictionaryIndex } from "../match-engine/dictionary";
import { mapPersonSkill, mapPersonSkills } from "../match-engine/map-person";
import { scoreFit } from "../match-engine/score";
import { explainFit } from "../match-engine/explain";
import type { FitResult, Importance, JobTag, RarityWeights, Tier } from "../match-engine/types";
import { ELIGIBLE_CANDIDATE_WHERE } from "./eligibility";

export interface CandidateInput {
  handle: string;
  /** Every saved skill term: normalizedTerm and rawInput. */
  terms: string[];
  lastActiveAt: Date;
}

export interface CandidateExplanation {
  /** e.g. "Has 3 of 4 skills this job lists. Needs: Forklift Certification" */
  headline: string;
  have: string[];
  missing: Array<{ name: string; quote: string | null; isLicense: boolean }>;
}

/** Same fields as the v1 Candidate, plus fitTier and explanation. */
export interface V2Candidate {
  handle: string;
  matchScore: number;
  matchedRequired: string[];
  matchedOptional: string[];
  missingRequired: string[];
  missingOptional: string[];
  totalRequired: number;
  totalOptional: number;
  source: "real";
  fitTier: Exclude<Tier, "hidden">;
  explanation: CandidateExplanation;
}

export interface JobTagSet {
  tags: JobTag[];
  /** skillId → how to name it to the recruiter (their own words where we have them). */
  labels: Map<string, string>;
}

const UNKNOWN = "—";

/** Employer strings → tags. Required first, so a skill listed in both stays required with the required wording. */
export function jobTagsFromEmployerSkills(
  required: string[],
  optional: string[],
  idx: DictionaryIndex = loadDictionary(),
): JobTagSet & { unmapped: string[] } {
  const tags: JobTag[] = [];
  const labels = new Map<string, string>();
  const unmapped: string[] = [];
  const add = (terms: string[], importance: Importance) => {
    for (const raw of terms) {
      const term = String(raw ?? "").trim();
      if (!term) continue;
      const id = mapPersonSkill(term, idx);
      if (!id) {
        if (!unmapped.includes(term)) unmapped.push(term);
        continue;
      }
      if (labels.has(id)) continue;
      labels.set(id, term);
      tags.push({ skillId: id, importance, evidence: term });
    }
  };
  add(required, "required");
  add(optional, "preferred");
  return { tags, labels, unmapped };
}

function skills(n: number): string {
  return n === 1 ? "skill" : "skills";
}

/** explainFit, worded for the recruiter reading about a candidate. */
export function explainForRecruiter(result: FitResult, idx: DictionaryIndex): CandidateExplanation {
  const base = explainFit(result, idx);
  const name = (id: string) => idx.byId.get(id)?.name ?? UNKNOWN;
  const total = new Set([...result.matched.map((m) => m.skillId), ...result.missing.map((m) => m.skillId)]).size;
  if (total === 0) return { headline: "This job doesn't list any skills yet", have: [], missing: [] };

  let full = 0;
  let close = 0;
  const have: string[] = [];
  for (const m of result.matched) {
    if (m.credit >= 1) {
      full++;
      have.push(name(m.skillId));
    } else {
      close++;
      have.push(m.via ? `${name(m.skillId)} (close to their ${name(m.via)})` : name(m.skillId));
    }
  }
  let headline: string;
  if (full > 0) {
    headline = `Has ${full} of ${total} ${skills(total)} this job lists`;
    if (close > 0) headline += `, and ${close} more ${close === 1 ? "is" : "are"} close`;
  } else {
    headline = `Doesn't have the ${total === 1 ? "skill" : `${total} skills`} this job lists yet`;
    if (close > 0) headline += `, but ${close} ${close === 1 ? "is" : "are"} close`;
  }
  if (result.licenseGaps.length > 0) headline += `. Needs: ${result.licenseGaps.map(name).join(", ")}`;
  return { headline, have, missing: base.missing };
}

const TIER_RANK: Readonly<Record<Tier, number>> = { strong: 0, stretch: 1, hidden: 2 };

/** Score and order candidates: tier, then fit, then most recently active. Hidden ones are dropped. */
export function rankCandidatesV2(args: JobTagSet & {
  candidates: CandidateInput[];
  idx?: DictionaryIndex;
  weights?: RarityWeights;
  limit?: number;
}): V2Candidate[] {
  const idx = args.idx ?? loadDictionary();
  const { tags, labels, weights } = args;
  const label = (id: string) => labels.get(id) ?? idx.byId.get(id)?.name ?? UNKNOWN;

  const scored: Array<{ c: CandidateInput; r: FitResult }> = [];
  for (const c of args.candidates) {
    const { ids } = mapPersonSkills(c.terms, idx);
    const r = scoreFit(ids, tags, idx, weights);
    if (r.tier !== "hidden") scored.push({ c, r });
  }
  scored.sort(
    (a, b) =>
      TIER_RANK[a.r.tier] - TIER_RANK[b.r.tier] ||
      b.r.fit - a.r.fit ||
      b.c.lastActiveAt.getTime() - a.c.lastActiveAt.getTime() ||
      (a.c.handle < b.c.handle ? -1 : a.c.handle > b.c.handle ? 1 : 0),
  );

  // One entry per skill; required wins (scoreFit collapses the same way).
  const importanceOf = new Map<string, Importance>();
  for (const t of tags) {
    if (importanceOf.get(t.skillId) !== "required") importanceOf.set(t.skillId, t.importance);
  }
  const reqIds = [...importanceOf].filter(([, imp]) => imp === "required").map(([id]) => id);
  const optIds = [...importanceOf].filter(([, imp]) => imp === "preferred").map(([id]) => id);

  return scored.slice(0, Math.max(0, args.limit ?? 50)).map(({ c, r }) => {
    const gaps = new Set(r.missing.map((m) => m.skillId));
    return {
      handle: c.handle,
      matchScore: Math.round(r.fit * 100),
      matchedRequired: reqIds.filter((id) => !gaps.has(id)).map(label),
      matchedOptional: optIds.filter((id) => !gaps.has(id)).map(label),
      missingRequired: reqIds.filter((id) => gaps.has(id)).map(label),
      missingOptional: optIds.filter((id) => gaps.has(id)).map(label),
      totalRequired: reqIds.length,
      totalOptional: optIds.length,
      source: "real",
      fitTier: r.tier as Exclude<Tier, "hidden">,
      explanation: explainForRecruiter(r, idx),
    };
  });
}

// ── Database (shared Neon DB, read only) ─────────────────────────────

type Db = Pick<PrismaClient, "$queryRaw" | "userSkill">;

/**
 * The job's verified v2 tags. Skilmatch's Prisma schema does not declare the
 * v2 JobSkill columns, so they are read with an explicit column list.
 */
export async function loadJobTags(db: Db, jobId: string): Promise<JobTag[]> {
  const rows = await db.$queryRaw<
    Array<{ skillId: string; importance: string | null; evidence: string | null; isRequired: boolean }>
  >`SELECT "skillId", "importance", "evidence", "isRequired" FROM "JobSkill" WHERE "jobId" = ${jobId} AND "skillId" IS NOT NULL`;
  return rows.map((r) => ({
    skillId: r.skillId,
    importance:
      r.importance === "required" || r.importance === "preferred"
        ? r.importance
        : r.isRequired
          ? "required"
          : "preferred",
    evidence: r.evidence ?? null,
  }));
}

/** Rarity weight per skill from SkillStat. Empty table → empty map → every weight 1. */
export async function loadRarityWeights(db: Db): Promise<Map<string, number>> {
  const rows = await db.$queryRaw<Array<{ skillId: string; weight: number }>>`SELECT "skillId", "weight" FROM "SkillStat"`;
  return new Map(rows.map((r) => [r.skillId, Number(r.weight)]));
}

/**
 * Every eligible candidate with their saved terms. There is no last-active
 * column, so "most recently active" is the latest of their sign-up and their
 * most recently saved skill.
 */
export async function loadEligibleCandidates(db: Db): Promise<CandidateInput[]> {
  const rows = await db.userSkill.findMany({
    where: { user: ELIGIBLE_CANDIDATE_WHERE },
    select: {
      normalizedTerm: true,
      rawInput: true,
      addedAt: true,
      user: { select: { anonymousHandle: true, createdAt: true } },
    },
  });
  const byHandle = new Map<string, CandidateInput>();
  for (const row of rows) {
    const handle = row.user.anonymousHandle;
    if (!handle) continue;
    let c = byHandle.get(handle);
    if (!c) byHandle.set(handle, (c = { handle, terms: [], lastActiveAt: row.user.createdAt }));
    c.terms.push(row.normalizedTerm, row.rawInput);
    if (row.addedAt > c.lastActiveAt) c.lastActiveAt = row.addedAt;
  }
  return [...byHandle.values()];
}

export interface CandidatesV2Result {
  candidates: V2Candidate[];
  /** Employer skills the dictionary can't name yet, so they weren't used for matching. */
  notUsedForMatching: string[];
  /** "job" = the job's verified tags; "employer-skills" = the strings sent in the request. */
  tagSource: "job" | "employer-skills";
}

export async function queryCandidatesV2(
  db: Db,
  input: { required: string[]; optional: string[]; jobId?: string | null },
): Promise<CandidatesV2Result> {
  const idx = loadDictionary();
  const jobId = typeof input.jobId === "string" && input.jobId ? input.jobId : null;
  const fromStrings = jobTagsFromEmployerSkills(input.required, input.optional, idx);
  if (!jobId && input.required.length === 0 && input.optional.length === 0) {
    return { candidates: [], notUsedForMatching: [], tagSource: "employer-skills" };
  }

  const jobTags = jobId ? await loadJobTags(db, jobId) : [];
  const useJob = jobTags.length > 0;
  const tagSet: JobTagSet = useJob ? { tags: jobTags, labels: new Map() } : fromStrings;
  const notUsedForMatching = useJob ? [] : fromStrings.unmapped;
  if (tagSet.tags.length === 0) {
    return { candidates: [], notUsedForMatching, tagSource: useJob ? "job" : "employer-skills" };
  }

  const [weights, candidates] = await Promise.all([loadRarityWeights(db), loadEligibleCandidates(db)]);
  return {
    candidates: rankCandidatesV2({ ...tagSet, candidates, idx, weights }),
    notUsedForMatching,
    tagSource: useJob ? "job" : "employer-skills",
  };
}
