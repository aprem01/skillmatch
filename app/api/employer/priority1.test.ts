import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  recruiterVerification: { findUnique: vi.fn() },
  job: { create: vi.fn(), findFirst: vi.fn(), findUnique: vi.fn(), update: vi.fn() },
  user: { findFirst: vi.fn() },
  application: { findFirst: vi.fn(), create: vi.fn(), update: vi.fn() },
  subscription: { findUnique: vi.fn() },
  analyticsEvent: { create: vi.fn(async () => ({})) },
}));
vi.mock("@/lib/prisma", () => ({ prisma: db }));
vi.mock("@/lib/session", () => ({
  sessionFromCookieHeader: (c: string | null) => (c ? { email: "owner@agency.com" } : null),
}));
vi.mock("@/lib/safety", () => ({ screenInput: vi.fn(async () => ({ verdict: "allow" })), BLOCK_MESSAGE_EMPLOYER: "no" }));

import { POST as postJob } from "./jobs/route";
import { PATCH } from "./jobs/[id]/route";
import { screenInput } from "@/lib/safety";
import { POST as interview } from "./interview-request/route";
import { POST as checkout } from "../billing/checkout/route";

const call = (fn: (r: Request) => Promise<Response>, body: unknown, signedIn = true) =>
  fn(new Request("http://x/api", { method: "POST", headers: signedIn ? { cookie: "s=1" } : {}, body: JSON.stringify(body) }));
const jobBody = {
  role: "Home Health Aide — Personal Care", location: "60130", payMin: 3400, payMax: 3400, employer: "Spoofed Inc",
  requiredSkills: ["Light housekeeping and laundry", "Client dignity and privacy"], optionalSkills: ["Dementia care"],
};

beforeEach(() => {
  vi.clearAllMocks();
  db.recruiterVerification.findUnique.mockResolvedValue({ status: "verified", companyName: "Hello Green Fairy" });
  db.job.create.mockResolvedValue({ id: "j1" });
});

describe("posting a job", () => {
  it("is published under the verified company, tagged so PayRanker can match it at once", async () => {
    expect((await call(postJob, jobBody)).status).toBe(200);
    const { data } = db.job.create.mock.calls[0][0];
    expect(data).toMatchObject({ employer: "Hello Green Fairy", source: "employer", isActive: true, payMin: 3400, taggedVersion: 2001 });
    const rows = data.requiredSkills.create as Array<{ normalizedTerm: string; skillId?: string; importance?: string }>;
    expect(rows.filter((r) => !r.skillId).map((r) => r.normalizedTerm)).toEqual(jobBody.requiredSkills);
    expect(rows.filter((r) => r.skillId).map((r) => [r.skillId, r.importance])).toEqual([
      ["light-housekeeping", "required"], ["laundry", "required"], ["dementia-care", "preferred"],
    ]);
  });
  it("is left for the tagging run when no skill maps", async () => {
    await call(postJob, { ...jobBody, requiredSkills: ["Zorbing"], optionalSkills: [] });
    expect(db.job.create.mock.calls[0][0].data.taggedVersion).toBeUndefined();
  });
});

describe("base pay", () => {
  it("is mandatory on a new post", async () => {
    for (const pay of [{ payMin: null, payMax: null }, { payMin: undefined }, { payMin: 1, payMax: 1 }]) {
      const res = await call(postJob, { ...jobBody, ...pay });
      expect(res.status).toBe(400);
      expect((await res.json()).message).toMatch(/pay/);
    }
    expect(db.job.create).not.toHaveBeenCalled();
  });
  it("can be changed but not removed by an edit", async () => {
    db.job.findFirst.mockResolvedValue({ id: "j1" });
    db.job.findUnique.mockResolvedValue({ payMin: 3400, payMax: 3400 });
    const patch = (body: unknown) => call((r) => PATCH(r, { params: Promise.resolve({ id: "j1" }) }), body);
    expect((await patch({ payMin: null, payMax: null })).status).toBe(400);
    expect(db.job.update).not.toHaveBeenCalled();
    expect((await patch({ payMin: 3600, payMax: 3600 })).status).toBe(200);
  });
});

describe("unverified recruiters", () => {
  for (const [name, fn] of [["post a job", postJob], ["request an interview", interview], ["choose a plan", checkout]] as const) {
    it(`cannot ${name}`, async () => {
      expect((await call(fn, jobBody, false)).status).toBe(401);
      for (const [row, code] of [
        [null, "not_verified"],
        [{ status: "verified", companyName: " " }, "not_verified"],
        [{ status: "pending", companyName: "X" }, "pending_approval"],
        [{ status: "rejected", companyName: "X" }, "not_approved"],
      ] as const) {
        db.recruiterVerification.findUnique.mockResolvedValue(row);
        const res = await call(fn, { ...jobBody, handle: "h", jobId: "j", plan: "starter" });
        expect(res.status).toBe(403);
        expect((await res.json()).code).toBe(code);
      }
      expect(db.job.create).not.toHaveBeenCalled();
      expect(db.application.create).not.toHaveBeenCalled();
    });
  }
});

it("an interview can only go to a candidate employers are allowed to see", async () => {
  db.job.findFirst.mockResolvedValue({ id: "j1" });
  db.user.findFirst.mockResolvedValue(null);
  expect((await call(interview, { handle: "demo", jobId: "j1" })).status).toBe(404);
  expect(JSON.stringify(db.user.findFirst.mock.calls[0][0].where)).toContain("emailVerified");
});

describe("changing a job", () => {
  const patch = (body: unknown) => call((r) => PATCH(r, { params: Promise.resolve({ id: "j1" }) }), body);
  beforeEach(() => { db.job.findFirst.mockResolvedValue({ id: "j1" }); });

  it("unverified: may close, may not reopen or edit", async () => {
    db.recruiterVerification.findUnique.mockResolvedValue({ status: "pending", companyName: "X" });
    expect((await patch({ action: "reopen" })).status).toBe(403);
    expect((await patch({ title: "New" })).status).toBe(403);
    expect(db.job.update).not.toHaveBeenCalled();
    expect((await patch({ action: "close", reason: "Hiring Paused" })).status).toBe(200);
  });
  it("screens an edited title like a new post", async () => {
    vi.mocked(screenInput).mockResolvedValueOnce({ verdict: "block" } as Awaited<ReturnType<typeof screenInput>>);
    expect((await patch({ title: "bad" })).status).toBe(422);
    expect(db.job.update).not.toHaveBeenCalled();
    expect((await patch({ title: "Caregiver" })).status).toBe(200);
  });
});
