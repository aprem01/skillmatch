import { describe, it, expect } from "vitest";
import { rankJobs, scoreFit, upskillHints } from "../score";
import type { FitResult, JobTag } from "../types";
import { adHocIndex, makeIndex } from "./fixtures";

const idx = makeIndex();
const req = (skillId: string, evidence?: string): JobTag => ({ skillId, importance: "required", evidence });
const pref = (skillId: string, evidence?: string): JobTag => ({ skillId, importance: "preferred", evidence });

describe("scoreFit basics", () => {
  it("empty tags → fit 0, hidden", () => {
    const r = scoreFit(["cash-handling"], [], idx);
    expect(r).toEqual({ fit: 0, tier: "hidden", matched: [], missing: [], licenseGaps: [] });
  });

  it("all exact matches → fit 1, strong", () => {
    const r = scoreFit(["cash-handling", "customer-service"], [req("cash-handling"), req("customer-service")], idx);
    expect(r.fit).toBe(1);
    expect(r.tier).toBe("strong");
    expect(r.matched).toEqual([
      { skillId: "cash-handling", credit: 1 },
      { skillId: "customer-service", credit: 1 },
    ]);
    expect(r.missing).toEqual([]);
  });

  it("missing keeps its importance and evidence", () => {
    const r = scoreFit([], [req("cash-handling", "Must handle cash")], idx);
    expect(r.fit).toBe(0);
    expect(r.missing).toEqual([{ skillId: "cash-handling", importance: "required", evidence: "Must handle cash" }]);
    expect(r.matched).toEqual([]);
  });

  it("accepts any iterable of person skills", () => {
    const r = scoreFit(new Set(["cash-handling"]), [req("cash-handling")], idx);
    expect(r.fit).toBe(1);
  });
});

describe("related credit", () => {
  it("gives partial credit below an exact match, with via", () => {
    const tags = [req("food-preparation")];
    const related = scoreFit(["line-cooking"], tags, idx);
    const exact = scoreFit(["food-preparation"], tags, idx);
    expect(related.fit).toBeCloseTo(0.8, 12);
    expect(related.fit).toBeLessThan(exact.fit);
    expect(related.matched).toEqual([{ skillId: "food-preparation", credit: 0.8, via: "line-cooking" }]);
    // partial credit is still "missing" (credit < 1)
    expect(related.missing).toEqual([{ skillId: "food-preparation", importance: "required", evidence: null }]);
  });

  it("uses edges in both directions", () => {
    const r = scoreFit(["food-preparation"], [req("line-cooking")], idx);
    expect(r.matched).toEqual([{ skillId: "line-cooking", credit: 0.8, via: "food-preparation" }]);
  });

  it("takes the maximum over related skills the person has", () => {
    // food-preparation ← line-cooking 0.8, ← dishwashing 0.5
    const r = scoreFit(["dishwashing", "line-cooking"], [req("food-preparation")], idx);
    expect(r.matched).toEqual([{ skillId: "food-preparation", credit: 0.8, via: "line-cooking" }]);
    const r2 = scoreFit(["dishwashing"], [req("food-preparation")], idx);
    expect(r2.matched).toEqual([{ skillId: "food-preparation", credit: 0.5, via: "dishwashing" }]);
  });

  it("exact match beats a related credit and has no via", () => {
    const r = scoreFit(["food-preparation", "line-cooking"], [req("food-preparation")], idx);
    expect(r.matched).toEqual([{ skillId: "food-preparation", credit: 1 }]);
  });

  it("does not chain credit transitively", () => {
    // line-cooking — food-preparation — dishwashing; line-cooking alone gives nothing toward dishwashing
    const r = scoreFit(["line-cooking"], [req("dishwashing")], idx);
    expect(r.fit).toBe(0);
    expect(r.matched).toEqual([]);
  });
});

