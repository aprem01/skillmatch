/**
 * Namespacing and address validation for recruiter verification tokens.
 *
 * `VerificationToken` is shared: PayRanker and Skilmatch are separate
 * deployments over one Neon database, and both write to this table.
 * PayRanker stores password resets as `reset:<address>`; Skilmatch's
 * recruiter links are `recruiter:<address>`.
 *
 * Two things keep one flow out of the other's rows, and both are
 * necessary — the namespace alone is not enough:
 *
 *  1. Recruiter rows are written and deleted under the `recruiter:`
 *     prefix only.
 *  2. The address is validated to contain no `:` before it is ever
 *     concatenated into an identifier.
 *
 * Without (2) the prefix is decoration. `/api/recruiter/send-verification`
 * is unauthenticated and its only check was `workEmail.includes("@")`,
 * which `reset:victim@example.com` satisfies. Interpolated into a
 * delete-by-identifier, that address reached PayRanker's reset row and
 * let any caller wipe any user's pending password-reset token. The same
 * trick with a `recruiter:` prefix revoked another recruiter's live link.
 *
 * Prefixing a value into a namespaced key is string concatenation, and
 * an unvalidated separator in the value escapes the namespace. Treat it
 * the way you would any other injection.
 */
const PREFIX = "recruiter:";

/**
 * A deliberately narrow work-address check.
 *
 * Rejects `:` so no address can reach another flow's namespace, plus
 * whitespace and a second `@`. Not RFC 5322 — it does not need to be,
 * because every address here is also something a person has to receive
 * mail at. Erring strict costs a rare exotic address a signup; erring
 * loose cost us an unauthenticated delete primitive.
 */
export function isValidWorkEmail(raw: unknown): raw is string {
  if (typeof raw !== "string") return false;
  const addr = raw.toLowerCase().trim();
  if (addr.length < 6 || addr.length > 254) return false;
  return /^[^\s:@]+@[^\s:@]+\.[^\s:@]+$/.test(addr);
}

/**
 * Namespaced identifier to store a recruiter token against.
 *
 * Throws rather than returning a bad key: a caller that skipped
 * validation should fail loudly here, not write a row that a later
 * delete can use to escape the namespace.
 */
export function recruiterIdentifier(email: string): string {
  const addr = email.toLowerCase().trim();
  if (!isValidWorkEmail(addr)) {
    throw new Error("refusing to build an identifier from an invalid address");
  }
  return `${PREFIX}${addr}`;
}

/**
 * Recover the address from a stored identifier.
 *
 * Accepts the bare form too: recruiter links issued before the
 * namespacing exist in production and must keep working until they
 * lapse rather than being invalidated under whoever holds one.
 *
 * Safe where the write path is not, because this is reached only after
 * a lookup by the token's own unique value — the identifier is read out
 * of our row, never taken from the caller.
 */
export function addressFromIdentifier(identifier: string): string {
  const raw = identifier.startsWith(PREFIX)
    ? identifier.slice(PREFIX.length)
    : identifier;
  return raw.toLowerCase().trim();
}
