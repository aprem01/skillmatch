import { describe, it, expect } from "vitest";
import { buildIndex, loadDictionary } from "../dictionary";
import { mapPersonSkill, mapPersonSkills, mapSkillTerm } from "../map-person";
import type { Dictionary } from "../types";

const fixture: Dictionary = {
  version: 1,
  skills: [
    { id: "management", name: "Management", kind: "skill", aliases: ["management"], related: [] },
    { id: "hand-tools", name: "Hand and Power Tools", kind: "skill", aliases: ["hand and power tools"], related: [] },
    { id: "guest-service", name: "Guest Service", kind: "skill", aliases: ["guest service"], related: [] },
    { id: "tv-mounting", name: "TV Mounting", kind: "skill", aliases: ["tv mounting"], related: [] },
    { id: "pos", name: "Point of Sale", kind: "skill", aliases: ["point of sale operations"], related: [] },
    { id: "cna", name: "CNA", kind: "license", aliases: ["cna", "cna license"], related: [] },
  ],
};
const idx = buildIndex(fixture);

describe("mapPersonSkills (fixture)", () => {
  it("strips a trailing industry suffix", () => {
    expect(mapPersonSkills(["Management (Logistics)"], idx)).toEqual({ ids: ["management"], unmapped: [] });
  });

  it("de-duplicates ids, keeping first-seen input order", () => {
    const r = mapPersonSkills(["CNA License", "Management", "cna", "management (Retail)"], idx);
    expect(r.ids).toEqual(["cna", "management"]);
    expect(r.unmapped).toEqual([]);
  });

  it("reports unmapped terms once each, in input order, as given", () => {
    const r = mapPersonSkills(["Juggling", "management", "Vibe coding", "Juggling"], idx);
    expect(r.ids).toEqual(["management"]);
    expect(r.unmapped).toEqual(["Juggling", "Vibe coding"]);
  });

  it("ignores blank input", () => {
    expect(mapPersonSkills(["", "  ", "—"], idx)).toEqual({ ids: [], unmapped: [] });
  });

  it("treats & and 'and' alike", () => {
    expect(mapPersonSkills(["Hand & Power Tools"], idx).ids).toEqual(["hand-tools"]);
  });

  it("tries the other number of the last word", () => {
    expect(mapPersonSkills(["Guest Services"], idx).ids).toEqual(["guest-service"]);
  });

  it("maps 'Parent: Detail' by the detail first, then the parent", () => {
    expect(mapPersonSkills(["Fashion Retail Sales: Point-of-Sale Operations"], idx).ids).toEqual(["pos"]);
    expect(mapPersonSkills(["TV Mounting: Fireplace and Brick Surface Mounting"], idx).ids).toEqual(["tv-mounting"]);
  });

  it("never maps a term by a substring guess", () => {
    expect(mapPersonSkills(["management consulting"], idx).ids).toEqual([]);
  });
});

describe("mapPersonSkills (real dictionary)", () => {
  const real = loadDictionary();
  const id = (t: string) => mapPersonSkills([t]).ids[0];

  it("defaults to the built dictionary", () => {
    expect(mapPersonSkills(["Personal Care Assistance"])).toEqual(mapPersonSkills(["Personal Care Assistance"], real));
  });

  it("maps common worker phrasings to the same skill", () => {
    expect(id("Personal Care Assistance")).toBeDefined();
    expect(id("caregiving")).toBe(id("Personal Care Assistance"));
    expect(id("Home Health Aide: Personal Care Assistance")).toBe(id("Personal Care Assistance"));
    expect(id("Spanish (Spoken)")).toBe(id("Bilingual Spanish"));
    expect(id("Meal Preparation (Food Service)")).toBe(id("Meal Preparation"));
  });

  it("maps credentials to licenses", () => {
    for (const t of ["HHA Certification", "CNA License", "CPR / First Aid", "OSHA-10 Certification", "Forklift Certification"]) {
      const i = id(t);
      expect(i, t).toBeDefined();
      expect(real.byId.get(i!)!.kind, t).toBe("license");
    }
  });

  it("does not turn a bare skill into a license", () => {
    for (const t of ["Forklift Operation", "Home Health Aide", "Food Safety", "Driving"]) {
      const i = id(t);
      expect(i, t).toBeDefined();
      expect(real.byId.get(i!)!.kind, t).toBe("skill");
    }
  });

  it("leaves genuinely vague terms unmapped", () => {
    for (const t of ["thinking", "ninja", "creative"]) expect(mapPersonSkills([t]).unmapped).toEqual([t]);
  });
});

describe("license implication (strict containment, not partial credit)", () => {
  const withImplies = buildIndex({
    version: 1,
    skills: [
      { id: "cdl-a", name: "CDL Class A", kind: "license", aliases: ["cdl class a"], related: [], implies: ["cdl"] },
      { id: "cdl", name: "CDL", kind: "license", aliases: ["cdl"], related: [] },
      { id: "driving", name: "Driving", kind: "skill", aliases: ["driving"], related: [] },
    ],
  } as Dictionary);

  it("adds implied licenses after the mapped ones, de-duplicated", () => {
    expect(mapPersonSkills(["CDL Class A", "Driving"], withImplies).ids).toEqual(["cdl-a", "driving", "cdl"]);
    expect(mapPersonSkills(["CDL", "CDL Class A"], withImplies).ids).toEqual(["cdl", "cdl-a"]);
  });

  it("does not imply in reverse", () => {
    expect(mapPersonSkills(["CDL"], withImplies).ids).toEqual(["cdl"]);
  });

  it("real dictionary: a Class A holder also holds a CDL and a driver's license", () => {
    const { ids } = mapPersonSkills(["Class A CDL"]);
    expect(ids).toEqual(["cdl-class-a", "commercial-drivers-license", "valid-drivers-license"]);
  });
});

describe("compound terms (real dictionary)", () => {
  it("maps each half of a compound the job form writes", () => {
    expect(mapSkillTerm("Light housekeeping and laundry")).toEqual(["light-housekeeping", "laundry"]);
    expect(mapSkillTerm("Meal preparation and nutrition support")).toEqual(["meal-preparation", "nutrition"]);
    expect(mapSkillTerm("Patient transfers and mobility assistance")).toEqual(["patient-transfer", "mobility-assistance"]);
    expect(mapSkillTerm("Patient safety and fall prevention")).toEqual(["fall-prevention"]);
    expect(mapSkillTerm("Bathing and personal hygiene support")).toEqual(["bathing-assistance"]);
  });
  it("prefers the whole term when the dictionary names it", () => {
    expect(mapSkillTerm("CPR and first aid certification")).toEqual([mapPersonSkill("CPR and first aid certification")]);
  });
  it("never grants a license from half of a compound", () => {
    const r = mapPersonSkills(["Teamwork and CNA"], idx);
    expect(r.ids).toEqual([]);
    expect(r.unmapped).toEqual(["Teamwork and CNA"]);
  });
  it("handles odd spacing, and ignores absurdly long input quickly", () => {
    expect(mapSkillTerm("Light housekeeping   and   laundry")).toEqual(["light-housekeeping", "laundry"]);
    const t = Date.now();
    expect(mapSkillTerm("a" + " ".repeat(100_000) + "b")).toEqual([]);
    expect(Date.now() - t).toBeLessThan(500);
  });
  it("leaves alternatives alone: 'Spanish or other' is not Spanish", () => {
    expect(mapSkillTerm("Spanish or other language proficiency")).toEqual([]);
  });
});
