import { describe, it, expect } from "vitest";
import { rankJobs, scoreFit, upskillHints, RECOMMENDED_EVIDENCE_PRIOR } from "../score";
import type { JobTag } from "../types";
import { makeIndex } from "./fixtures";

const idx = makeIndex();
const req = (skillId: string): JobTag => ({ skillId, importance: "required" });
const common = new Map([["customer-service", 0.5]]);

describe("evidence prior", () => {
  it("prior 0 is pure coverage (spec §7 unchanged)", () => {
    expect(scoreFit(["customer-service"], [req("customer-service")], idx, common).fit).toBe(1);
  });

  it("one common matched skill is no longer a Strong fit", () => {
    const r = scoreFit(["customer-service"], [req("customer-service")], idx, common, { evidencePrior: 0.5 });
    expect(r.fit).toBeCloseTo(0.5);
    expect(r.tier).toBe("stretch");
  });

  it("at the recommended prior, one common matched skill is too thin to show", () => {
    const r = scoreFit(["customer-service"], [req("customer-service")], idx, common, { evidencePrior: RECOMMENDED_EVIDENCE_PRIOR });
    expect(r.fit).toBeCloseTo(1 / 3);
    expect(r.tier).not.toBe("strong");
  });

  it("a job covered on several skills is still Strong", () => {
    const tags = ["cash-handling", "point-of-sale", "customer-service"].map(req);
    const r = scoreFit(["cash-handling", "point-of-sale", "customer-service"], tags, idx, undefined, { evidencePrior: RECOMMENDED_EVIDENCE_PRIOR });
    expect(r.tier).toBe("strong");
  });

  it("never lowers fit when the person gains a skill, and stays in [0,1]", () => {
    const tags = ["cash-handling", "point-of-sale", "line-cooking"].map(req);
    const a = scoreFit(["cash-handling"], tags, idx, undefined, { evidencePrior: 0.5 });
    const b = scoreFit(["cash-handling", "line-cooking"], tags, idx, undefined, { evidencePrior: 0.5 });
    expect(b.fit).toBeGreaterThanOrEqual(a.fit);
    expect(b.fit).toBeLessThanOrEqual(1);
  });

  it("upskill hints re-score with the same prior", () => {
    const tags = ["cash-handling", "point-of-sale", "customer-service"].map(req);
    const result = scoreFit(["cash-handling", "customer-service"], tags, idx, undefined, { evidencePrior: 3 });
    expect(result.tier).not.toBe("strong");
    // With a huge prior, adding point-of-sale still cannot reach Strong: no hint.
    expect(upskillHints([{ job: { payMax: 2000 }, result }])).toEqual([]);
  });
});

describe("rankJobs tiebreak", () => {
  it("prefers the job that uses more of the person's skills before pay", () => {
    const person = ["cash-handling", "point-of-sale", "customer-service"];
    const one = scoreFit(person, [req("customer-service")], idx);
    const three = scoreFit(person, ["cash-handling", "point-of-sale", "customer-service"].map(req), idx);
    const ranked = rankJobs([
      { job: { payMax: 9000, postedAt: new Date(0), id: "optometrist" }, result: one },
      { job: { payMax: 1800, postedAt: new Date(0), id: "cashier" }, result: three },
    ]);
    expect(ranked.map((r) => r.job.id)).toEqual(["cashier", "optometrist"]);
  });
});