describe("licenses", () => {
  it("a related skill never satisfies a license", () => {
    // Even if a (mis-built) index links a license, the scorer ignores the edge.
    const bad = adHocIndex([["cna", "license"], ["home-health-aide"]], [["cna", "home-health-aide", 0.9]]);
    const r = scoreFit(["home-health-aide"], [req("cna")], bad);
    expect(r.fit).toBe(0);
    expect(r.matched).toEqual([]);
    expect(r.licenseGaps).toEqual(["cna"]);
  });

  it("required license missing → licenseGap; preferred license missing → no gap", () => {
    expect(scoreFit([], [req("cna")], idx).licenseGaps).toEqual(["cna"]);
    expect(scoreFit([], [pref("cna")], idx).licenseGaps).toEqual([]);
    expect(scoreFit(["cna"], [req("cna")], idx).licenseGaps).toEqual([]);
  });

  it("a license gap blocks strong at fit = 1 minus the license weight", () => {
    // 4 required tags held + 1 required license missing → fit 0.8 ≥ 0.75, still not strong
    const tags = [req("home-health-aide"), req("patient-care"), req("customer-service"), req("cpr-first-aid"), req("cna")];
    const r = scoreFit(["home-health-aide", "patient-care", "customer-service", "cpr-first-aid"], tags, idx);
    expect(r.fit).toBeCloseTo(0.8, 12);
    expect(r.licenseGaps).toEqual(["cna"]);
    expect(r.tier).toBe("stretch");
  });
});

describe("tier boundaries", () => {
  const four = ["s1", "s2", "s3", "s4"].map((id) => [id] as [string]);
  const bIdx = adHocIndex([...four, ["s5"], ["lic", "license"]]);

  it("fit exactly 0.75 → strong", () => {
    const r = scoreFit(["s1", "s2", "s3"], [req("s1"), req("s2"), req("s3"), req("s4")], bIdx);
    expect(r.fit).toBe(0.75);
    expect(r.tier).toBe("strong");
  });

  it("fit 0.75 reached via rarity weights in awkward float order → strong", () => {
    // Computed weights carry float noise: 2.19+0.01 is 2.1999999999999997, so
    // held (2.2 + 0.92) / total (2.2 + 0.92 + 1.04) evaluates to 0.7499999999999999.
    // Mathematically it is exactly 0.75 and must be strong.
    const w = new Map([["s1", 2.19 + 0.01], ["s2", 0.92], ["s3", 1.04]]);
    const r = scoreFit(["s1", "s2"], [req("s1"), req("s2"), req("s3")], bIdx, w);
    expect(r.fit).toBeLessThan(0.75);
    expect(r.fit).toBeCloseTo(0.75, 12);
    expect(r.tier).toBe("strong");
  });

  it("just under 0.75 → stretch", () => {
    const w = new Map([["s1", 0.7499], ["s2", 0.2501]]);
    const r = scoreFit(["s1"], [req("s1"), req("s2")], bIdx, w);
    expect(r.fit).toBeCloseTo(0.7499, 12);
    expect(r.tier).toBe("stretch");
  });

  it("fit exactly 0.40 → stretch", () => {
    // held 2 required (2) of 2+2 required + 2 preferred (1) = 2/5; 2 required gaps
    const r = scoreFit(["s1", "s2"], [req("s1"), req("s2"), req("s3"), req("s4"), pref("s5"), pref("lic")], bIdx);
    expect(r.fit).toBe(0.4);
    expect(r.tier).toBe("stretch");
  });

  it("fit 0.3999 → hidden", () => {
    const w = new Map([["s1", 0.3999], ["s2", 0.6001]]);
    const r = scoreFit(["s1"], [req("s1"), req("s2")], bIdx, w);
    expect(r.fit).toBeCloseTo(0.3999, 12);
    expect(r.tier).toBe("hidden");
  });

  it("stretch needs ≤ 2 required tags with credit < 1", () => {
    // 6 held + 2 missing required = 0.75 → strong
    const ids = ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j"];
    const big = adHocIndex(ids.map((id) => [id] as [string]));
    const held = ["a", "b", "c", "d", "e", "f"];
    // 6 held of 10 required = 0.6, 4 gaps → hidden
    expect(scoreFit(held, ids.map((id) => req(id)), big).tier).toBe("hidden");
    // 6 held of 8 required = 0.75 → strong (gaps don't matter for strong)
    expect(scoreFit(held, ids.slice(0, 8).map((id) => req(id)), big).tier).toBe("strong");
    // 4 held of 7 required = 0.571, 3 gaps → hidden
    expect(scoreFit(held.slice(0, 4), ids.slice(0, 7).map((id) => req(id)), big).tier).toBe("hidden");
    // 4 held of 6 required = 0.667, 2 gaps → stretch
    expect(scoreFit(held.slice(0, 4), ids.slice(0, 6).map((id) => req(id)), big).tier).toBe("stretch");
    // preferred gaps don't count toward the limit: 4 held req + 3 missing pref = 4/5.5 ≈ 0.727 → stretch
    const mixed = [...ids.slice(0, 4).map((id) => req(id)), ...ids.slice(4, 7).map((id) => pref(id))];
    expect(scoreFit(held.slice(0, 4), mixed, big).tier).toBe("stretch");
  });

  it("partial (related) credit still counts as a required gap", () => {
    const rIdx = adHocIndex([["a"], ["b"], ["c"], ["x"]], [["a", "x", 0.9], ["b", "x", 0.9], ["c", "x", 0.9]]);
    // all three required tags get 0.9 via x → fit 0.9 but 3 required tags with credit < 1
    const r = scoreFit(["x"], [req("a"), req("b"), req("c")], rIdx);
    expect(r.fit).toBeCloseTo(0.9, 12);
    expect(r.tier).toBe("strong");
    expect(r.licenseGaps).toEqual([]);
    // same shape at 0.5 credit: fit 0.5 ≥ 0.40 but 3 required gaps → hidden
    const lowIdx = adHocIndex([["a"], ["b"], ["c"], ["x"]], [["a", "x", 0.5], ["b", "x", 0.5], ["c", "x", 0.5]]);
    const low = scoreFit(["x"], [req("a"), req("b"), req("c")], lowIdx);
    expect(low.fit).toBeCloseTo(0.5, 12);
    expect(low.tier).toBe("hidden");
  });
});

