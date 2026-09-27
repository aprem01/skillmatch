/**
 * Compatibility shim.
 *
 * Sending moved to lib/email.ts, which is now provider agnostic — the
 * name of this file is only history. Resend -> SendGrid -> Postmark as
 * of 2026-09-20; see lib/email.ts for why.
 *
 * Kept so existing imports do not break. New code should import
 * lib/email.ts directly.
 */
export { isEmailConfigured as isResendConfigured } from "./email";
