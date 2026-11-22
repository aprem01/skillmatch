import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { sendEmail, isEmailConfigured } from "@/lib/email";
import { attributionFromCookieHeader, describeAttribution } from "@/lib/attribution";
import { escapeHtml, singleLine } from "@/lib/utils";

/**
 * Employer contact / inbound lead.
 *
 * This route did not exist until 2026-11-11. app/contact/page.tsx posted
 * to /api/contact believing it was shared with PayRanker's route — but
 * the two apps are separate deployments on separate domains, so every
 * employer message posted into a 404 and was lost. The form showed its
 * error state, so nobody was told "sent" falsely, but the message was
 * gone. Verified against production before writing this: POST
 * https://skilmatch.io/api/contact -> 404.
 *
 * The database row is the record of truth. Email is only the ping — if
 * the notification fails the submission still succeeds, because the
 * message is already saved. (PayRanker learned this from Caroline on
 * 9/20: her test was stored correctly but nobody was notified, so from
 * her side it looked like it had gone nowhere.)
 *
 * Employer leads are logged under their own event name so they can be
 * counted on their own. "contact_submitted" on PayRanker is jobseeker
 * traffic plus, as of today, 36 rows of automated test submissions.
 */

export const dynamic = "force-dynamic";

const MAX_MESSAGE = 5000;

/** Keeps synthetic traffic out of the conversion count. */
function looksLikeTest(email: string, message: string): boolean {
  const e = email.toLowerCase();
  if (e.endsWith("@example.com") || e.endsWith("@test.com")) return true;
  if (/^(loop|retest|probe|smoke)\b/i.test(message.trim())) return true;
  if (/automated (loop|retest|test)/i.test(message)) return true;
  return false;
}

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => null);
    const { name, email, company, message } = body || {};

    const cleanMessage = typeof message === "string" ? message.trim() : "";
    if (!cleanMessage || cleanMessage.length > MAX_MESSAGE) {
      return NextResponse.json(
        { error: `Message is required (max ${MAX_MESSAGE} chars)` },
        { status: 400 }
      );
    }

    const cleanEmail = typeof email === "string" ? email.trim().slice(0, 200) : "";
    const cleanName = typeof name === "string" ? name.trim().slice(0, 120) : "";
    const cleanCompany = typeof company === "string" ? company.trim().slice(0, 160) : "";

    const attr = attributionFromCookieHeader(req.headers.get("cookie"));
    const isTest = looksLikeTest(cleanEmail, cleanMessage);

    await prisma.analyticsEvent.create({
      data: {
        event: "employer_contact_submitted",
        metadata: JSON.stringify({
          name: cleanName,
          email: cleanEmail,
          company: cleanCompany,
          message: cleanMessage,
          source: "skilmatch",
          isTest,
          attribution: attr,
        }),
      },
    });

    if (!isTest && isEmailConfigured()) {
      const to = process.env.CONTACT_NOTIFY_TO || "";
      if (to) {
        const via = describeAttribution(attr);
        const result = await sendEmail({
          to,
          subject: singleLine(`Skilmatch employer lead: ${cleanCompany || cleanEmail || "unknown"}`),
          text:
            `From: ${cleanName || "(no name)"} <${cleanEmail || "no email"}>\n` +
            `Company: ${cleanCompany || "(not given)"}\n` +
            `Came via: ${via}\n\n${cleanMessage}`,
          // Escape everything. Name, company and message come from form
          // fields and the campaign comes from the landing URL's query
          // string, so each is an injection vector into the mail we read.
          html:
            `<p><strong>From:</strong> ${escapeHtml(cleanName || "(no name)")} &lt;${escapeHtml(cleanEmail || "no email")}&gt;</p>` +
            `<p><strong>Company:</strong> ${escapeHtml(cleanCompany || "(not given)")}</p>` +
            `<p><strong>Came via:</strong> ${escapeHtml(via)}</p>` +
            `<hr/><p style="white-space:pre-wrap">${escapeHtml(cleanMessage)}</p>`,
        });
        if (!result.sent) {
          // Never fail the user's submission because our ping failed.
          console.error("employer contact notify failed:", result.error);
        }
      }
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    const errMsg = error instanceof Error ? error.message : "unknown";
    console.error("employer contact submit error:", errMsg);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
