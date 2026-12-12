/**
 * Namespacing for recruiter verification tokens.
 *
 * `VerificationToken` is shared: PayRanker and Skilmatch are separate
 * deployments over one Neon database, and both write to this table.
 * PayRanker uses `reset:<address>` for password resets; Skilmatch's
 * recruiter links historically used the bare address.
 *
 * That made /api/recruiter/send-verification's cleanup
 * (`deleteMany where identifier = <address>`) safe only by accident — it
 * depended on a prefix convention held in a different repository. It is
 * not exploitable across the two flows today, but PayRanker's
 * /api/auth/send-verification already generates an email-verification
 * token and carries a TODO to persist it; stored under the bare address,
 * as is the obvious choice, an unauthenticated call to the Skilmatch
 * route would have silently deleted it.
 *
 * Recruiter tokens are now explicitly namespaced so the cleanup can
 * never reach another flow's rows.
 */
const PREFIX = "recruiter:";

/** Namespaced identifier to store against a recruiter token. */
export function recruiterIdentifier(email: string): string {
  return `${PREFIX}${email.toLowerCase().trim()}`;
}

/**
 * Recover the address from a stored identifier.
 *
 * Accepts the bare form too: links issued before this namespacing exist
 * in production and must keep working until they lapse, rather than
 * being invalidated under whoever is holding one.
 */
export function addressFromIdentifier(identifier: string): string {
  const raw = identifier.startsWith(PREFIX)
    ? identifier.slice(PREFIX.length)
    : identifier;
  return raw.toLowerCase().trim();
}

/**
 * Every identifier shape a given recruiter's tokens may be stored under.
 * Used to revoke prior links without touching other flows' rows.
 */
export function recruiterIdentifiers(email: string): string[] {
  const addr = email.toLowerCase().trim();
  return [`${PREFIX}${addr}`, addr];
}
