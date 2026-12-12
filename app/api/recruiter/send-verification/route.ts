import { NextResponse } from "next/server";
import { randomBytes } from "crypto";
import { sendEmail, isEmailConfigured } from "@/lib/email";
import { escapeHtml } from "@/lib/utils";
import {
  recruiterIdentifier,
  isValidWorkEmail,
} from "@/lib/recruiter-tokens";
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
      !isValidWorkEmail(workEmail) ||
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

    // Per-address send throttle, claimed atomically.
    //
    // This route is unauthenticated and mails whatever address the
    // caller typed, so each call is a send to an address of their
    // choosing. Without a throttle it is an email-bombing primitive
    // that burns our sending reputation along with the victim's inbox.
    //
    // The clock lives on RecruiterVerification, not on
    // VerificationToken.expires as four earlier attempts did. That table
    // is shared with PayRanker's password-reset tokens and legitimately
    // holds several rows per identifier, so it cannot take the UNIQUE
    // constraint an atomic upsert would need — and a first send has no
    // token to measure against at all, which left concurrent first
    // requests for a fresh address all passing the gate.
    //
    // RecruiterVerification has exactly one row per workEmail (upserted
    // above, so it always exists by now), which makes this conditional
    // UPDATE a real claim: of two concurrent requests the second blocks
    // on the row lock, re-evaluates the WHERE against the committed
    // value, matches nothing and does not send. First send and resend go
    // through the identical path.
    const TOKEN_TTL_MS = 24 * 60 * 60 * 1000;
    const RESEND_COOLDOWN_MS = 60 * 1000;
    const now = Date.now();

    const claimed = await prisma.recruiterVerification.updateMany({
      where: {
        workEmail: email,
        OR: [
          { lastVerificationSentAt: null },
          {
            lastVerificationSentAt: {
              lt: new Date(now - RESEND_COOLDOWN_MS),
            },
          },
        ],
      },
      data: { lastVerificationSentAt: new Date(now) },
    });

    if (claimed.count === 0) {
      // Report plain success. The caller asked us to send a link, and a
      // link they can use went out moments ago. Saying "throttled" would
      // confirm this address has a pending application, which this
      // unauthenticated route must not reveal.
      return NextResponse.json({ ok: true, throttled: true });
    }

    // Past the claim we are the only sender for this address in this
    // window, so the token write needs no further guarding. Rotate to a
    // fresh secret and leave exactly one live link: every link then dies
    // 24h after its own issue, and a leaked or forwarded one stops
    // working at the next send instead of outliving it.
    //
    // The identifier is namespaced (`recruiter:<address>`) and the
    // address is validated to hold no `:`, so this cleanup cannot reach
    // another flow's rows. Both halves are needed — without the
    // validation the prefix is decoration, since a submitted
    // `reset:victim@example.com` would concatenate straight past it.
    //
    // Legacy bare-identifier rows are deliberately NOT deleted here.
    // Matching them would mean deleting by an unprefixed, caller-derived
    // key, which is the escape itself; they lapse on their own instead.
    // See lib/recruiter-tokens.ts.
    const token = randomBytes(24).toString("hex");
    await prisma.verificationToken.deleteMany({
      where: { identifier: recruiterIdentifier(email) },
    });
    await prisma.verificationToken.create({
      data: {
        identifier: recruiterIdentifier(email),
        token,
        expires: new Date(now + TOKEN_TTL_MS),
      },
    });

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
