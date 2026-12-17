import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const findMany = vi.fn();
const queryRaw = vi.fn();
vi.mock("@/lib/prisma", () => ({
  prisma: {
    userSkill: { findMany: (...a: unknown[]) => findMany(...a) },
    analyticsEvent: { create: vi.fn(async () => ({})) },
    $queryRaw: (...a: unknown[]) => queryRaw(...a),
  },
}));
const v2Spy = vi.fn();
vi.mock("@/lib/candidate-match/v2", async (orig) => {
  const real = await orig<typeof import("@/lib/candidate-match/v2")>();
  return {
    ...real,
    queryCandidatesV2: (...a: Parameters<typeof real.queryCandidatesV2>) => {
      v2Spy(...a);
      return real.queryCandidatesV2(...a);
    },
  };
});

import { POST } from "./route";

const rows = [
  { normalizedTerm: "Forklift Operation", rawInput: "Forklift Operation", addedAt: new Date(2), user: { anonymousHandle: "alpha", createdAt: new Date(1) } },
  { normalizedTerm: "Cash Handling", rawInput: "Cash Handling", addedAt: new Date(2), user: { anonymousHandle: "alpha", createdAt: new Date(1) } },
  { normalizedTerm: "Forklift Operation (Logistics)", rawInput: "forklift", addedAt: new Date(3), user: { anonymousHandle: "beta", createdAt: new Date(1) } },
];
const body = { role: "Warehouse", requiredSkills: ["Forklift Operation", "Cash Handling"], optionalSkills: ["Customer Service"] };
const call = async (b: unknown) => (await POST(new Request("http://x/api/employer/candidates", { method: "POST", body: JSON.stringify(b) }))).json();

beforeEach(() => {
  findMany.mockReset().mockResolvedValue(rows);
  queryRaw.mockReset().mockResolvedValue([]);
  v2Spy.mockReset();
});
afterEach(() => {
  delete process.env.MATCH_ENGINE;
});

describe("POST /api/employer/candidates", () => {
  it("flag off: v1 output, unchanged shape and values, v2 never runs", async () => {
    const out = await call(body);
    expect(v2Spy).not.toHaveBeenCalled();
    expect(queryRaw).not.toHaveBeenCalled();
    // The eligibility filter moved to a shared constant; it must be the same filter.
    expect(findMany.mock.calls[0][0].where.user).toEqual({
      anonymousHandle: { not: null },
      email: { not: null },
      OR: [{ emailVerified: { not: null } }, { passwordHash: { not: null } }],
      NOT: [
        { email: { contains: "+clerk_test@" } },
        { email: { endsWith: "@example.com" } },
        { email: { endsWith: "@example.org" } },
        { email: { endsWith: ".invalid" } },
        { email: { endsWith: ".test" } },
      ],
    });
    expect(Object.keys(out).sort()).toEqual(["candidates", "cluster", "source"]);
    expect(out.source).toBe("real");
    // v1 matches normalizedTerm only, case-insensitively: "Forklift Operation (Logistics)" misses.
    expect(out.candidates).toEqual([
      {
        handle: "alpha",
        matchScore: 80,
        matchedRequired: ["Forklift Operation", "Cash Handling"],
        matchedOptional: [],
        missingRequired: [],
        missingOptional: ["Customer Service"],
        totalRequired: 2,
        totalOptional: 1,
        source: "real",
      },
    ]);
  });

  it("MATCH_ENGINE=v2: same fields plus fitTier and explanation; the suffixed term now counts", async () => {
    process.env.MATCH_ENGINE = "v2";
    const out = await call({ ...body, jobId: "job-1" });
    expect(v2Spy).toHaveBeenCalledTimes(1);
    expect(out.source).toBe("real");
    expect(out.candidates.map((c: { handle: string }) => c.handle)).toEqual(["alpha", "beta"]);
    const [alpha, beta] = out.candidates;
    expect(alpha).toMatchObject({ fitTier: "strong", missingRequired: [], totalRequired: 2, totalOptional: 1, source: "real" });
    expect(typeof alpha.explanation.headline).toBe("string");
    expect(beta.fitTier).toBe("stretch");
    expect(beta.missingRequired).toEqual(["Cash Handling"]);
    expect(out.notUsedForMatching).toEqual([]);
  });
});
