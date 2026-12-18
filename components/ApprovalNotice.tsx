"use client";

import { useEffect, useState } from "react";

/**
 * Tells a signed-in employer, before they try, that an admin hasn't
 * approved their company yet. Renders nothing for anyone else.
 */
export default function ApprovalNotice() {
  const [status, setStatus] = useState<string | null>(null);
  useEffect(() => {
    fetch("/api/recruiter/status", { credentials: "include" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setStatus(d?.profile?.companyName ? d.status : null))
      .catch(() => {});
  }, []);
  if (status !== "pending" && status !== "rejected") return null;
  return (
    <div role="status" className="mb-6 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
      {status === "pending" ? (
        <>
          <span className="font-semibold">Your company is waiting for approval.</span> The Skilmatch team reviews
          every employer. You can post jobs and contact candidates once it&apos;s approved.
        </>
      ) : (
        <>
          <span className="font-semibold">Your company wasn&apos;t approved for Skilmatch.</span> Please{" "}
          <a href="/contact" className="underline">contact us</a> if you think this is a mistake.
        </>
      )}
    </div>
  );
}
