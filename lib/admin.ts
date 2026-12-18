import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";

/**
 * Admin routes: whoever holds ADMIN_SECRET. Sent as a Bearer header only
 * (never a query string, which ends up in logs). Fails closed when unset.
 */
export function requireAdmin(req: Request): true | NextResponse {
  const secret = process.env.ADMIN_SECRET?.trim();
  const given = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  if (!secret || !given) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const a = Buffer.from(given);
  const b = Buffer.from(secret);
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return true;
}
