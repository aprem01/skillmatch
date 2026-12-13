import { describe, it, expect } from "vitest";
import { normalizeTerm, buildIndex, loadDictionary } from "../dictionary";
import type { Dictionary } from "../types";
import { DICTIONARY_VERSION } from "../version";

describe("normalizeTerm", () => {
  it.each([
    ["Management (Logistics)", "management"],
    ["personal_care_assistance", "personal care assistance"],
    ["CPR / First Aid", "cpr first aid"],
    ["  Forklift   Operation ", "forklift operation"],
    ["OSHA-10 Certification", "osha 10 certification"],
    ["Point–of—Sale", "point of sale"],
    ["Hand & Power Tools", "hand & power tools"],
    ["Dementia and Alzheimer's care", "dementia and alzheimer's care"],
    ["C++", "c++"],
    ["Home Health Aide: Vital Signs", "home health aide vital signs"],
    ["Electrical Code (NEC)", "electrical code"],
  ])("%s -> %s", (input, out) => {
    expect(normalizeTerm(input)).toBe(out);
  });

  it("strips only ONE trailing parenthetical", () => {
    expect(normalizeTerm("Chinese (Mandarin) (Spoken)")).toBe("chinese mandarin");
  });

  it("keeps a mid-string parenthetical's words", () => {
    expect(normalizeTerm("Activities of Daily Living (ADL) Support")).toBe("activities of daily living adl support");
  });

  it("does not strip a parenthetical that is the whole string", () => {
    expect(normalizeTerm("(CNA)")).toBe("cna");
  });

  it("folds accents and curly apostrophes", () => {
    expect(normalizeTerm("Sautéing")).toBe("sauteing");
    expect(normalizeTerm("Alzheimer’s Care")).toBe("alzheimer's care");
  });

  it("is idempotent", () => {
    for (const s of ["Management (Logistics)", "CPR / First Aid", "Point–of—Sale", "x (a) (b)"]) {
      const once = normalizeTerm(s);
      expect(normalizeTerm(once)).toBe(once);
    }
  });

  it("returns empty string for punctuation-only input", () => {
    expect(normalizeTerm(" — / _ ")).toBe("");
  });
});

const fixture: Dictionary = {
  version: 1,
  skills: [
    { id: "a", name: "Alpha", kind: "skill", aliases: ["alpha", "first"], related: [{ id: "b", credit: 0.7 }] },
    { id: "b", name: "Beta", kind: "skill", aliases: ["beta"], related: [] },
    { id: "lic", name: "Some License", kind: "license", aliases: ["some license"], related: [] },
  ],
};

describe("buildIndex", () => {
  const idx = buildIndex(fixture);

  it("indexes by id", () => {
    expect(idx.byId.get("b")?.name).toBe("Beta");
    expect(idx.dict).toBe(fixture);
  });

  it("looks up normalised aliases", () => {
    expect(idx.byAlias.get("first")).toBe("a");
    expect(idx.byAlias.get("some license")).toBe("lic");
  });

  it("makes edges symmetric with the same credit", () => {
    expect(idx.relatedTo("a")).toEqual([{ id: "b", credit: 0.7 }]);
    expect(idx.relatedTo("b")).toEqual([{ id: "a", credit: 0.7 }]);
    expect(idx.relatedTo("lic")).toEqual([]);
    expect(idx.relatedTo("nope")).toEqual([]);
  });

  it("throws on an alias that maps to two ids", () => {
    const bad: Dictionary = {
      version: 1,
      skills: [
        { id: "x", name: "X", kind: "skill", aliases: ["same"], related: [] },
        { id: "y", name: "Y", kind: "skill", aliases: ["Same"], related: [] },
      ],
    };
    expect(() => buildIndex(bad)).toThrow(/same/);
  });
});

describe("the built dictionary.json", () => {
  const idx = loadDictionary();
  const { skills } = idx.dict;

  it("is the current version and cached", () => {
    expect(idx.dict.version).toBe(DICTIONARY_VERSION);
    expect(loadDictionary()).toBe(idx);
  });

  it("has a sane size", () => {
    expect(skills.length).toBeGreaterThan(250);
    expect(skills.length).toBeLessThan(700);
  });

  it("is sorted by id with unique kebab-case ids", () => {
    const ids = skills.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect([...ids].sort()).toEqual(ids);
    for (const id of ids) expect(id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });

  it("has no alias collisions, and every alias is already normalised", () => {
    const seen = new Map<string, string>();
    for (const s of skills) {
      for (const a of s.aliases) {
        expect(normalizeTerm(a)).toBe(a);
        const prev = seen.get(a);
        expect(prev === undefined || prev === s.id, `${a}: ${prev} vs ${s.id}`).toBe(true);
        seen.set(a, s.id);
      }
    }
  });

  it("includes each skill's own name among its aliases", () => {
    for (const s of skills) expect(s.aliases).toContain(normalizeTerm(s.name));
  });

  it("gives every license related: [] and no skill a license edge", () => {
    const licenses = new Set(skills.filter((s) => s.kind === "license").map((s) => s.id));
    for (const s of skills) {
      if (s.kind === "license") expect(s.related).toEqual([]);
      for (const e of s.related) expect(licenses.has(e.id)).toBe(false);
    }
  });

  it("has symmetric edges to known ids, credit in [0.5, 0.9]", () => {
    for (const s of skills) {
      for (const e of s.related) {
        expect(idx.byId.has(e.id)).toBe(true);
        expect(e.id).not.toBe(s.id);
        expect(e.credit).toBeGreaterThanOrEqual(0.5);
        expect(e.credit).toBeLessThanOrEqual(0.9);
        expect(idx.relatedTo(e.id)).toContainEqual({ id: s.id, credit: e.credit });
      }
    }
  });

  it("covers the licenses the plan requires", () => {
    const need = [
      "certified nursing assistant",
      "hha certification",
      "cdl class a",
      "cdl class b",
      "forklift certification",
      "phlebotomy certification",
      "food handler card",
      "servsafe manager",
      "perc card",
      "cpr and first aid",
      "osha 10",
      "osha 30",
      "epa 608 certification",
      "ase certification",
      "valid driver's license",
    ];
    for (const n of need) {
      const id = idx.byAlias.get(n);
      expect(id, n).toBeDefined();
      expect(idx.byId.get(id!)!.kind, n).toBe("license");
    }
  });

  it("keeps the skill and the license for forklifts apart", () => {
    expect(idx.byAlias.get("forklift operation")).not.toBe(idx.byAlias.get("forklift certification"));
  });
});
