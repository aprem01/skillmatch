/** Free mailbox providers: the address proves a person, not a company, so we also ask for a website. */
const PERSONAL_EMAIL_DOMAINS = new Set([
  "gmail.com", "yahoo.com", "outlook.com", "hotmail.com", "icloud.com",
  "aol.com", "live.com", "proton.me", "protonmail.com",
]);

export function isPersonalEmail(email: string): boolean {
  return PERSONAL_EMAIL_DOMAINS.has(email.split("@")[1]?.toLowerCase() ?? "");
}
