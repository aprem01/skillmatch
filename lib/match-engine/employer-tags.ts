/**
 * Skill tags for a job an employer posted through Skilmatch, from the skills
 * the employer listed. They wrote the list, so it is authoritative: no AI
 * reading of the posting, and their required/optional split is kept.
 */
import { loadDictionary, type DictionaryIndex } from "./dictionary";
import { mapSkillTerm } from "./map-person";
import type { Importance, JobTag } from "./types";

export interface EmployerTags {
  tags: JobTag[];
  /** skillId → the employer's own wording. */
  labels: Map<string, string>;
  /** Terms the dictionary can't name, exactly as given. */
  unmapped: string[];
}

/** Required first, so a skill listed in both stays required with the required wording. */
export function jobTagsFromEmployerSkills(
  required: string[],
  optional: string[],
  idx: DictionaryIndex = loadDictionary(),
): EmployerTags {
  const tags: JobTag[] = [];
  const labels = new Map<string, string>();
  const unmapped: string[] = [];
  const add = (terms: string[], importance: Importance) => {
    for (const raw of terms) {
      const term = String(raw ?? "").trim();
      if (!term) continue;
      const ids = mapSkillTerm(term, idx);
      if (ids.length === 0) {
        if (!unmapped.includes(term)) unmapped.push(term);
        continue;
      }
      for (const id of ids) {
        if (labels.has(id)) continue;
        labels.set(id, term);
        tags.push({ skillId: id, importance, evidence: term });
      }
    }
  };
  add(required, "required");
  add(optional, "preferred");
  return { tags, labels, unmapped };
}
