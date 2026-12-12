-- Cooldown clock for recruiter verification sends. Additive only.
--
-- /api/recruiter/send-verification is unauthenticated and mails whatever
-- address the caller typed, so it needs a per-address send throttle. It
-- previously derived one from VerificationToken.expires, which is the
-- wrong clock for two reasons: that table is shared with PayRanker's
-- password-reset tokens and legitimately holds several rows per
-- identifier, so it cannot take a UNIQUE constraint to make an upsert
-- atomic; and a first send has no token to measure against at all, so
-- concurrent first requests for a fresh address all passed the gate.
--
-- RecruiterVerification already has exactly one row per workEmail, so a
-- conditional UPDATE against this column is an atomic claim that covers
-- the first send and every resend identically.
ALTER TABLE "RecruiterVerification"
  ADD COLUMN IF NOT EXISTS "lastVerificationSentAt" TIMESTAMP(3);
