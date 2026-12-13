/**
 * Match engine v2 — shared contract. Spec:
 * docs/superpowers/specs/2026-12-13-skill-match-engine-design.md
 *
 * This folder is copied verbatim into Skilmatch by
 * scripts/sync-match-engine.mjs. Files here import ONLY each other, by
 * relative path, so the folder works in both repos unchanged.
 */

export type SkillKind = "skill" | "license";

export interface RelatedEdge {
  /** Dictionary id of the related skill. */
  id: string;
  /** Partial credit 0.5–0.9 granted toward THIS skill by having `id`. */
  credit: number;
}

export interface DictSkill {
  /** Stable kebab-case id, e.g. "forklift-operation". Never reused. */
  id: string;
  /** Display name, plain language. */
  name: string;
  kind: SkillKind;
  /** Lower-case surface forms that map to this skill (name included). */
  aliases: string[];
  related: RelatedEdge[];
}

export interface Dictionary {
  version: number;
  skills: DictSkill[];
}

export type Importance = "required" | "preferred";

/** One verified skill tag on a job (JobSkill row with skillId set). */
export interface JobTag {
  skillId: string;
  importance: Importance;
  /** Verbatim quote from the posting that justifies the tag. */
  evidence?: string | null;
}

export type Tier = "strong" | "stretch" | "hidden";

export interface MatchedSkill {
  skillId: string;
  /** 1 = has it; <1 = partial credit via a related skill. */
  credit: number;
  /** Set when credit came from a related skill the person has. */
  via?: string;
}

export interface MissingSkill {
  skillId: string;
  importance: Importance;
  evidence?: string | null;
}

export interface FitResult {
  /** 0..1 importance- and rarity-weighted coverage. */
  fit: number;
  tier: Tier;
  matched: MatchedSkill[];
  missing: MissingSkill[];
  /** Required license skill ids the person lacks (exact only). */
  licenseGaps: string[];
}

/** Rarity weight per skill id; missing entries default to 1. */
export type RarityWeights = ReadonlyMap<string, number>;
