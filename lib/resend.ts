/**
 * Compatibility shim.
 *
 * Sending moved to lib/email.ts on 2026-09-20 when we switched from
 * Resend to SendGrid — Resend needs an MX record, and adding one on
 * Namecheap means switching Mail Settings off "Email Forwarding", which
 * would have broken forwarding for hello@skilmatch.io.
 *
 * Kept so existing imports do not break. New code should import
 * lib/email.ts directly.
 */
export { isEmailConfigured as isResendConfigured } from "./email";
