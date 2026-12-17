/**
 * Person mapper: a worker's saved skill terms → dictionary skill ids.
 *
 * Deterministic lookups only, never a guess. For each term we try, in
 * order, and stop at the first alias hit:
 *   1. the normalised term (normalisation strips a trailing "(Industry)")
 *   2. the same with "&" and "and" swapped
 *   3. the same with the last word's number flipped ("services" ↔ "service")
 *   4. for "Parent: Detail" terms, the detail, then the parent, each via 1–3
 *      ("TV Mounting: Fireplace Mounting" → TV Mounting)
 *   5. for a compound term, each half on its own ("Light housekeeping and
 *      laundry" → Light Housekeeping + Laundry). Skill lists written by the
 *      job form's AI are mostly compounds: 9 of the 15 skills on the first
 *      real employer job missed everything above (2026-12-16). Halves never
 *      yield a license: a credential must be named outright.
 * A term that misses everything is reported in `unmapped`, exactly as
 * given, so callers can show "not used for matching yet" and log it.
 *
 * Licenses a mapped license proves (`implies`, e.g. CDL Class A ⇒ CDL) are
 * appended after the mapped ids.
 */
import { loadDictionary, normalizeTerm, type DictionaryIndex } from "./dictionary";

function variants(n: string): string[] {
  const out = [n];
  if (n.includes(" & ")) out.push(n.replace(/ & /g, " and "));
  if (n.includes(" and ")) out.push(n.replace(/ and /g, " & "));
  for (const v of [...out]) {
    const m = /^(.*\b)([a-z]{3,})$/.exec(v);
    if (!m) continue;
    const last = m[2];
    if (last.endsWith("s") && !last.endsWith("ss")) out.push(m[1] + last.slice(0, -1));
    else out.push(m[1] + last + "s");
  }
  return out;
}

function lookup(term: string, idx: DictionaryIndex): string | null {
  const n = normalizeTerm(term);
  if (!n) return null;
  for (const v of variants(n)) {
    const id = idx.byAlias.get(v);
    if (id) return id;
  }
  return null;
}

/** Map one term to a dictionary id, or null. */
export function mapPersonSkill(term: string, idx: DictionaryIndex = loadDictionary()): string | null {
  const direct = lookup(term, idx);
  if (direct) return direct;
  const colon = term.indexOf(":");
  if (colon > 0) {
    return lookup(term.slice(colon + 1), idx) ?? lookup(term.slice(0, colon), idx);
  }
  return null;
}

/** Trailing words that describe a half of a compound without naming a skill. */
const FILLER = /\s+(assistance|support)$/;

/** Longer than any real skill; anything past this is not split. */
const MAX_COMPOUND_CHARS = 200;

function mapCompound(term: string, idx: DictionaryIndex): string[] {
  // Terms come from public forms: bound the length and collapse spaces first,
  // so the split can't backtrack on a long run of whitespace.
  if (term.length > MAX_COMPOUND_CHARS) return [];
  const halves = term.replace(/\s+/g, " ").split(/ and |[&,]/i).map((h) => h.trim()).filter(Boolean);
  if (halves.length < 2) return [];
  const out: string[] = [];
  for (const h of halves) {
    const bare = h.replace(FILLER, "");
    // "Bathing and grooming" → "bathing assistance", how the dictionary names it.
    const id = lookup(h, idx) ?? lookup(bare, idx) ?? lookup(`${bare} assistance`, idx);
    if (id && idx.byId.get(id)?.kind !== "license" && !out.includes(id)) out.push(id);
  }
  return out;
}

/** Every dictionary id one term names: one for a plain term, possibly several for a compound. */
export function mapSkillTerm(term: string, idx: DictionaryIndex = loadDictionary()): string[] {
  const id = mapPersonSkill(term, idx);
  return id ? [id] : mapCompound(term, idx);
}

export function mapPersonSkills(
  terms: string[],
  idx: DictionaryIndex = loadDictionary(),
): { ids: string[]; unmapped: string[] } {
  const ids: string[] = [];
  const unmapped: string[] = [];
  const seenIds = new Set<string>();
  const seenUnmapped = new Set<string>();
  for (const term of terms) {
    if (!normalizeTerm(term)) continue;
    const mapped = mapSkillTerm(term, idx);
    if (mapped.length > 0) {
      for (const id of mapped) {
        if (seenIds.has(id)) continue;
        seenIds.add(id);
        ids.push(id);
      }
    } else {
      const key = normalizeTerm(term);
      if (!seenUnmapped.has(key)) {
        seenUnmapped.add(key);
        unmapped.push(term);
      }
    }
  }
  for (const id of [...ids]) {
    for (const t of idx.implies?.(id) ?? []) {
      if (!seenIds.has(t)) {
        seenIds.add(t);
        ids.push(t);
      }
    }
  }
  return { ids, unmapped };
}
