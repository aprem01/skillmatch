/**
 * Pure fit scorer. Spec §7: docs/superpowers/specs/2026-12-13-skill-match-engine-design.md
 * No I/O, no AI. Imports only within lib/match-engine/ by relative path.
 */
import type {
  DictSkill,
  FitResult,
  Importance,
  JobTag,
  MatchedSkill,
  MissingSkill,
  RarityWeights,
  RelatedEdge,
  Tier,
} from "./types";

/** The slice of the dictionary index the scorer needs. DictionaryIndex satisfies it. */
export interface ScoreIndex {
  byId: Map<string, DictSkill>;
  relatedTo(id: string): RelatedEdge[];
}

export const STRONG_FIT = 0.75;
export const STRETCH_FIT = 0.4;
export const MAX_STRETCH_REQUIRED_GAPS = 2;
export const IMPORTANCE_WEIGHT: Readonly<Record<Importance, number>> = { required: 1, preferred: 0.5 };

/**
 * Guards the ≥ comparisons against float noise (e.g. 3 × 0.25 summed in a
 * different order). Far smaller than any real difference between fits.
 */
const EPS = 1e-9;

/** Duplicate tags for one skillId collapse; required wins, evidence is kept. */
export function collapseTags(tags: JobTag[]): JobTag[] {
  const out = new Map<string, JobTag>();
  for (const t of tags) {
    const prev = out.get(t.skillId);
    if (!prev) {
      out.set(t.skillId, { skillId: t.skillId, importance: t.importance, evidence: t.evidence ?? null });
      continue;
    }
    const upgrade = prev.importance === "preferred" && t.importance === "required";
    const winner = upgrade ? t : prev;
    const loser = upgrade ? prev : t;
    out.set(t.skillId, {
      skillId: t.skillId,
      importance: winner.importance,
      evidence: winner.evidence ?? loser.evidence ?? null,
    });
  }
  return [...out.values()];
}

function rarity(weights: RarityWeights | undefined, id: string): number {
  const w = weights?.get(id);
  return w !== undefined && Number.isFinite(w) && w > 0 ? w : 1;
}

export function isLicense(idx: ScoreIndex, id: string): boolean {
  return idx.byId.get(id)?.kind === "license";
}

/** credit(t): 1 if held; else (skills only) the best related edge the person holds; else 0. */
function creditFor(id: string, person: Set<string>, idx: ScoreIndex): { credit: number; via?: string } {
  if (person.has(id)) return { credit: 1 };
  if (isLicense(idx, id)) return { credit: 0 };
  let best = 0;
  let via: string | undefined;
  for (const e of idx.relatedTo(id)) {
    if (!person.has(e.id) || isLicense(idx, e.id)) continue;
    const c = Math.min(Math.max(e.credit, 0), 1);
    if (c > best) {
      best = c;
      via = e.id;
    }
  }
  return via === undefined ? { credit: 0 } : { credit: best, via };
}

/** One scored tag; kept so callers (upskillHints) can re-score without the index. */
export interface ScoredTerm {
  skillId: string;
  importance: Importance;
  /** imp × rarity weight. */
  weight: number;
  credit: number;
  license: boolean;
}

const TERMS = new WeakMap<FitResult, ScoredTerm[]>();
const OPTS = new WeakMap<FitResult, ScoreOptions>();

/** The options a result was scored with (so re-scoring stays consistent). */
export function scoreOptionsOf(result: FitResult): ScoreOptions {
  return OPTS.get(result) ?? {};
}

/** The per-tag breakdown behind a result produced by scoreFit in this process. */
export function scoredTerms(result: FitResult): ScoredTerm[] | undefined {
  return TERMS.get(result);
}

/**
 * Evidence prior: weight added to the denominator as if the job had
 * unlisted requirements the person may not meet. 0 = pure coverage (spec
 * §7 as written). Found on live data 2026-12-13: 4,039 jobs carry a single
 * tag, so matching that one tag scored a "perfect" fit and pay then
 * floated an Optometrist to the top of a cashier's results ("You have 1
 * of 1 skill"). With a prior, one common skill (rarity weight ~0.5) can no
 * longer make a job Strong, while a job covered on 3–4 skills still is.
 * The services pass RECOMMENDED_EVIDENCE_PRIOR; its value is chosen on the
 * gold set (scripts/match-eval), not guessed.
 */
export const RECOMMENDED_EVIDENCE_PRIOR = 0.5;

export interface ScoreOptions {
  evidencePrior?: number;
}

export function fitFromTerms(
  terms: ScoredTerm[],
  opts: ScoreOptions = {},
): Pick<FitResult, "fit" | "tier"> & { licenseGaps: string[] } {
  const prior = Math.max(0, opts.evidencePrior ?? 0);
  let num = 0;
  let den = 0;
  let requiredGaps = 0;
  const licenseGaps: string[] = [];
  for (const t of terms) {
    num += t.weight * t.credit;
    den += t.weight;
    if (t.credit < 1 && t.importance === "required") {
      requiredGaps++;
      if (t.license) licenseGaps.push(t.skillId);
    }
  }
  const fit = den > 0 ? Math.min(Math.max(num / (den + prior), 0), 1) : 0;
  return { fit, tier: tierFor(fit, licenseGaps.length, requiredGaps, terms.length), licenseGaps };
}

export function tierFor(fit: number, licenseGaps: number, requiredGaps: number, tagCount: number): Tier {
  if (tagCount === 0) return "hidden";
  if (fit >= STRONG_FIT - EPS && licenseGaps === 0) return "strong";
  if (fit >= STRETCH_FIT - EPS && requiredGaps <= MAX_STRETCH_REQUIRED_GAPS) return "stretch";
  return "hidden";
}

