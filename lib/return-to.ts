/**
 * Open-redirect guard shared by /login, /auth/complete and /profile.
 *
 * Parses the value against a fixed origin and accepts it only if the
 * browser would still resolve it to that same origin. This catches the
 * prefix-check escapes ("//evil", "/\\evil", "/\t/evil", "/%5C%5Cevil"
 * after one decode, etc.) because the URL parser applies the same rules
 * the browser does. Returns a normalised path + query + hash, never a
 * full URL.
 */
const BASE = "https://payranker.invalid";

export function safeReturnTo(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== "string") return null;
  if (raw.length > 2048) return null;
  // Control characters and backslashes have no place in a path we built.
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f\\]/.test(raw)) return null;
  if (!raw.startsWith("/")) return null;
  let url: URL;
  try {
    url = new URL(raw, BASE);
  } catch {
    return null;
  }
  if (url.origin !== BASE) return null;
  const out = `${url.pathname}${url.search}${url.hash}`;
  // Dot-segment normalisation can manufacture a protocol-relative path
  // ("/..//evil.com" → "//evil.com") that a router would treat as a new
  // host even though the origin check above passed. Reject it.
  if (!out.startsWith("/") || out.startsWith("//") || out.startsWith("/\\")) return null;
  return out;
}
