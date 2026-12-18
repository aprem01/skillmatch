"use client";

import { useCallback, useEffect, useState } from "react";

interface Recruiter {
  workEmail: string;
  companyName: string;
  recruiterName: string;
  jobTitle: string;
  companyWebsite: string | null;
  status: string;
  verifiedAt: string | null;
  updatedAt: string;
  openJobs: number;
}

const KEY = "skillmatch_admin_key";
const LABEL: Record<string, string> = { pending: "Waiting", verified: "Approved", rejected: "Rejected" };

/** /admin/employers — approve or reject employers. Admins only (ADMIN_SECRET). */
export default function EmployerApprovals() {
  const [key, setKey] = useState("");
  const [rows, setRows] = useState<Recruiter[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async (k: string) => {
    if (!k) return;
    setError("");
    const r = await fetch("/api/admin/recruiters", { headers: { authorization: `Bearer ${k}` } }).catch(() => null);
    if (!r || !r.ok) {
      setRows(null);
      setError(r?.status === 401 ? "Wrong admin key" : "Couldn't load employers");
      return;
    }
    sessionStorage.setItem(KEY, k);
    setRows((await r.json()).recruiters);
  }, []);

  useEffect(() => {
    const saved = sessionStorage.getItem(KEY);
    if (saved) {
      setKey(saved);
      load(saved);
    }
  }, [load]);

  async function act(email: string, action: "approve" | "reject", reviewedAt: string) {
    if (action === "reject" && !confirm(`Reject ${email}? Their open jobs will be closed.`)) return;
    setBusy(email);
    const r = await fetch("/api/admin/recruiters", {
      method: "POST",
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
      body: JSON.stringify({ email, action, reviewedAt }),
    }).catch(() => null);
    setBusy(null);
    if (!r || !r.ok) {
      setError(r?.status === 409 ? `${email} changed their details. The list is reloaded; review again.` : `Couldn't ${action} ${email}`);
      await load(key);
      return;
    }
    await load(key);
  }

  const pending = rows?.filter((r) => r.status === "pending").length ?? 0;

  return (
    <div className="min-h-screen bg-coolgray-50 p-6">
      <div className="max-w-5xl mx-auto">
        <h1 className="text-3xl font-bold mb-1">Employer approvals</h1>
        <p className="text-sm text-gray-500 mb-6">
          Employers can post jobs, pay and contact candidates only after you approve them. Rejecting closes their open jobs.
          {" "}<a href="/admin" className="underline">Back to admin</a>
        </p>

        {!rows && (
          <div className="bg-white border border-gray-200 rounded-2xl p-6 max-w-md">
            <label className="block text-sm font-bold text-gray-700 mb-2" htmlFor="admin-key">Admin key</label>
            <input
              id="admin-key"
              type="password"
              value={key}
              onChange={(e) => setKey(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && load(key)}
              className="w-full px-4 py-3 rounded-lg border-2 border-gray-200 focus:outline-none focus:border-teal text-sm"
            />
            <button onClick={() => load(key)} disabled={!key} className="mt-3 w-full bg-teal text-white font-bold py-3 rounded-lg disabled:opacity-50">
              Open
            </button>
          </div>
        )}
        {error && <p className="text-sm text-red-600 my-3 font-medium">{error}</p>}

        {rows && (
          <>
            <p className="text-sm font-semibold text-gray-700 mb-3">
              {pending === 0 ? "Nobody is waiting." : `${pending} waiting for approval.`}
            </p>
            <div className="bg-white border border-gray-200 rounded-2xl divide-y divide-gray-100">
              {rows.length === 0 && <p className="p-5 text-sm text-gray-500">No employers yet.</p>}
              {rows.map((r) => (
                <div key={r.workEmail} className="p-5 flex flex-wrap items-center gap-4">
                  <div className="flex-1 min-w-[260px]">
                    <p className="font-bold text-gray-900">
                      {r.companyName}{" "}
                      <span className={`ml-2 text-xs font-semibold px-2 py-0.5 rounded-full ${r.status === "pending" ? "bg-amber-100 text-amber-800" : r.status === "verified" ? "bg-green-100 text-green-800" : "bg-gray-200 text-gray-700"}`}>
                        {LABEL[r.status] ?? r.status}
                      </span>
                    </p>
                    <p className="text-sm text-gray-600">{r.recruiterName} · {r.jobTitle} · {r.workEmail}</p>
                    <p className="text-xs text-gray-500">
                      {r.companyWebsite ? (
                        <a href={r.companyWebsite} target="_blank" rel="noopener noreferrer" className="underline">{r.companyWebsite}</a>
                      ) : (
                        "No website given"
                      )}
                      {" · "}{r.openJobs} open job{r.openJobs === 1 ? "" : "s"}
                      {" · "}updated {new Date(r.updatedAt).toLocaleDateString()}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    {r.status !== "verified" && (
                      <button disabled={busy === r.workEmail} onClick={() => act(r.workEmail, "approve", r.updatedAt)} className="px-4 py-2 rounded-full bg-teal text-white text-sm font-bold disabled:opacity-50">
                        Approve
                      </button>
                    )}
                    {r.status !== "rejected" && (
                      <button disabled={busy === r.workEmail} onClick={() => act(r.workEmail, "reject", r.updatedAt)} className="px-4 py-2 rounded-full border border-gray-300 text-gray-700 text-sm font-bold disabled:opacity-50">
                        {r.status === "verified" ? "Revoke" : "Reject"}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
