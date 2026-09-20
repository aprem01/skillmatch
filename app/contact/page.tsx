"use client";

/**
 * Caroline 9/20: the user menu linked to /contact, which 404'd.
 * Submissions post to the same endpoint PayRanker's contact form uses, so
 * messages land in one place.
 */

import { useState } from "react";
import SkillmatchHeader from "@/components/SkillmatchHeader";
import { readRecruiterIdentity } from "@/lib/recruiter-identity";

export default function ContactPage() {
  const [email, setEmail] = useState(() => readRecruiterIdentity().email);
  const [message, setMessage] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setState("sending");
    try {
      const r = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, message, source: "skilmatch" }),
      });
      setState(r.ok ? "sent" : "error");
    } catch {
      setState("error");
    }
  }

  return (
    <div className="min-h-screen bg-[#FAFAF8]">
      <SkillmatchHeader />
      <main className="max-w-xl mx-auto px-4 sm:px-6 py-12">
        <h1 className="text-3xl font-bold text-gray-900 mb-1">Contact us</h1>
        <p className="text-gray-600 mb-8">
          Questions about posting, candidates or billing. We read every message.
        </p>

        {state === "sent" ? (
          <div className="rounded-2xl border border-green-200 bg-green-50 p-6">
            <p className="font-semibold text-green-900">Thanks — we got your message.</p>
            <p className="text-sm text-green-800 mt-1">
              We&apos;ll reply to {email || "your email"}.
            </p>
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-5">
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-1.5">Your email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-xl border-2 border-gray-200 px-4 py-3 focus:border-skTeal focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-1.5">Message</label>
              <textarea
                required
                rows={6}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                className="w-full rounded-xl border-2 border-gray-200 px-4 py-3 focus:border-skTeal focus:outline-none"
              />
            </div>
            {state === "error" && (
              <p className="text-sm text-red-600" role="alert">
                That didn&apos;t send. Please try again.
              </p>
            )}
            <button
              type="submit"
              disabled={state === "sending"}
              className="rounded-xl bg-skTeal px-6 py-3 font-semibold text-white hover:opacity-90 disabled:opacity-60"
            >
              {state === "sending" ? "Sending…" : "Send message"}
            </button>
          </form>
        )}
      </main>
    </div>
  );
}
