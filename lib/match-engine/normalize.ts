/**
 * The one normalisation used for every skill term: dictionary aliases,
 * person skills and the build script all go through this, so two
 * spellings meet only if they normalise to the same string.
 *
 * Steps (plan, Global constraints):
 *   lowercase; strip ONE trailing parenthetical " (…)"; map _ - – — / to
 *   spaces; drop characters other than [a-z0-9+&' ]; collapse spaces; trim.
 * Two additions that only widen what meets: accents are folded
 * ("Sautéing" → "sauteing") and a curly apostrophe counts as a straight one.
 *
 * No imports: scripts/match-dictionary/build.mjs loads this file directly.
 */
export function normalizeTerm(s: string): string {
  let t = String(s ?? "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[‘’ʼ]/g, "'")
    .toLowerCase()
    // Before the parenthetical strip: that pattern is quadratic on long runs of spaces.
    .replace(/\s+/g, " ")
    .trim();
  const stripped = t.replace(/\s*\([^()]*\)$/, "");
  if (stripped.trim() !== "") t = stripped;
  return t
    .replace(/[_\-–—/]/g, " ")
    .replace(/[^a-z0-9+&' ]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}
