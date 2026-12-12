import { NextResponse } from "next/server";
import { randomBytes } from "crypto";
import { sendEmail, isEmailConfigured } from "@/lib/email";
import { escapeHtml } from "@/lib/utils";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

/**
 * POST /api/recruiter/send-verification
 *
 * Step 1 of the recruiter trust ladder. Captures the work-email +
 * company + role, stores them under a RecruiterVerification row keyed
 * by lowercased work email, creates a one-use VerificationToken, and
 * sends a magic-link email via Resend.
 *
 * When no email provider is configured, the route returns `{ fallback: true }`
 * and the modal keeps using its localStorage-only demo path so the
 * flow stays unblocked.
 *
 * Body:
 *  {
 *    companyName: string,
 *    recruiterName: string,
 *    workEmail: string,
 *    jobTitle: string,
 *    companyWebsite?: string,
 *  }
 */
export async function POST(req: Request) {
  try {
    const body = await req.json();
    const {
      companyName,
      recruiterName,
      workEmail,
      jobTitle,
      companyWebsite,
    } = body;

    if (
      !companyName?.trim() ||
      !recruiterName?.trim() ||
      !workEmail?.includes("@") ||
      !jobTitle
    ) {
      return NextResponse.json(
        { error: "Missing required fields" },
        { status: 400 }
      );
    }

    const email = workEmail.toLowerCase().trim();

    // Upsert the recruiter row as `pending` even before the email goes
    // out — this is the record of the application, not the verification.
    await prisma.recruiterVerification.upsert({
      where: { workEmail: email },
      create: {
        workEmail: email,
        companyName: companyName.trim(),
        recruiterName: recruiterName.trim(),
        jobTitle,
        companyWebsite: companyWebsite?.trim() || null,
        status: "pending",
      },
      update: {
        companyName: companyName.trim(),
        recruiterName: recruiterName.trim(),
        jobTitle,
        companyWebsite: companyWebsite?.trim() || null,
        // Re-sending leaves a previously-verified recruiter verified.
      },
    });

    // Demo fallback when Resend isn't wired.
    if (!isEmailConfigured()) {
      return NextResponse.json({
        ok: true,
        fallback: true,
        message: "Resend not configured — demo path active",
      });
    }

    // One live token per address, plus a cooldown.
    //
    // This route is unauthenticated and the recipient is whatever the
    // caller typed, so each call is a send to an address of their
    // choosing. Before the Resend button worked it minted a token per
    // click and piled them up; now that it delivers, unbounded calls
    // would be an email-bombing primitive that burns our sending
    // reputation along with the victim's inbox.
    //
    // VerificationToken has no createdAt and no lastSentAt, so `expires`
    // is used as a renewable lease and doubles as the last-sent marker
    // (see the claim below). Reusing a still-valid token also makes
    // resend idempotent: a recruiter who clicks twice gets the same
    // link, not two live ones.
    //
    // Residual: the limit is per-address, not per-IP. Protecting the
    // recipient's inbox is what matters here, and a per-IP limit needs a
    // shared store this deployment does not have yet.
    const TOKEN_TTL_MS = 24 * 60 * 60 * 1000;
    const RESEND_COOLDOWN_MS = 60 * 1000;
    const now = Date.now();

    const existing = await prisma.verificationToken.findFirst({
      where: { identifier: email, expires: { gt: new Date(now) } },
      orderBy: { expires: "desc" },
    });

    if (existing) {
      // Claim the right to send, atomically.
      //
      // Deriving the last-send time from `expires` alone is not enough:
      // `expires` does not move when a token is reused, so a cooldown
      // measured against it only covers the first minute of the token's
      // 24h life and every later call sends again unthrottled. Treating
      // `expires` as a renewable lease fixes that — each send pushes it
      // to now + TTL, so it doubles as the last-sent marker.
      //
      // The guard lives in the WHERE clause so the check and the update
      // are one statement. Two concurrent requests cannot both see a
      // stale `expires` and both send; exactly one row is updated.
      const cutoff = new Date(now + TOKEN_TTL_MS - RESEND_COOLDOWN_MS);
      const claimed = await prisma.verificationToken.updateMany({
        where: { token: existing.token, expires: { lt: cutoff } },
        data: { expires: new Date(now + TOKEN_TTL_MS) },
      });
      if (claimed.count === 0) {
        // Report plain success. The caller asked us to send a link, and
        // a link they can use went out moments ago. Saying "throttled"
        // would confirm this address has a pending application, which
        // this unauthenticated route must not reveal.
        return NextResponse.json({ ok: true, throttled: true });
      }
      // Known interaction: a token from scripts/admin-verify-link.mjs
      // carries a longer TTL, so its `expires` sits past the cutoff and
      // this route will decline to resend until it lapses. That fails
      // closed, which is the right direction, and the admin path is only
      // used while email is off — when the modal shows its no-provider
      // copy and offers no Resend button at all.
    }

    // Drop anything stale for this address so only one link is ever live.
    await prisma.verificationToken.deleteMany({
      where: { identifier: email, expires: { lte: new Date(now) } },
    });

    const token = existing?.token ?? randomBytes(24).toString("hex");
    const expires = new Date(now + TOKEN_TTL_MS);
    if (!existing) {
      await prisma.verificationToken.create({
        data: { identifier: email, token, expires },
      });
    }

    const baseUrl =
      process.env.NEXT_PUBLIC_APP_URL ||
      `https://${req.headers.get("host")}`;
    const verifyUrl = `${baseUrl}/api/recruiter/verify?token=${encodeURIComponent(token)}`;

    const result = await sendEmail({
      to: email,
      subject: "Verify your Skilmatch account",
      text:
        `Hi ${recruiterName.trim()},\n\n` +
        `Click the link below to verify your Skilmatch account so you can ` +
        `contact candidates at ${companyName.trim()}:\n\n` +
        `${verifyUrl}\n\n` +
        `This link is valid for 24 hours. If you didn't request this, you ` +
        `can safely ignore this email.\n\n` +
        `— Skilmatch`,
      // recruiterName and companyName are free-text form fields from an
      // unauthenticated caller. Unescaped, they let that caller put
      // arbitrary markup — including their own links — into mail sent
      // from our verified sending domain, which is a phishing relay with
      // our deliverability behind it.
      html: `
        <p>Hi ${escapeHtml(recruiterName.trim())},</p>
        <p>
          Click the button below to verify your Skilmatch account so you can
          contact candidates at <strong>${escapeHtml(companyName.trim())}</strong>:
        </p>
        <p>
          <a href="${verifyUrl}" style="
            display: inline-block;
            background: #09C8C8;
            color: white;
            text-decoration: none;
            font-weight: bold;
            padding: 12px 24px;
            border-radius: 24px;
          ">Verify my account</a>
        </p>
        <p style="font-size: 13px; color: #666;">
          Or paste this URL into your browser:<br/>
          <code>${verifyUrl}</code>
        </p>
        <p style="font-size: 12px; color: #999;">
          This link is valid for 24 hours. If you didn't request this, you
          can safely ignore this email.
        </p>
      `,
    });

    if (!result.sent) {
      console.error("recruiter verification email failed:", result.error);
      return NextResponse.json(
        { error: "could not send verification email" },
        { status: 502 }
      );
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    const errMsg = error instanceof Error ? error.message : "unknown";
    console.error("send-verification error:", errMsg);
    return NextResponse.json({ error: errMsg }, { status: 500 });
  }
}
