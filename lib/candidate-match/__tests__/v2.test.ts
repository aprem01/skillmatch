import { describe, it, expect, vi } from "vitest";
import { loadDictionary } from "../../match-engine/dictionary";
import {
  explainForRecruiter,
  jobTagsFromEmployerSkills,
  queryCandidatesV2,
  rankCandidatesV2,
  type CandidateInput,
} from "../v2";

const idx = loadDictionary();
const day = (d: number) => new Date(Date.UTC(2026, 11, d));
const cand = (handle: string, terms: string[], active = day(1)): CandidateInput => ({ handle, terms, lastActiveAt: active });

describe("jobTagsFromEmployerSkills", () => {
  it("maps required/optional strings to tags, keeps the employer's words as evidence and labels", () => {
    const r = jobTagsFromEmployerSkills(["Forklift Operation", "Underwater Basket Weaving"], ["Customer Service"], idx);
    expect(r.tags).toEqual([
      { skillId: "forklift-operation", importance: "required", evidence: "Forklift Operation" },
      { skillId: "customer-service", importance: "preferred", evidence: "Customer Service" },
    ]);
    expect(r.labels.get("forklift-operation")).toBe("Forklift Operation");
    expect(r.unmapped).toEqual(["Underwater Basket Weaving"]);
  });

  it("a skill listed as both required and optional stays required with the required wording", () => {
    const r = jobTagsFromEmployerSkills(["Customer Service"], ["Client Relations"], idx);
    expect(r.tags.map((t) => [t.skillId, t.importance])).toEqual([["customer-service", "required"]]);
    expect(r.labels.get("customer-service")).toBe("Customer Service");
  });
});

describe("rankCandidatesV2", () => {
  const job = jobTagsFromEmployerSkills(
    ["Forklift Operation", "Cash Handling", "Customer Service", "Forklift Certification"],
    [],
    idx,
  );

  it("a candidate term with an ' (Industry)' suffix still maps", () => {
    const out = rankCandidatesV2({
      ...job,
      candidates: [cand("a", ["Forklift Operation (Logistics)", "Cash Handling (Retail)", "Customer Service (Retail)", "Forklift Certification (Industry)"])],
      idx,
    });
    expect(out).toHaveLength(1);
    expect(out[0].fitTier).toBe("strong");
    expect(out[0].missingRequired).toEqual([]);
    expect(out[0].matchedRequired).toEqual(["Forklift Operation", "Cash Handling", "Customer Service", "Forklift Certification"]);
  });

  it("a missing required license lands the candidate in stretch, never strong, and the headline names it", () => {
    const out = rankCandidatesV2({
      ...job,
      candidates: [cand("b", ["Forklift Operation", "Cash Handling", "Customer Service"])],
      idx,
    });
    expect(out[0].fitTier).toBe("stretch");
    expect(out[0].missingRequired).toEqual(["Forklift Certification"]);
    expect(out[0].explanation.headline).toBe("Has 3 of 4 skills this job lists. Needs: Forklift Certification");
    expect(out[0].explanation.missing[0]).toEqual({ name: "Forklift Certification", quote: "Forklift Certification", isLicense: true });
  });

  it("orders by tier, then fit, then most recently active; drops hidden; caps the list", () => {
    const all = ["Forklift Operation", "Cash Handling", "Customer Service", "Forklift Certification"];
    const out = rankCandidatesV2({
      ...job,
      candidates: [
        cand("stretch-new", all.slice(0, 3), day(9)),
        cand("strong-old", all, day(1)),
        cand("strong-new", all, day(5)),
        cand("hidden", ["Cash Handling"], day(10)),
        cand("nothing", [], day(10)),
      ],
      idx,
    });
    expect(out.map((c) => c.handle)).toEqual(["strong-new", "strong-old", "stretch-new"]);
    expect(rankCandidatesV2({ ...job, candidates: [cand("x", all), cand("y", all)], idx, limit: 1 })).toHaveLength(1);
  });

  it("keeps the v1 response fields and adds fitTier and explanation in plain words", () => {
    const [c] = rankCandidatesV2({ ...job, candidates: [cand("a", ["Forklift Operation", "Cash Handling", "Customer Service", "Forklift Certification"])], idx });
    expect(Object.keys(c).sort()).toEqual(
      [
        "handle", "matchScore", "matchedRequired", "matchedOptional", "missingRequired", "missingOptional",
        "totalRequired", "totalOptional", "source", "fitTier", "explanation",
      ].sort(),
    );
    expect(c.source).toBe("real");
    expect(c.totalRequired).toBe(4);
    expect(c.explanation.headline).toBe("Has 4 of 4 skills this job lists");
    expect(c.explanation.headline).not.toMatch(/%|\bAI\b|score/i);
  });

  it("rarity weights change fit; with no weights every skill counts the same", () => {
    const tags = jobTagsFromEmployerSkills(["Forklift Operation", "Cash Handling"], [], idx);
    const c = [cand("a", ["Forklift Operation"])];
    expect(rankCandidatesV2({ ...tags, candidates: c, idx })[0].matchScore).toBe(50);
    const weights = new Map([["forklift-operation", 3]]);
    expect(rankCandidatesV2({ ...tags, candidates: c, idx, weights })[0].matchScore).toBe(75);
  });
});

