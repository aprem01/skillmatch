"use client";

/**
 * Caroline 9/20 #12: the user menu's top item linked to /account, which
 * did not exist, so every recruiter clicking their own company name got a
 * 404. (/contact was broken the same way and is now also a real page.)
 */

import { useEffect, useState } from "react";
import SkillmatchHeader from "@/components/SkillmatchHeader";
import { readRecruiterIdentity } from "@/lib/recruiter-identity";

interface Status {
  status?: string;
  companyName?: string;
  workEmail?: string;
  plan?: string;
}

export default function AccountPage() {
  const [identity, setIdentity] = useState({ email: "", companyName: "", known: false });
  const [remote, setRemote] = useState<Status | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const id = readRecruiterIdentity();
    setIdentity(id);
    if (!id.known) {
      setLoading(false);
      return;
    }
    (async () => {
      try {
        const r = await fetch("/api/recruiter/status", { credentials: "include" });
        if (r.ok) setRemote(await r.json());
      } catch {
        // Non-fatal: we still show what we know locally.
      }
      setLoading(false);
    })();
  }, []);

  return (
    <div className="min-h-screen bg-[#FAFAF8]">
      <SkillmatchHeader />
      <main className="max-w-2xl mx-auto px-4 sm:px-6 py-12">
        <h1 className="text-3xl font-bold text-gray-900 mb-1">Your account</h1>
        <p className="text-gray-600 mb-8">
          The company and email this Skilmatch account posts under.
        </p>

        {!identity.known ? (
          <div className="rounded-2xl border border-gray-200 bg-white p-8 text-center">
            <p className="font-semibold text-gray-900 mb-2">You&apos;re not logged in</p>
            <p className="text-sm text-gray-600 mb-6">
              Log in to see your company details and postings.
            </p>
            <a
              href="/login"
              className="inline-flex rounded-xl bg-skTeal px-6 py-3 font-semibold text-white hover:opacity-90"
            >
              Log in
            </a>
          </div>
        ) : (
          <div className="rounded-2xl border border-gray-200 bg-white divide-y divide-gray-100">
            <Row label="Company" value={remote?.companyName || identity.companyName || "—"} />
            <Row label="Work email" value={identity.email} />
            <Row
              label="Verification"
              value={loading ? "Checking…" : remote?.status === "verified" ? "Approved" : remote?.status === "pending" ? "Waiting for approval" : remote?.status === "rejected" ? "Not approved" : "Not verified"}
            />
            {/* Only render a plan when the server actually reports one.
                A blank is honest; a guessed tier is not. */}
            <Row label="Plan" value={loading ? "Checking…" : remote?.plan || "—"} />
            <div className="p-5 flex flex-wrap gap-3">
              <a
                href="/dashboard"
                className="rounded-xl bg-skTeal px-5 py-2.5 font-semibold text-white hover:opacity-90"
              >
                My dashboard
              </a>
              <a
                href="/logout"
                className="rounded-xl border border-gray-300 px-5 py-2.5 font-semibold text-gray-700 hover:bg-gray-50"
              >
                Log out
              </a>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-4 p-5">
      <span className="text-sm font-semibold text-gray-500">{label}</span>
      <span className="text-sm text-gray-900 text-right break-all">{value}</span>
    </div>
  );
}