describe("preferred-only jobs", () => {
  it("score like any other job", () => {
    const r = scoreFit(["cash-handling"], [pref("cash-handling"), pref("customer-service")], idx);
    expect(r.fit).toBeCloseTo(0.5, 12);
    expect(r.tier).toBe("stretch");
    expect(r.missing).toEqual([{ skillId: "customer-service", importance: "preferred", evidence: null }]);
  });

  it("a missing preferred license is not a license gap", () => {
    const r = scoreFit(["cash-handling", "customer-service", "point-of-sale"], [pref("cash-handling"), pref("customer-service"), pref("point-of-sale"), pref("cna")], idx);
    expect(r.fit).toBe(0.75);
    expect(r.tier).toBe("strong");
  });

  it("required counts double a preferred", () => {
    // held: required (1); missing: preferred (0.5) → 1/1.5
    const r = scoreFit(["cash-handling"], [req("cash-handling"), pref("customer-service")], idx);
    expect(r.fit).toBeCloseTo(2 / 3, 12);
  });
});

describe("rarity weights", () => {
  it("change the ordering of two jobs", () => {
    const person = ["forklift-operation"];
    const jobA = [req("forklift-operation"), req("customer-service")];
    const jobB = [req("forklift-operation"), req("pallet-jack"), req("customer-service")];
    // unweighted: A = 0.5, B = (1 + 0.7)/3 ≈ 0.567 → B first
    expect(scoreFit(person, jobB, idx).fit).toBeGreaterThan(scoreFit(person, jobA, idx).fit);
    // customer-service is common (0.5), forklift-operation rare (3): A = 3/3.5 ≈ 0.857, B = (3+0.7)/4.5 ≈ 0.822
    const w = new Map([["forklift-operation", 3], ["customer-service", 0.5]]);
    expect(scoreFit(person, jobA, idx, w).fit).toBeGreaterThan(scoreFit(person, jobB, idx, w).fit);
  });

  it("missing weight entries default to 1", () => {
    const w = new Map([["customer-service", 1]]);
    expect(scoreFit(["cash-handling"], [req("cash-handling"), req("customer-service")], idx, w).fit).toBe(0.5);
  });
});