export function scoreFit(
  personSkillIds: Iterable<string>,
  tags: JobTag[],
  idx: ScoreIndex,
  weights?: RarityWeights,
  opts: ScoreOptions = {},
): FitResult {
  const person = new Set(personSkillIds);
  const matched: MatchedSkill[] = [];
  const missing: MissingSkill[] = [];
  const terms: ScoredTerm[] = [];

  for (const t of collapseTags(tags)) {
    const { credit, via } = creditFor(t.skillId, person, idx);
    terms.push({
      skillId: t.skillId,
      importance: t.importance,
      weight: IMPORTANCE_WEIGHT[t.importance] * rarity(weights, t.skillId),
      credit,
      license: isLicense(idx, t.skillId),
    });
    if (credit > 0) matched.push(via === undefined ? { skillId: t.skillId, credit } : { skillId: t.skillId, credit, via });
    if (credit < 1) missing.push({ skillId: t.skillId, importance: t.importance, evidence: t.evidence ?? null });
  }

  const { fit, tier, licenseGaps } = fitFromTerms(terms, opts);
  const result: FitResult = { fit, tier, matched, missing, licenseGaps };
  TERMS.set(result, terms);
  OPTS.set(result, opts);
  return result;
}

const TIER_RANK: Readonly<Record<Tier, number>> = { strong: 0, stretch: 1, hidden: 2 };

/**
 * PayRanker order: tier (strong first), then fit rounded to one decimal
 * (descending), then how many of the job's skills the person brings
 * (descending — a job that uses four of your skills beats one that uses
 * one), then payMax descending with null last, then postedAt descending.
 * Hidden results are dropped. Returns a new array.
 */
export function rankJobs<T extends { payMax: number | null; postedAt: Date }>(
  items: Array<{ job: T; result: FitResult }>,
): Array<{ job: T; result: FitResult }> {
  return items
    .filter((it) => it.result.tier !== "hidden")
    .sort((a, b) => {
      const tier = TIER_RANK[a.result.tier] - TIER_RANK[b.result.tier];
      if (tier !== 0) return tier;
      const fit = Math.round(b.result.fit * 10) - Math.round(a.result.fit * 10);
      if (fit !== 0) return fit;
      const used = b.result.matched.length - a.result.matched.length;
      if (used !== 0) return used;
      const pa = a.job.payMax;
      const pb = b.job.payMax;
      if (pa !== pb) {
        if (pa === null) return 1;
        if (pb === null) return -1;
        return pb - pa;
      }
      return b.job.postedAt.getTime() - a.job.postedAt.getTime();
    });
}

/**
 * The per-tag breakdown for a result. Uses the exact breakdown when the result
 * came from scoreFit in this process; otherwise rebuilds it from matched/missing
 * (rarity weights are then unknown and taken as 1, and a fully matched tag's
 * importance is unknown and taken as required).
 */
function termsOf(result: FitResult): ScoredTerm[] {
  const exact = TERMS.get(result);
  if (exact) return exact;
  const creditById = new Map(result.matched.map((m) => [m.skillId, m.credit]));
  const gaps = new Set(result.licenseGaps);
  const terms: ScoredTerm[] = [];
  const seen = new Set<string>();
  for (const m of result.missing) {
    seen.add(m.skillId);
    terms.push({
      skillId: m.skillId,
      importance: m.importance,
      weight: IMPORTANCE_WEIGHT[m.importance],
      credit: creditById.get(m.skillId) ?? 0,
      license: gaps.has(m.skillId),
    });
  }
  for (const m of result.matched) {
    if (seen.has(m.skillId)) continue;
    terms.push({ skillId: m.skillId, importance: "required", weight: 1, credit: m.credit, license: false });
  }
  return terms;
}

function median(xs: number[]): number | null {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[mid] : Math.round((s[mid - 1] + s[mid]) / 2);
}

export interface UpskillHint {
  skillId: string;
  /** Stretch jobs that would become strong with this one skill. */
  jobsUnlocked: number;
  /** Median payMax of unlocked jobs minus median payMax of current strong jobs; null if either is unknown. */
  medianPayGainCents: number | null;
}

/**
 * For each skill missing from a stretch job, how many stretch jobs would
 * become strong if the person had that one skill. Skills that unlock nothing
 * are left out. Sorted by jobsUnlocked descending (ties keep first-seen order).
 */
export function upskillHints(
  items: Array<{ job: { payMax: number | null }; result: FitResult }>,
  max = 3,
): UpskillHint[] {
  const strongPay = items
    .filter((it) => it.result.tier === "strong" && it.job.payMax !== null)
    .map((it) => it.job.payMax as number);
  const strongMedian = median(strongPay);

  const unlocked = new Map<string, Array<number | null>>();
  for (const it of items) {
    if (it.result.tier !== "stretch") continue;
    const terms = termsOf(it.result);
    const candidates = new Set(it.result.missing.map((m) => m.skillId));
    for (const id of candidates) {
      const lifted = terms.map((t) => (t.skillId === id ? { ...t, credit: 1 } : t));
      if (fitFromTerms(lifted, scoreOptionsOf(it.result)).tier !== "strong") continue;
      const list = unlocked.get(id) ?? [];
      list.push(it.job.payMax);
      unlocked.set(id, list);
    }
  }

  const hints: UpskillHint[] = [];
  for (const [skillId, pays] of unlocked) {
    const unlockedMedian = median(pays.filter((p): p is number => p !== null));
    hints.push({
      skillId,
      jobsUnlocked: pays.length,
      medianPayGainCents: unlockedMedian === null || strongMedian === null ? null : unlockedMedian - strongMedian,
    });
  }
  hints.sort((a, b) => b.jobsUnlocked - a.jobsUnlocked);
  return hints.slice(0, Math.max(0, max));
}
