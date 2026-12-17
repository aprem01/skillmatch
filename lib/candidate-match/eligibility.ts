import type { Prisma } from "@prisma/client";

/**
 * Who may be shown to an employer as a candidate. Shared by the v1 and v2
 * candidate rankers so the two can never disagree about eligibility.
 *
 * Caroline / pre-launch integrity, 2026-11-04: this used to require only an
 * anonymousHandle, so 92 of 100 "candidates" shown to employers were seeded
 * fixtures with no email address — handles like demoloori137 and
 * test_anna_60660. An employer paying to contact one would be contacting
 * nobody.
 *
 * profileComplete is NOT a usable filter: the fixtures were seeded with it set
 * to true. Reachability is the real test — an email to send to, and proof a
 * person registered: a Clerk-verified email (since 2026-12-11) or, for
 * accounts older than that, a password. Requiring the password alone hid
 * everyone who signed in after passwords were dropped, including existing
 * workers, whose old hash is cleared on their first code sign-in.
 *
 * example.com / .invalid / .test are IANA-reserved and can never belong to a
 * real person, so a seeded fixture that happens to carry credentials still
 * cannot reach an employer. Belt and braces: one such row
 * (test_r8_hha_top_60660) survived the reachability filter because it had
 * both an email and a hash.
 */
export const ELIGIBLE_CANDIDATE_WHERE = {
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
} satisfies Prisma.UserWhereInput;