describe("property: fit in [0,1] and monotone in the person's skills", () => {
  // Deterministic PRNG so failures reproduce.
  function mulberry32(seed: number) {
    return () => {
      seed |= 0;
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  it("holds over 200 random cases", () => {
    const rand = mulberry32(20261213);
    const pick = <T,>(xs: T[]) => xs[Math.floor(rand() * xs.length)];
    for (let i = 0; i < 200; i++) {
      // random dictionary: 6–14 ids, ~25% licenses, random edges between non-licenses
      const n = 6 + Math.floor(rand() * 9);
      const skills: Array<[string, "skill" | "license"]> = [];
      for (let k = 0; k < n; k++) skills.push([`k${k}`, rand() < 0.25 ? "license" : "skill"]);
      const plain = skills.filter(([, kind]) => kind === "skill").map(([id]) => id);
      const edges: Array<[string, string, number]> = [];
      for (let e = 0; e < n; e++) {
        if (plain.length < 2) break;
        const a = pick(plain);
        const b = pick(plain);
        if (a !== b) edges.push([a, b, 0.5 + Math.round(rand() * 40) / 100]);
      }
      const rIdx = adHocIndex(skills, edges);
      const ids = skills.map(([id]) => id);
      const tags: JobTag[] = [];
      const tagCount = Math.floor(rand() * 9); // includes 0
      for (let k = 0; k < tagCount; k++) tags.push({ skillId: pick(ids), importance: rand() < 0.6 ? "required" : "preferred" });
      const weights = new Map(ids.filter(() => rand() < 0.7).map((id) => [id, 0.5 + rand() * 2.5] as [string, number]));
      const person = ids.filter(() => rand() < 0.4);
      const extra = pick(ids);

      const before = scoreFit(person, tags, rIdx, weights);
      const after = scoreFit([...person, extra], tags, rIdx, weights);
      const ctx = JSON.stringify({ i, person, extra, tags });
      expect(before.fit, ctx).toBeGreaterThanOrEqual(0);
      expect(before.fit, ctx).toBeLessThanOrEqual(1);
      expect(after.fit, ctx).toBeLessThanOrEqual(1);
      expect(after.fit, ctx).toBeGreaterThanOrEqual(before.fit);
      expect(after.licenseGaps.length, ctx).toBeLessThanOrEqual(before.licenseGaps.length);
    }
  });
});

describe("duplicate tags", () => {
  it("collapse to one tag; required wins over preferred", () => {
    const r = scoreFit(
      ["cash-handling"],
      [pref("customer-service", "nice to have"), req("cash-handling"), req("customer-service", "must"), pref("cash-handling")],
      idx,
    );
    // collapsed: customer-service (required, 0), cash-handling (required, 1) → 0.5
    expect(r.fit).toBeCloseTo(0.5, 12);
    expect(r.matched).toEqual([{ skillId: "cash-handling", credit: 1 }]);
    expect(r.missing).toEqual([{ skillId: "customer-service", importance: "required", evidence: "must" }]);
  });

  it("a duplicate required license is reported once", () => {
    const r = scoreFit([], [req("cna"), req("cna"), pref("cna")], idx);
    expect(r.licenseGaps).toEqual(["cna"]);
    expect(r.missing).toHaveLength(1);
  });

  it("keeps the other copy's evidence if the winner has none", () => {
    const r = scoreFit([], [pref("cna", "CNA preferred"), req("cna")], idx);
    expect(r.missing).toEqual([{ skillId: "cna", importance: "required", evidence: "CNA preferred" }]);
  });
});

describe("rankJobs", () => {
  const fr = (fit: number, tier: FitResult["tier"]): FitResult => ({ fit, tier, matched: [], missing: [], licenseGaps: [] });
  const job = (id: string, payMax: number | null, day: number) => ({ id, payMax, postedAt: new Date(Date.UTC(2026, 11, day)) });
  const ids = (xs: Array<{ job: { id: string } }>) => xs.map((x) => x.job.id);

  it("drops hidden and puts strong before stretch", () => {
    const out = rankJobs([
      { job: job("stretch-hi-fit", 5000, 1), result: fr(0.74, "stretch") },
      { job: job("hidden", 9000, 1), result: fr(0.9, "hidden") },
      { job: job("strong", 1000, 1), result: fr(0.75, "strong") },
    ]);
    expect(ids(out)).toEqual(["strong", "stretch-hi-fit"]);
  });

  it("sorts by fit rounded to one decimal, then pay, then recency", () => {
    const out = rankJobs([
      { job: job("f0.81-pay1500", 1500, 1), result: fr(0.81, "strong") }, // round → 8
      { job: job("f0.79-pay2000", 2000, 1), result: fr(0.79, "strong") }, // round → 8, higher pay wins
      { job: job("f0.95-pay1000", 1000, 1), result: fr(0.95, "strong") }, // round → 10 (0.95*10 = 9.5 → 10)
      { job: job("f0.86-pay1000", 1000, 1), result: fr(0.86, "strong") }, // round → 9
    ]);
    expect(ids(out)).toEqual(["f0.95-pay1000", "f0.86-pay1000", "f0.79-pay2000", "f0.81-pay1500"]);
  });

  it("null pay sorts last within its fit group, then postedAt descending", () => {
    const out = rankJobs([
      { job: job("null-new", null, 20), result: fr(0.8, "strong") },
      { job: job("pay-old", 1600, 1), result: fr(0.8, "strong") },
      { job: job("null-old", null, 2), result: fr(0.8, "strong") },
      { job: job("pay-same-newer", 1600, 10), result: fr(0.8, "strong") },
      { job: job("lower-fit-high-pay", 9000, 30), result: fr(0.7, "strong") },
    ]);
    expect(ids(out)).toEqual(["pay-same-newer", "pay-old", "null-new", "null-old", "lower-fit-high-pay"]);
  });

  it("does not mutate its input", () => {
    const input = [
      { job: job("a", 1, 1), result: fr(0.5, "stretch") },
      { job: job("b", 1, 1), result: fr(0.9, "strong") },
    ];
    rankJobs(input);
    expect(ids(input)).toEqual(["a", "b"]);
  });
});

describe("upskillHints", () => {
  // Person runs a forklift and a pallet jack. Six jobs:
  const person = ["forklift-operation", "pallet-jack"];
  const fo = req("forklift-operation");
  const pj = req("pallet-jack");
  const cert = req("forklift-certification", "Forklift certification required");
  const cs = req("customer-service");
  const jobs = [
    { name: "J1", payMax: 2000, tags: [fo, pj] }, // strong 1.0
    { name: "J2", payMax: 2200, tags: [fo, pj, pref("customer-service")] }, // strong 0.8
    { name: "J3", payMax: 2600, tags: [fo, cert] }, // stretch 0.5 (license gap) → cert unlocks
    { name: "J4", payMax: 2400, tags: [fo, pj, cert] }, // stretch 0.667 → cert unlocks
    { name: "J5", payMax: null, tags: [fo, cs] }, // stretch 0.5 → customer service unlocks
    { name: "J6", payMax: 3000, tags: [fo, pj, cs, cert] }, // stretch 0.5 → cert unlocks (0.75); cs alone leaves the license gap
  ];
  const scored = () => jobs.map((j) => ({ job: { name: j.name, payMax: j.payMax }, result: scoreFit(person, j.tags, idx) }));

  it("fixture tiers are as described", () => {
    expect(scored().map((s) => s.result.tier)).toEqual(["strong", "strong", "stretch", "stretch", "stretch", "stretch"]);
  });

  it("counts jobs unlocked and the median pay gain over current strong jobs", () => {
    // strong median = (2000+2200)/2 = 2100; cert unlocks J3, J4, J6 → median 2600 → +500
    // customer service unlocks only J5, whose pay is unknown → null
    expect(upskillHints(scored())).toEqual([
      { skillId: "forklift-certification", jobsUnlocked: 3, medianPayGainCents: 500 },
      { skillId: "customer-service", jobsUnlocked: 1, medianPayGainCents: null },
    ]);
  });

  it("respects max", () => {
    expect(upskillHints(scored(), 1).map((h) => h.skillId)).toEqual(["forklift-certification"]);
  });

  it("gain is null when the person has no strong jobs", () => {
    const onlyStretch = scored().filter((s) => s.result.tier === "stretch");
    expect(upskillHints(onlyStretch)).toEqual([
      { skillId: "forklift-certification", jobsUnlocked: 3, medianPayGainCents: null },
      { skillId: "customer-service", jobsUnlocked: 1, medianPayGainCents: null },
    ]);
  });

  it("works on results that went through JSON (no in-memory breakdown)", () => {
    const roundTripped = scored().map((s) => ({ job: s.job, result: JSON.parse(JSON.stringify(s.result)) as FitResult }));
    expect(upskillHints(roundTripped)).toEqual(upskillHints(scored()));
  });

  it("never suggests a skill that unlocks nothing, and ignores hidden jobs", () => {
    const hiddenOnly = [{ job: { payMax: 5000 }, result: scoreFit([], [cs, cert, fo], idx) }];
    expect(hiddenOnly[0].result.tier).toBe("hidden");
    expect(upskillHints(hiddenOnly)).toEqual([]);
  });
});
