/**
 * Mint a recruiter verification link by hand.
 *
 * Counterpart to PayRanker's scripts/admin-reset-link.mjs, and it exists
 * for the same reason: outbound email is not configured in production, so
 * /api/recruiter/send-verification returns `{ fallback: true }` without
 * ever creating a token or sending anything. A recruiter who signs up
 * waits on an email that was never attempted.
 *
 * This writes the exact row that route would have written, so the link is
 * consumed by the same /api/recruiter/verify handler, marks the same
 * RecruiterVerification row verified, and lands on the same
 * /candidates?verified=1 redirect that refreshes the client cache. It is
 * not a bypass of the verification logic — it is the same logic with the
 * mail step done by a human.
 *
 * Delete this once RESEND_API_KEY and EMAIL_FROM are set and the
 * self-serve flow delivers on its own.
 *
 * Operator-only by design: it needs the production DATABASE_URL in the
 * environment and is not reachable over HTTP. An HTTP endpoint that mints
 * verification tokens would let anyone grant themselves recruiter access
 * to candidate contact details.
 *
 * Usage:
 *   node scripts/admin-verify-link.mjs someone@company.com
 *   node scripts/admin-verify-link.mjs someone@company.com --hours=72
 *   node scripts/admin-verify-link.mjs --list
 *
 * Only send the printed link to the address it was minted for, and only
 * after that person applied from it. Anyone holding the link becomes a
 * verified recruiter for that address.
 */
import { PrismaClient } from "@prisma/client";
import crypto from "node:crypto";
import process from "node:process";

const prisma = new PrismaClient();

const args = process.argv.slice(2);
const wantsList = args.includes("--list");
const email = (args.find((a) => !a.startsWith("--")) || "").toLowerCase().trim();
const hours =
  Number((args.find((a) => a.startsWith("--hours=")) || "").split("=")[1]) || 72;

const BASE = (
  process.env.NEXT_PUBLIC_APP_URL || "https://skilmatch.io"
).replace(/\/+$/, "");

if (wantsList) {
  const rows = await prisma.recruiterVerification.findMany({
    orderBy: { createdAt: "desc" },
    take: 40,
    select: {
      workEmail: true,
      companyName: true,
      status: true,
      createdAt: true,
    },
  });
  for (const r of rows) {
    console.log(
      [
        r.status.padEnd(8),
        r.createdAt.toISOString().slice(0, 10),
        r.workEmail.padEnd(36),
        r.companyName,
      ].join("  ")
    );
  }
  await prisma.$disconnect();
  process.exit(0);
}

// Same narrow check as lib/recruiter-tokens.ts isValidWorkEmail. A `:`
// in the address would escape the token namespace once concatenated
// into an identifier and could revoke another flow's rows. Operator-run
// or not, the address still comes from a keyboard.
const VALID_WORK_EMAIL = /^[^\s:@]+@[^\s:@]+\.[^\s:@]+$/;
if (!email || !VALID_WORK_EMAIL.test(email)) {
  console.error(
    "Usage: node scripts/admin-verify-link.mjs <email> [--hours=N]\n" +
      "       node scripts/admin-verify-link.mjs --list\n" +
      "\n<email> must be a plain address with no ':'."
  );
  process.exit(1);
}
if (!Number.isFinite(hours) || hours <= 0 || hours > 168) {
  console.error("--hours must be between 1 and 168.");
  process.exit(1);
}

// /api/recruiter/verify does `update` on workEmail, not `upsert`, so a
// link minted for an address that never applied would redirect to
// verified=0&reason=server_error. Fail here instead, where the message
// can say why.
const row = await prisma.recruiterVerification.findUnique({
  where: { workEmail: email },
});

if (!row) {
  console.error(
    `No recruiter application for ${email}. Nothing minted.\n` +
      "They have to submit the verification form first — this mints the " +
      "link for an application that already exists."
  );
  const near = await prisma.recruiterVerification.findMany({
    where: { workEmail: { contains: email.split("@")[0].slice(0, 4) } },
    select: { workEmail: true, status: true },
    take: 5,
  });
  if (near.length) {
    console.error("Closest applications on file:");
    for (const n of near) console.error(`  ${n.status.padEnd(8)} ${n.workEmail}`);
  }
  await prisma.$disconnect();
  process.exit(1);
}

// One live token per address, same reasoning as the reset script: a link
// handed out last week should stop working once a new one is issued.
//
// Identifiers are namespaced `recruiter:<address>` because
// VerificationToken is shared with PayRanker over the same database.
// Both shapes are revoked here, unlike in the HTTP route: the address
// has passed the no-`:` check above and was typed by an operator, so a
// bare match cannot be steered onto another flow's rows. Kept in step
// with lib/recruiter-tokens.ts by hand — this is a .mjs script and
// cannot import the TypeScript helper.
const RECRUITER_PREFIX = "recruiter:";
const { count: revoked } = await prisma.verificationToken.deleteMany({
  where: { identifier: { in: [`${RECRUITER_PREFIX}${email}`, email] } },
});

const token = crypto.randomBytes(32).toString("hex");
const expires = new Date(Date.now() + hours * 3600_000);
await prisma.verificationToken.create({
  data: { identifier: `${RECRUITER_PREFIX}${email}`, token, expires },
});

const link = `${BASE}/api/recruiter/verify?token=${encodeURIComponent(token)}`;

console.log("");
console.log(`Recruiter : ${row.recruiterName} <${row.workEmail}>`);
console.log(`Company   : ${row.companyName}`);
console.log(
  `Status    : ${row.status}  (applied ${row.createdAt.toISOString().slice(0, 10)})`
);
if (revoked)
  console.log(
    `Revoked   : ${revoked} earlier verification link${revoked === 1 ? "" : "s"}`
  );
console.log(`Expires   : ${expires.toISOString()}  (${hours}h)`);
console.log("");
console.log(link);
console.log("");
console.log(
  "Send this only to the address above. Whoever opens it becomes a verified recruiter."
);
console.log("");

await prisma.$disconnect();
