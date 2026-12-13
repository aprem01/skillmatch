/**
 * Plain-language reasons for a fit result. Written for jobseekers and their
 * recruiters: no percentages, no scores, no jargon. Spec §7.
 */
import type { FitResult } from "./types";
import type { ScoreIndex } from "./score";

export interface FitExplanation {
  /** e.g. "You have 4 of 5 skills this job lists. Needs: CNA license" */
  headline: string;
  /** Skills the person has (or has something close to), in the job's order. */
  have: string[];
  /** Skills the person has nothing for: required (licenses first), then preferred. */
  missing: Array<{ name: string; quote: string | null; isLicense: boolean }>;
}

/** Shown for any id the dictionary can't name. Never guess a name. */
const UNKNOWN = "—";

function nameOf(idx: ScoreIndex, id: string): string {
  return idx.byId.get(id)?.name ?? UNKNOWN;
}

/**
 * License names in the dictionary already say what they are ("Forklift
 * Certification", "Certified Nursing Assistant (CNA)", "Illinois PERC
 * Card"), so they are shown as written. Appending " license" produced
 * "CPR and First Aid license".
 */
function licenseLabel(name: string): string {
  return name;
}

function skills(n: number): string {
  return n === 1 ? "skill" : "skills";
}

export function explainFit(result: FitResult, idx: ScoreIndex): FitExplanation {
  const isLicense = (id: string) => idx.byId.get(id)?.kind === "license" || result.licenseGaps.includes(id);

  const total = new Set([...result.matched.map((m) => m.skillId), ...result.missing.map((m) => m.skillId)]).size;
  if (total === 0) return { headline: "This job doesn't list any skills yet", have: [], missing: [] };

  const have: string[] = [];
  let full = 0;
  let close = 0;
  for (const m of result.matched) {
    if (m.credit >= 1) {
      full++;
      have.push(nameOf(idx, m.skillId));
    } else {
      close++;
      have.push(m.via ? `${nameOf(idx, m.skillId)} (close to your ${nameOf(idx, m.via)})` : nameOf(idx, m.skillId));
    }
  }

  const credited = new Set(result.matched.filter((m) => m.credit > 0).map((m) => m.skillId));
  const rank = (m: FitResult["missing"][number]) =>
    m.importance === "required" ? (isLicense(m.skillId) ? 0 : 1) : 2;
  const missing = result.missing
    .filter((m) => !credited.has(m.skillId))
    .map((m, i) => ({ m, i }))
    .sort((a, b) => rank(a.m) - rank(b.m) || a.i - b.i)
    .map(({ m }) => {
      const license = isLicense(m.skillId);
      const name = nameOf(idx, m.skillId);
      return { name: license ? licenseLabel(name) : name, quote: m.evidence ?? null, isLicense: license };
    });

  let headline: string;
  if (full > 0) {
    headline = `You have ${full} of ${total} ${skills(total)} this job lists`;
    if (close > 0) headline += `, and ${close} more ${close === 1 ? "is" : "are"} close`;
  } else {
    headline = `You don't have the ${total === 1 ? "skill" : `${total} skills`} this job lists yet`;
    if (close > 0) headline += `, but ${close} ${close === 1 ? "is" : "are"} close`;
  }
  if (result.licenseGaps.length > 0) {
    headline += `. Needs: ${result.licenseGaps.map((id) => licenseLabel(nameOf(idx, id))).join(", ")}`;
  }

  return { headline, have, missing };
}
