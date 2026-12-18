import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  recruiterVerification: { findUnique: vi.fn(), upsert: vi.fn(), update: vi.fn(), updateMany: vi.fn(), findMany: vi.fn() },
  job: { updateMany: vi.fn(), groupBy: vi.fn() },
  analyticsEvent: { create: vi.fn(async () => ({})) },
}));
vi.mock("@/lib/prisma", () => ({ prisma: db }));
vi.mock("@/lib/session", () => ({
  sessionFromCookieHeader: (c: string | null) => (c ? { email: "owner@agency.com" } : null),
}));

import { POST as saveProfile } from "../auth/profile/route";
import { GET as list, POST as decide } from "./recruiters/route";
import { requireVerifiedRecruiter } from "@/lib/recruiter-session";
import { statusAfterProfileSave } from "@/lib/recruiter-approval";

const req = (body: unknown, headers: Record<string, string> = {}) =>
  new Request("http://x/api", { method: "POST", headers: { cookie: "s=1", ...headers }, body: JSON.stringify(body) });
const profile = { companyName: "Hello Green Fairy", recruiterName: "Ann", jobTitle: "Owner", companyWebsite: "https://hgf.com" };
const ADMIN = { authorization: "Bearer s3cret-key" };

beforeEach(() => {
  vi.clearAllMocks();
  process.env.ADMIN_SECRET = "s3cret-key";
  db.recruiterVerification.upsert.mockImplementation(async ({ create }) => create);
  db.job.updateMany.mockResolvedValue({ count: 2 });
});

describe("an employer can never approve themselves", () => {
  it("a new company is saved as pending", async () => {
    db.recruiterVerification.findUnique.mockResolvedValue(null);
    expect((await saveProfile(req(profile))).status).toBe(200);
    const { create, update } = db.recruiterVerification.upsert.mock.calls[0][0];
    expect(create.status).toBe("pending");
    expect(update.status).toBe("pending");
  });
  it("renaming an approved company sends it back to review", () => {
    const cur = { status: "verified", companyName: "Hello Green Fairy", companyWebsite: "https://hgf.com" };
    expect(statusAfterProfileSave(cur, { companyName: "hello green fairy ", companyWebsite: "https://hgf.com/" })).toBe("verified");
    expect(statusAfterProfileSave(cur, { companyName: "Amazon", companyWebsite: "https://hgf.com" })).toBe("pending");
    expect(statusAfterProfileSave(cur, { companyName: "Hello Green Fairy", companyWebsite: "https://other.com" })).toBe("pending");
    expect(statusAfterProfileSave({ ...cur, status: "rejected" }, cur)).toBe("pending");
  });
  it("a pending employer is told why they can't act yet", async () => {
    db.recruiterVerification.findUnique.mockResolvedValue({ status: "pending", companyName: "X" });
    const res = (await requireVerifiedRecruiter(req({}))) as Response;
    expect(res.status).toBe(403);
    expect((await res.json()).code).toBe("pending_approval");
  });
});

describe("admin approval", () => {
  it("needs the admin key, and fails closed when none is set", async () => {
    expect((await list(new Request("http://x"))).status).toBe(401);
    expect((await decide(req({ email: "a@b.co", action: "approve" }, { authorization: "Bearer wrong-key!" }))).status).toBe(401);
    delete process.env.ADMIN_SECRET;
    expect((await decide(req({ email: "a@b.co", action: "approve" }, { authorization: "Bearer " }))).status).toBe(401);
    expect(db.recruiterVerification.update).not.toHaveBeenCalled();
  });
  it("approves exactly the details that were reviewed", async () => {
    const seen = "2026-12-17T10:00:00.000Z";
    db.recruiterVerification.findUnique.mockResolvedValue({ companyName: "X" });
    db.recruiterVerification.updateMany.mockResolvedValue({ count: 1 });
    expect((await decide(req({ email: "A@B.co", action: "approve", reviewedAt: seen }, ADMIN))).status).toBe(200);
    expect(db.recruiterVerification.updateMany.mock.calls[0][0]).toMatchObject({ where: { workEmail: "a@b.co", updatedAt: new Date(seen) }, data: { status: "verified" } });
    expect(db.job.updateMany).not.toHaveBeenCalled();
    db.recruiterVerification.updateMany.mockResolvedValue({ count: 0 });
    expect((await decide(req({ email: "a@b.co", action: "approve", reviewedAt: seen }, ADMIN))).status).toBe(409);
    expect((await decide(req({ email: "a@b.co", action: "approve" }, ADMIN))).status).toBe(400);
  });
  it("an employer's save never writes approved, and keeps an approval it didn't touch", async () => {
    db.recruiterVerification.findUnique.mockResolvedValue({ status: "verified", companyName: profile.companyName, companyWebsite: profile.companyWebsite });
    await saveProfile(req(profile));
    const { create, update } = db.recruiterVerification.upsert.mock.calls[0][0];
    expect(update.status).toBeUndefined();
    expect(create.status).toBe("pending");
  });
  it("rejecting closes the employer's open jobs", async () => {
    db.recruiterVerification.findUnique.mockResolvedValue({ companyName: "X" });
    const res = await decide(req({ email: "a@b.co", action: "reject" }, ADMIN));
    expect(await res.json()).toMatchObject({ status: "rejected", jobsClosed: 2 });
    expect(db.job.updateMany.mock.calls[0][0]).toMatchObject({ where: { recruiterEmail: "a@b.co", isActive: true }, data: { isActive: false } });
  });
  it("refuses unknown actions and unknown employers", async () => {
    expect((await decide(req({ email: "a@b.co", action: "delete" }, ADMIN))).status).toBe(400);
    db.recruiterVerification.findUnique.mockResolvedValue(null);
    expect((await decide(req({ email: "a@b.co", action: "approve" }, ADMIN))).status).toBe(404);
  });
});
