"use client";

import { useState } from "react";
import { ArrowRight, Loader2 } from "lucide-react";
import { writeRecruiterBlob, type RecruiterProfile } from "@/lib/recruiter-client";

const PERSONAL_EMAIL_DOMAINS = [
  "gmail.com", "yahoo.com", "outlook.com", "hotmail.com", "icloud.com",
  "aol.com", "live.com", "proton.me", "protonmail.com",
];
const JOB_TITLES = [
  "Recruiter", "HR Manager", "Hiring Manager", "Talent Acquisition Manager", "CEO / Founder", "Other",
];
const input =
  "w-full px-4 py-2.5 rounded-xl border-2 border-gray-200 bg-white focus:outline-none focus:border-teal text-sm";
const label = "block text-xs font-bold uppercase tracking-wider text-gray-600 mb-1";

/**
 * Company details for a signed-in recruiter. The email is already verified
 * by the sign-in code, so it is shown, not asked for.
 */
export default function RecruiterProfileForm({
  email,
  initial,
  onSaved,
  onCancel,
  submitLabel = "Continue",
}: {
  email: string;
  initial?: Partial<RecruiterProfile> | null;
  onSaved: (profile: RecruiterProfile) => void;
  onCancel?: () => void;
  submitLabel?: string;
}) {
  const [companyName, setCompanyName] = useState(initial?.companyName || "");
  const [recruiterName, setRecruiterName] = useState(initial?.recruiterName || "");
  const [jobTitle, setJobTitle] = useState(initial?.jobTitle || "");
  const [companyWebsite, setCompanyWebsite] = useState(initial?.companyWebsite || "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const domain = email.split("@")[1]?.toLowerCase() || "";
  const requiresWebsite = PERSONAL_EMAIL_DOMAINS.includes(domain);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!companyName.trim() || !recruiterName.trim() || !jobTitle) {
      setError("Please fill in all required fields.");
      return;
    }
    if (requiresWebsite && !companyWebsite.trim()) {
      setError("We need your company website when you use a personal email.");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/auth/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ companyName, recruiterName, jobTitle, companyWebsite: companyWebsite.trim() || undefined }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      writeRecruiterBlob(data.email, data.profile);
      onSaved(data.profile);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save your details.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div>
        <span className={label}>Work Email</span>
        <p className="text-sm font-medium text-gray-900 break-all">{email}</p>
        <p className="text-xs text-gray-500 mt-0.5">Verified when you logged in.</p>
      </div>
      <div>
        <label className={label} htmlFor="rp-company">Company Name</label>
        <input id="rp-company" className={input} value={companyName} onChange={(e) => setCompanyName(e.target.value)} required />
      </div>
      <div>
        <label className={label} htmlFor="rp-name">Your Name</label>
        <input id="rp-name" className={input} value={recruiterName} onChange={(e) => setRecruiterName(e.target.value)} required autoComplete="name" />
      </div>
      {requiresWebsite && (
        <div>
          <label className={label} htmlFor="rp-site">Company Website</label>
          <input id="rp-site" type="url" className={input} value={companyWebsite} onChange={(e) => setCompanyWebsite(e.target.value)} placeholder="https://yourcompany.com" />
          <p className="text-xs text-amber-600 mt-1.5">Personal email detected, so we need your company website.</p>
        </div>
      )}
      <div>
        <label className={label} htmlFor="rp-title">Job Title</label>
        <select id="rp-title" className={`${input} appearance-none cursor-pointer`} value={jobTitle} onChange={(e) => setJobTitle(e.target.value)} required>
          <option value="">Select your role…</option>
          {JOB_TITLES.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
      </div>
      {error && <p role="alert" className="text-sm text-red-600 font-medium">{error}</p>}
      <div className="flex items-center justify-end gap-3 pt-2">
        {onCancel && (
          <button type="button" onClick={onCancel} className="px-5 py-2.5 rounded-full text-sm font-bold text-gray-600 bg-gray-200 hover:bg-gray-300 transition-colors">
            Cancel
          </button>
        )}
        <button type="submit" disabled={saving} className="inline-flex items-center gap-1.5 px-6 py-2.5 rounded-full text-sm font-bold text-white bg-teal hover:bg-teal-dark transition-colors disabled:opacity-60">
          {saving ? <Loader2 size={14} className="animate-spin" /> : null}
          {submitLabel} <ArrowRight size={14} />
        </button>
      </div>
    </form>
  );
}
