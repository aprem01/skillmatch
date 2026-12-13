/**
 * Tiny hand-written dictionary for scorer/explainer tests. Deliberately
 * independent of dictionary.json (Workstream A) so these tests pin the
 * scoring rules, not the dictionary contents.
 */
import type { Dictionary, DictSkill, RelatedEdge } from "../types";
import type { ScoreIndex } from "../score";

export const FIXTURE_DICT: Dictionary = {
  version: 0,
  skills: [
    { id: "cash-handling", name: "Cash handling", kind: "skill", aliases: ["cash handling"], related: [{ id: "point-of-sale", credit: 0.6 }] },
    { id: "point-of-sale", name: "Point of sale", kind: "skill", aliases: ["point of sale", "pos"], related: [] },
    { id: "customer-service", name: "Customer service", kind: "skill", aliases: ["customer service"], related: [] },
    { id: "line-cooking", name: "Line cooking", kind: "skill", aliases: ["line cooking"], related: [{ id: "food-preparation", credit: 0.8 }] },
    { id: "food-preparation", name: "Food preparation", kind: "skill", aliases: ["food preparation"], related: [{ id: "dishwashing", credit: 0.5 }] },
    { id: "dishwashing", name: "Dishwashing", kind: "skill", aliases: ["dishwashing"], related: [] },
    { id: "forklift-operation", name: "Forklift operation", kind: "skill", aliases: ["forklift operation"], related: [{ id: "pallet-jack", credit: 0.7 }] },
    { id: "pallet-jack", name: "Pallet jack", kind: "skill", aliases: ["pallet jack"], related: [] },
    { id: "home-health-aide", name: "Home health aide", kind: "skill", aliases: ["home health aide"], related: [{ id: "patient-care", credit: 0.8 }] },
    { id: "patient-care", name: "Patient care", kind: "skill", aliases: ["patient care"], related: [] },
    { id: "cna", name: "CNA", kind: "license", aliases: ["cna", "certified nursing assistant"], related: [] },
    { id: "forklift-certification", name: "Forklift certification", kind: "license", aliases: ["forklift certification"], related: [] },
    { id: "cpr-first-aid", name: "CPR and First Aid", kind: "license", aliases: ["cpr first aid"], related: [] },
  ],
};

/**
 * Build a ScoreIndex with symmetric edges, mirroring DictionaryIndex.relatedTo:
 * an edge a→b (credit c) also yields b→a with credit c.
 */
export function makeIndex(dict: Dictionary = FIXTURE_DICT): ScoreIndex {
  const byId = new Map<string, DictSkill>();
  for (const s of dict.skills) byId.set(s.id, s);
  const into = new Map<string, RelatedEdge[]>();
  const add = (to: string, from: string, credit: number) => {
    const list = into.get(to) ?? [];
    list.push({ id: from, credit });
    into.set(to, list);
  };
  for (const s of dict.skills) {
    for (const e of s.related) {
      add(s.id, e.id, e.credit);
      add(e.id, s.id, e.credit);
    }
  }
  return { byId, relatedTo: (id: string) => into.get(id) ?? [] };
}

/** Ad-hoc index for a single test: ids with kinds, plus symmetric edges. */
export function adHocIndex(
  skills: Array<[id: string, kind?: "skill" | "license"]>,
  edges: Array<[a: string, b: string, credit: number]> = [],
): ScoreIndex {
  const dict: Dictionary = {
    version: 0,
    skills: skills.map(([id, kind]) => ({ id, name: id, kind: kind ?? "skill", aliases: [id], related: [] })),
  };
  for (const [a, b, credit] of edges) dict.skills.find((s) => s.id === a)!.related.push({ id: b, credit });
  return makeIndex(dict);
}
