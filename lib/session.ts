import crypto from "crypto";

/**
 * skilmatch_session — HMAC-signed cookie bound to a recruiter's work email.
 * Minted ONLY by /api/auth/session after Clerk has verified the address.
 *
 * Payload: base64url(email).expiryEpochMs.hmacHex — the email is encoded
 * because addresses contain dots, which is the separator.
 */
export const SESSION_COOKIE = "skilmatch_session";
const SESSION_MAX_AGE_S = 60 * 60 * 24 * 30; // 30 days

let _secret: string | null = null;
function getSessionSecret(): string {
  if (_secret) return _secret;
  const envSecret = process.env.SESSION_SECRET;
  if (envSecret && envSecret.length >= 32) {
    _secret = envSecret;
    return _secret;
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error("SESSION_SECRET env var is required in production (min 32 chars).");
  }
  _secret = crypto.createHash("sha256").update("skilmatch-dev-only-secret").digest("hex");
  return _secret;
}

function sign(payload: string): string {
  return crypto.createHmac("sha256", getSessionSecret()).update(payload).digest("hex");
}

export function signSessionCookie(email: string): { value: string; expires: Date } {
  const expires = new Date(Date.now() + SESSION_MAX_AGE_S * 1000);
  const payload = `${Buffer.from(email.toLowerCase()).toString("base64url")}.${expires.getTime()}`;
  return { value: `${payload}.${sign(payload)}`, expires };
}

export function verifySessionCookie(raw: string | null | undefined): { email: string } | null {
  if (!raw) return null;
  const parts = raw.split(".");
  if (parts.length !== 3) return null;
  const [enc, expiryStr, sig] = parts;
  const expiry = Number(expiryStr);
  if (!Number.isFinite(expiry) || expiry < Date.now()) return null;
  const a = Buffer.from(sig, "hex");
  const b = Buffer.from(sign(`${enc}.${expiryStr}`), "hex");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  const email = Buffer.from(enc, "base64url").toString("utf8").toLowerCase();
  if (!email.includes("@")) return null;
  return { email };
}

export function sessionFromCookieHeader(cookieHeader: string | null): { email: string } | null {
  if (!cookieHeader) return null;
  const raw = cookieHeader
    .split(";")
    .map((c) => c.trim())
    .find((c) => c.startsWith(`${SESSION_COOKIE}=`))
    ?.slice(SESSION_COOKIE.length + 1);
  return verifySessionCookie(raw);
}

export const SESSION_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
};
