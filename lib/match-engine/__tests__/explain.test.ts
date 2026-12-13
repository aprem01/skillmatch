import { describe, it, expect } from "vitest";
import { explainFit } from "../explain";
import { scoreFit } from "../score";
import type { FitResult, JobTag } from "../types";
import { makeIndex } from "./fixtures";

const idx = makeIndex();
const req = (skillId: string, evidence?: string): JobTag => ({ skillId, importance: "required", evidence });
const pref = (skillId: string, evidence?: string): JobTag => ({ skillId, importance: "preferred", evidence });

describe("explainFit wording", () => {
  it("counts the skills you have", () => {
    const r = scoreFit(
      ["home-health-aide", "patient-care", "customer-service", "cpr-first-aid"],
      [req("home-health-aide"), req("patient-care"), req("customer-service"), req("cpr-first-aid"), req("cna", "Must be a CNA")],
      idx,
    );
    const e = explainFit(r, idx);
    expect(e.headline).toBe("You have 4 of 5 skills this job lists. Needs: CNA");
    expect(e.have).toEqual(["Home health aide", "Patient care", "Customer service", "CPR and First Aid"]);
    expect(e.missing).toEqual([{ name: "CNA", quote: "Must be a CNA", isLicense: true }]);
  });

  it("does not add 'license' to a name that already says what it is", () => {
    const r = scoreFit(["forklift-operation"], [req("forklift-operation"), req("forklift-certification")], idx);
    const e = explainFit(r, idx);
    expect(e.headline).toBe("You have 1 of 2 skills this job lists. Needs: Forklift certification");
    expect(e.missing).toEqual([{ name: "Forklift certification", quote: null, isLicense: true }]);
  });

  it("shows close (related) skills under have, not missing", () => {
    const r = scoreFit(["line-cooking", "cash-handling"], [req("cash-handling"), req("food-preparation"), req("dishwashing", "Wash dishes")], idx);
    const e = explainFit(r, idx);
    expect(e.headline).toBe("You have 1 of 3 skills this job lists, and 1 more is close");
    expect(e.have).toEqual(["Cash handling", "Food preparation (close to your Line cooking)"]);
    expect(e.missing).toEqual([{ name: "Dishwashing", quote: "Wash dishes", isLicense: false }]);
  });

  it("lists required gaps before preferred ones, licenses first", () => {
    const r = scoreFit(
      ["cash-handling"],
      [pref("customer-service", "Customer service a plus"), req("cash-handling"), req("point-of-sale", "Run the register"), req("cpr-first-aid")],
      idx,
    );
    // point-of-sale gets 0.6 via cash-handling → close, not missing
    const e = explainFit(r, idx);
    expect(e.missing.map((m) => m.name)).toEqual(["CPR and First Aid", "Customer service"]);
  });

  it("singular wording for one skill", () => {
    const e = explainFit(scoreFit(["cash-handling"], [req("cash-handling")], idx), idx);
    expect(e.headline).toBe("You have 1 of 1 skill this job lists");
  });

  it("gentle wording when you have none yet", () => {
    expect(explainFit(scoreFit([], [req("cash-handling"), req("dishwashing")], idx), idx).headline).toBe(
      "You don't have the 2 skills this job lists yet",
    );
    expect(explainFit(scoreFit([], [req("cash-handling")], idx), idx).headline).toBe("You don't have the skill this job lists yet");
    expect(explainFit(scoreFit(["line-cooking"], [req("food-preparation"), req("dishwashing")], idx), idx).headline).toBe(
      "You don't have the 2 skills this job lists yet, but 1 is close",
    );
  });

  it("a job with no skills", () => {
    const e = explainFit(scoreFit(["cash-handling"], [], idx), idx);
    expect(e).toEqual({ headline: "This job doesn't list any skills yet", have: [], missing: [] });
  });

  it("an id the dictionary doesn't know renders as —, never a guess", () => {
    const r: FitResult = {
      fit: 0.5,
      tier: "stretch",
      matched: [{ skillId: "retired-skill", credit: 1 }],
      missing: [{ skillId: "another-unknown", importance: "required", evidence: null }],
      licenseGaps: [],
    };
    const e = explainFit(r, idx);
    expect(e.have).toEqual(["—"]);
    expect(e.missing).toEqual([{ name: "—", quote: null, isLicense: false }]);
  });

  it("never uses percentages, decimals, or the word AI", () => {
    const people = [[], ["cash-handling"], ["line-cooking", "forklift-operation"], ["cna", "home-health-aide"]];
    const jobs: JobTag[][] = [
      [req("cash-handling"), pref("point-of-sale"), req("customer-service")],
      [req("food-preparation"), req("dishwashing"), req("cpr-first-aid")],
      [req("cna"), req("patient-care"), pref("home-health-aide")],
      [req("forklift-certification"), req("pallet-jack")],
    ];
    for (const p of people) {
      for (const j of jobs) {
        const e = explainFit(scoreFit(p, j, idx), idx);
        const text = [e.headline, ...e.have, ...e.missing.map((m) => m.name)].join(" | ");
        expect(text).not.toMatch(/%|\d\.\d|\bAI\b|percent|score|algorithm/i);
      }
    }
  });
});