describe("explainForRecruiter", () => {
  it("speaks about the candidate, not to them", () => {
    const tags = jobTagsFromEmployerSkills(["Forklift Operation"], [], idx);
    const [c] = rankCandidatesV2({ ...tags, candidates: [cand("a", ["Pallet Jack"])], idx });
    if (c) {
      expect(c.explanation.headline).not.toMatch(/\byou\b/i);
      expect(c.explanation.have.join(" ")).not.toMatch(/\byour\b/i);
    }
    const none = explainForRecruiter({ fit: 0, tier: "hidden", matched: [], missing: [], licenseGaps: [] }, idx);
    expect(none.headline).toBe("This job doesn't list any skills yet");
  });
});

describe("queryCandidatesV2 (db stubbed)", () => {
  function stubDb(opts: { jobRows?: unknown[]; statRows?: unknown[]; skillRows?: unknown[] }) {
    const $queryRaw = vi.fn(async (strings: TemplateStringsArray) => {
      const sql = strings.join("?");
      if (sql.includes('FROM "JobSkill"')) return opts.jobRows ?? [];
      if (sql.includes('FROM "SkillStat"')) return opts.statRows ?? [];
      throw new Error("unexpected query " + sql);
    });
    const findMany = vi.fn(async () => opts.skillRows ?? []);
    return { db: { $queryRaw, userSkill: { findMany } } as never, $queryRaw, findMany };
  }
  const row = (handle: string, normalizedTerm: string, rawInput = normalizedTerm) => ({
    normalizedTerm,
    rawInput,
    addedAt: day(3),
    user: { anonymousHandle: handle, createdAt: day(1) },
  });

  it("keeps the employer's skills authoritative and adds verified tags only as preferred", async () => {
    const { db } = stubDb({
      jobRows: [{ skillId: "cash-handling", importance: "required", evidence: "Must handle cash", isRequired: true }],
      skillRows: [row("a", "Cash Handling (Retail)"), row("b", "Forklift Operation")],
    });
    const r = await queryCandidatesV2(db, { required: ["Forklift Operation"], optional: [], jobId: "job1" });
    expect(r.tagSource).toBe("both");
    // b has the employer's required skill; a only the AI-noticed, now-preferred one.
    expect(r.candidates[0].handle).toBe("b");
    expect(r.candidates[0].missingRequired).toEqual([]);
  });

  it("falls back to the employer's strings, maps rawInput too, and uses only eligible users", async () => {
    const { db, findMany } = stubDb({
      skillRows: [row("a", "Something Else", "forklift")],
    });
    const r = await queryCandidatesV2(db, { required: ["Forklift Operation", "Juggling Flaming Torches"], optional: [], jobId: null });
    expect(r.tagSource).toBe("employer-skills");
    expect(r.notUsedForMatching).toEqual(["Juggling Flaming Torches"]);
    expect(r.candidates.map((c) => c.handle)).toEqual(["a"]);
    const where = (findMany.mock.calls[0] as unknown as [{ where: { user: Record<string, unknown> } }])[0].where.user;
    expect(where).toMatchObject({ anonymousHandle: { not: null }, email: { not: null }, OR: [{ emailVerified: { not: null } }, { passwordHash: { not: null } }] });
  });

  it("returns nothing (and runs no queries) for an empty basket with no job", async () => {
    const { db, $queryRaw, findMany } = stubDb({});
    const r = await queryCandidatesV2(db, { required: [], optional: [], jobId: null });
    expect(r.candidates).toEqual([]);
    expect($queryRaw).not.toHaveBeenCalled();
    expect(findMany).not.toHaveBeenCalled();
  });
});

describe("mergeEmployerAndJobTags", () => {
  it("keeps every employer skill with its importance and adds unlisted verified tags as preferred", async () => {
    const { mergeEmployerAndJobTags } = await import("../v2");
    const employer = { tags: [{ skillId: "forklift-operation", importance: "required" as const, evidence: "Forklift" }], labels: new Map([["forklift-operation", "Forklift"]]) };
    const merged = mergeEmployerAndJobTags(employer, [
      { skillId: "forklift-operation", importance: "preferred", evidence: "x" },
      { skillId: "pallet-jack-operation", importance: "required", evidence: "pallet jack" },
    ]);
    expect(merged.tags).toEqual([
      { skillId: "forklift-operation", importance: "required", evidence: "Forklift" },
      { skillId: "pallet-jack-operation", importance: "preferred", evidence: "pallet jack" },
    ]);
    expect(merged.labels.get("forklift-operation")).toBe("Forklift");
  });
});
