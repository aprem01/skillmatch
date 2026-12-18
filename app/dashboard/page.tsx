"use client";

import ApprovalNotice from "@/components/ApprovalNotice";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import SkillmatchHeader from "@/components/SkillmatchHeader";
import { readRecruiterIdentity } from "@/lib/recruiter-identity";
import {
  AlertCircle,
  Check,
  ChevronDown,
  Clock,
  Plus,
  Search,
  X,
} from "lucide-react";

type OpenJob = {
  id: string;
  title: string;
  pay: string;
  type: string;
  location: string;
  postedDays: number;
  awaitingResponse?: number;
  metrics: {
    requiredSkills: number;
    lowMatchSkills: number;
    candidates: number;
    saved: number;
    savedBadge?: number;
    conversations: number;
    interviewsScheduled: number;
    offersSent: number;
  };
  skills: { name: string; lowMatch?: boolean }[];
};

type ClosedJob = {
  id: string;
  title: string;
  pay: string;
  type: string;
  location: string;
  closedOn: string;
  hires: number;
  metrics: {
    hires: number;
    candidates: number;
    interviews: number;
  };
};

const DEFAULT_SKILLS = [
  { name: "Solar Panels" },
  { name: "Electrical Wiring" },
  { name: "OSHA Certified" },
  { name: "Blueprint Reading", lowMatch: true },
  { name: "Roofing", lowMatch: true },
  { name: "Safety Compliance" },
  { name: "Troubleshooting" },
  { name: "Equipment Installation", lowMatch: true },
];

const OPEN_JOBS: OpenJob[] = [
  {
    id: "j1",
    title: "Solar Installer",
    pay: "$35/hr",
    type: "Full-time",
    location: "Forest Park, IL",
    postedDays: 2,
    awaitingResponse: 2,
    metrics: {
      requiredSkills: 8,
      lowMatchSkills: 3,
      candidates: 18,
      saved: 5,
      savedBadge: 1,
      conversations: 7,
      interviewsScheduled: 3,
      offersSent: 1,
    },
    skills: DEFAULT_SKILLS,
  },
  {
    id: "j2",
    title: "Project Manager",
    pay: "$45/hr",
    type: "Full-time",
    location: "Chicago, IL",
    postedDays: 5,
    metrics: {
      requiredSkills: 7,
      lowMatchSkills: 1,
      candidates: 12,
      saved: 3,
      conversations: 4,
      interviewsScheduled: 2,
      offersSent: 0,
    },
    skills: DEFAULT_SKILLS,
  },
  {
    id: "j3",
    title: "Solar Installer",
    pay: "$35/hr",
    type: "Full-time",
    location: "LaGrange, IL",
    postedDays: 5,
    metrics: {
      requiredSkills: 8,
      lowMatchSkills: 2,
      candidates: 9,
      saved: 2,
      conversations: 3,
      interviewsScheduled: 1,
      offersSent: 0,
    },
    skills: DEFAULT_SKILLS,
  },
  {
    id: "j4",
    title: "Electrician",
    pay: "$55/hr",
    type: "Part-time",
    location: "Chicago, IL",
    postedDays: 6,
    awaitingResponse: 3,
    metrics: {
      requiredSkills: 6,
      lowMatchSkills: 1,
      candidates: 14,
      saved: 4,
      conversations: 5,
      interviewsScheduled: 2,
      offersSent: 0,
    },
    skills: DEFAULT_SKILLS,
  },
  {
    id: "j5",
    title: "Sales Associate",
    pay: "$28/hr",
    type: "Full-time",
    location: "Chicago, IL",
    postedDays: 10,
    awaitingResponse: 5,
    metrics: {
      requiredSkills: 5,
      lowMatchSkills: 0,
      candidates: 22,
      saved: 6,
      conversations: 8,
      interviewsScheduled: 4,
      offersSent: 2,
    },
    skills: DEFAULT_SKILLS,
  },
  {
    id: "j6",
    title: "Solar Installer",
    pay: "$35/hr",
    type: "Full-time",
    location: "Berwyn, IL",
    postedDays: 14,
    metrics: {
      requiredSkills: 8,
      lowMatchSkills: 2,
      candidates: 7,
      saved: 1,
      conversations: 2,
      interviewsScheduled: 1,
      offersSent: 0,
    },
    skills: DEFAULT_SKILLS,
  },
];

const CLOSED_JOBS: ClosedJob[] = [
  {
    id: "c1",
    title: "Solar Installer",
    pay: "$35/hr",
    type: "Full-time",
    location: "Forest Park, IL",
    closedOn: "Mar 20, 2026",
    hires: 2,
    metrics: { hires: 2, candidates: 28, interviews: 5 },
  },
  {
    id: "c2",
    title: "Project Manager",
    pay: "$45/hr",
    type: "Full-time",
    location: "Chicago, IL",
    closedOn: "Mar 19, 2026",
    hires: 1,
    metrics: { hires: 1, candidates: 32, interviews: 6 },
  },
  {
    id: "c3",
    title: "Solar Installer",
    pay: "$35/hr",
    type: "Full-time",
    location: "LaGrange, IL",
    closedOn: "Mar 17, 2026",
    hires: 1,
    metrics: { hires: 1, candidates: 19, interviews: 4 },
  },
  {
    id: "c4",
    title: "Electrician",
    pay: "$55/hr",
    type: "Part-time",
    location: "Chicago, IL",
    closedOn: "Mar 10, 2026",
    hires: 0,
    metrics: { hires: 0, candidates: 11, interviews: 2 },
  },
  {
    id: "c5",
    title: "Sales Associate",
    pay: "$28/hr",
    type: "Full-time",
    location: "Chicago, IL",
    closedOn: "Mar 3, 2026",
    hires: 1,
    metrics: { hires: 1, candidates: 24, interviews: 5 },
  },
  {
    id: "c6",
    title: "Solar Installer",
    pay: "$35/hr",
    type: "Full-time",
    location: "Berwyn, IL",
    closedOn: "Feb 27, 2026",
    hires: 1,
    metrics: { hires: 1, candidates: 16, interviews: 3 },
  },
];

const TEAL = "#00B7C2";
const TEAL_DARK = "#0E8A93";
const AMBER = "#F5B400";
const YELLOW = "#F2D023";
const GREEN = "#3DC36B";
const RED = "#E0463A";

function Dot({ color, outline = false }: { color: string; outline?: boolean }) {
  return (
    <span
      className="inline-block w-2.5 h-2.5 rounded-full mr-2 shrink-0"
      style={
        outline
          ? { border: `2px solid ${color}`, background: "transparent" }
          : { background: color }
      }
    />
  );
}

export default function DashboardPage() {
  const [tab, setTab] = useState<"open" | "closed">("open");
  const [search, setSearch] = useState("");
  // Caroline 6/27 Round 4: live recruiter jobs from /api/employer/jobs.
  // Replaces the hardcoded OPEN_JOBS fixture on mount. Falls back to
  // the fixture when the API has nothing for this recruiter.
  // Caroline 8/26 Round 8: FPO OPEN_JOBS / CLOSED_JOBS must not be
  // shown as real postings — start empty, populate from the API. Legacy
  // fixtures are only shown when ?demo=1 is present.
  const isDemoDashboard =
    typeof window !== "undefined" &&
    new URLSearchParams(window.location.search).get("demo") === "1";
  // Real per-job match counts arrive asynchronously from
  // /api/employer/candidates. Until they land, job.metrics.candidates
  // still holds applicationCount, so the summary must say it is counting
  // rather than print a number that is about to change.
  const [matchCountsLoaded, setMatchCountsLoaded] = useState(false);
  // Distinct candidate handles across all open jobs (deduped).
  const [distinctCandidateCount, setDistinctCandidateCount] = useState(0);
  const [liveOpenJobs, setLiveOpenJobs] = useState<OpenJob[]>(
    isDemoDashboard ? OPEN_JOBS : []
  );
  const [liveClosedJobs, setLiveClosedJobs] = useState<ClosedJob[]>(
    isDemoDashboard ? CLOSED_JOBS : []
  );
  const router = useRouter();
  const [dashboardLoaded, setDashboardLoaded] = useState(false);
  // True when we cannot tell who this recruiter is. We show a prompt to
  // log in rather than guessing and showing someone else's jobs.
  const [needsLogin, setNeedsLogin] = useState(false);
  // Distinguishes "you have no jobs" from "we could not load them".
  const [loadFailed, setLoadFailed] = useState(false);
  // Kept in state because the close/reopen handlers run outside the loader
  // and must send the owning email with every write.
  const [recruiterEmail, setRecruiterEmail] = useState("");
  // Caroline 7/28 Round 7: recruiters using Skilmatch for multiple
  // companies need to see which company they're currently posting for.
  const [companyName, setCompanyName] = useState<string>("");

  useEffect(() => {
    // Caroline 9/20 #15: this used to fall back to a demo recruiter when
    // identity was missing, so she was shown two jobs that were not hers
    // ($24/hr CNA and $21/hr HHA, both the demo account's) while her own
    // four jobs sat in the database. Showing one recruiter another's
    // postings is the same failure as inventing numbers: it looks real and
    // it is not. An unidentified session now says so.
    const identity = readRecruiterIdentity();
    const recruiterEmail = identity.email;
    setRecruiterEmail(recruiterEmail);
    let resolvedCompany = identity.companyName;
    if (!identity.known) {
      setNeedsLogin(true);
      setDashboardLoaded(true);
      return;
    }
    if (!resolvedCompany) {
      // Derive from email domain as a reasonable default
      const domain = recruiterEmail.split("@")[1]?.split(".")[0];
      if (domain) resolvedCompany = domain.charAt(0).toUpperCase() + domain.slice(1);
    }
    setCompanyName(resolvedCompany || "Your Company");

    async function load() {
      try {
        const openRes = await fetch(
          `/api/employer/jobs?email=${encodeURIComponent(recruiterEmail)}&status=open`
        );
        if (openRes.status === 401 || openRes.status === 403) {
          // Identity in localStorage but no (or a different) session —
          // e.g. a browser from before sign-in codes. Ask them to log in.
          try { localStorage.removeItem("skillmatch_verification"); } catch {}
          setNeedsLogin(true);
          setDashboardLoaded(true);
          return;
        }
        if (!openRes.ok) throw new Error(`open jobs ${openRes.status}`);
        const openJson = await openRes.json();
        if (Array.isArray(openJson.jobs) && openJson.jobs.length > 0) {
          const mapped: OpenJob[] = openJson.jobs.map(
            (j: {
              id: string;
              title: string;
              location: string;
              payMax: number;
              shiftType: string;
              postedAt: string;
              requiredSkills?: string[];
              applicationCount?: number;
            }) => {
              const daysAgo = Math.max(
                0,
                Math.floor(
                  (Date.now() - new Date(j.postedAt).getTime()) /
                    (1000 * 60 * 60 * 24)
                )
              );
              return {
                id: j.id,
                title: j.title,
                pay: `$${(j.payMax / 100).toFixed(0)}/hr`,
                type: j.shiftType === "part_time" ? "Part-time" : "Full-time",
                location: j.location,
                postedDays: daysAgo,
                awaitingResponse: 0,
                metrics: {
                  requiredSkills: (j.requiredSkills || []).length,
                  lowMatchSkills: 0,
                  candidates: j.applicationCount || 0,
                  saved: 0,
                  conversations: 0,
                  interviewsScheduled: 0,
                  offersSent: 0,
                },
                skills: (j.requiredSkills || []).map((name) => ({ name })),
              };
            }
          );
          setLiveOpenJobs(mapped);

          // Caroline 9/9 #7: every job showed "0 Candidates" because the
          // dashboard rendered applicationCount (how many people APPLIED),
          // not how many candidates MATCH. The Edgewater jobs match 24
          // candidates between them; the recruiter saw zero and concluded
          // the matching engine was dead. Fetch real match counts per job.
          void Promise.all(
            openJson.jobs.map(async (j: { id: string; requiredSkills?: string[]; optionalSkills?: string[]; title: string }) => {
              try {
                const r = await fetch("/api/employer/candidates", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    role: j.title,
                    requiredSkills: j.requiredSkills || [],
                    optionalSkills: j.optionalSkills || [],
                    // Used only when MATCH_ENGINE=v2 (the job's verified skill tags).
                    jobId: j.id,
                  }),
                });
                const cj = await r.json();
                const list: { handle: string }[] = cj.candidates || [];
                return {
                  id: j.id,
                  count: list.length,
                  handles: list.map((c) => c.handle).filter(Boolean),
                };
              } catch {
                return {
                  id: j.id,
                  count: null as number | null,
                  handles: [] as string[],
                };
              }
            })
          ).then((counts) => {
            setLiveOpenJobs((prev) =>
              prev.map((job) => {
                const hit = counts.find((c) => c.id === job.id);
                return hit && hit.count !== null
                  ? { ...job, metrics: { ...job.metrics, candidates: hit.count } }
                  : job;
              })
            );
            // Distinct PEOPLE, not per-job matches. One caregiver who
            // matches all three open roles is one candidate in this
            // summary, not three — summing the per-job counts would tell
            // a recruiter with a 30-person pool that they have 90.
            const distinct = new Set<string>();
            for (const c of counts) for (const h of c.handles) distinct.add(h);
            setDistinctCandidateCount(distinct.size);
            setMatchCountsLoaded(true);
          });
        }
        const closedRes = await fetch(
          `/api/employer/jobs?email=${encodeURIComponent(recruiterEmail)}&status=closed`
        );
        const closedJson = await closedRes.json();
        if (Array.isArray(closedJson.jobs) && closedJson.jobs.length > 0) {
          const mapped: ClosedJob[] = closedJson.jobs.map(
            (j: {
              id: string;
              title: string;
              location: string;
              payMax: number;
              shiftType: string;
              closedAt: string;
              applicationCount?: number;
            }) => ({
              id: j.id,
              title: j.title,
              pay: `$${(j.payMax / 100).toFixed(0)}/hr`,
              type: j.shiftType === "part_time" ? "Part-time" : "Full-time",
              location: j.location,
              closedOn: j.closedAt
                ? new Date(j.closedAt).toLocaleDateString("en-US", {
                    month: "short",
                    day: "numeric",
                    year: "numeric",
                  })
                : "Recently",
              hires: 0,
              metrics: { hires: 0, candidates: j.applicationCount || 0, interviews: 0 },
            })
          );
          setLiveClosedJobs(mapped);
        }
        setDashboardLoaded(true);
      } catch {
        // A failed load must not render as "No jobs yet". That told a
        // recruiter their postings were gone when we simply could not
        // reach them.
        setLoadFailed(true);
        setDashboardLoaded(true);
      }
    }
    load();
  }, []);
  // Caroline 5/22: dashboard opens with all jobs collapsed — recruiter
  // scans the list, expands what they want.
  const [expandedOpen, setExpandedOpen] = useState<string | null>(null);
  const [expandedClosed, setExpandedClosed] = useState<string | null>(null);
  const [skillsModalJob, setSkillsModalJob] = useState<OpenJob | null>(null);

  // Caroline 5/22: clicking the arrow next to "N candidates awaiting
  // response" opens a small modal listing the awaiting candidates by
  // handle; selecting one routes to /messages with that thread open.
  // Handles are synthetic for MVP — real data wiring lives in the
  // /api/employer/messages route on the backend.
  const [awaitingFor, setAwaitingFor] = useState<OpenJob | null>(null);
  // Caroline 6/27 Round 4: Close Job modal with reason dropdown.
  // Manual close — never auto-inferred. Reasons captured for analytics.
  const [closeJobFor, setCloseJobFor] = useState<OpenJob | null>(null);
  const [closeReason, setCloseReason] = useState<string>("");
  // Saved-candidates handle picker (clicking the small arrow next to
  // "5 Saved" routes to the candidates list filtered to those handles).
  const [savedFor, setSavedFor] = useState<OpenJob | null>(null);

  // Synthetic saved candidate handles per job — same scheme as the
  // awaiting picker. Real backend wiring deferred.
  function savedHandles(job: OpenJob): string[] {
    const POOL = ["KeqJLS","JoeMy395","MuuYu301","Foaky222","Tosds403","SeDo130","ZesRe501"];
    const n = job.metrics.saved || 0;
    const seed = job.id.charCodeAt(job.id.length - 1) % POOL.length;
    return Array.from({ length: n }, (_, i) => POOL[(seed + i) % POOL.length]);
  }

  // CLOSE_REASONS per Caroline's spec — analytics dropdown captures
  // why employers close. Useful signal for product loop.
  const CLOSE_REASONS = [
    "Position Filled (via Skilmatch)",
    "Position Filled (other source)",
    "Hiring Paused",
    "Budget Change",
    "Internal Hire / Promotion",
    "Role Canceled",
    "Seasonal Hiring Ended",
    "Duplicate Posting",
    "Other",
  ];

  // Synthetic candidate handles per job. Stable per-job so the modal
  // feels real; real backend will return the actual awaiting candidates.
  function awaitingHandles(job: OpenJob): string[] {
    const POOL = [
      "KeqJLS",
      "JoeMy395",
      "MuuYu301",
      "Foaky222",
      "Tosds403",
      "SeDo130",
      "ZesRe501",
    ];
    const n = job.awaitingResponse || 0;
    // Seed pick from job id so it's stable across renders
    const seed = job.id.charCodeAt(job.id.length - 1) % POOL.length;
    return Array.from({ length: n }, (_, i) => POOL[(seed + i) % POOL.length]);
  }

  const filteredOpen = useMemo(() => {
    if (!search.trim()) return liveOpenJobs;
    const q = search.toLowerCase();
    return liveOpenJobs.filter(
      (j) =>
        j.title.toLowerCase().includes(q) ||
        j.location.toLowerCase().includes(q) ||
        j.type.toLowerCase().includes(q)
    );
  }, [search, liveOpenJobs]);

  /**
   * Total candidates matching the recruiter's open jobs.
   *
   * null while the per-job counts are still in flight — the summary
   * renders "Counting…" rather than a placeholder number. Every value
   * here comes from /api/employer/candidates, the same engine the
   * Candidates page uses.
   */
  const totalMatchedCandidates = useMemo(() => {
    if (!matchCountsLoaded) return null;
    return distinctCandidateCount;
  }, [matchCountsLoaded, distinctCandidateCount]);

  const filteredClosed = useMemo(() => {
    if (!search.trim()) return liveClosedJobs;
    const q = search.toLowerCase();
    return liveClosedJobs.filter(
      (j) =>
        j.title.toLowerCase().includes(q) ||
        j.location.toLowerCase().includes(q) ||
        j.type.toLowerCase().includes(q)
    );
  }, [search, liveClosedJobs]);

  return (
    <div className="min-h-screen bg-[#F5F5F5]">
      {/* Caroline 9/20 #14: the Dashboard rendered its own header with no
          user menu, so there was no way to see which account you were in,
          reach Account, or log out. It now uses the same header as every
          other authenticated page. */}
      <SkillmatchHeader />

      {/* Caroline 9/20 #15: an unidentified session used to be shown the
          demo recruiter's jobs. Now it says what is wrong and offers the
          way out, rather than presenting someone else's data as yours. */}
      {loadFailed && !needsLogin && (
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-12 text-center">
          <h1 className="text-xl font-bold text-gray-900 mb-2">
            We couldn&apos;t load your jobs
          </h1>
          <p className="text-base text-gray-600 max-w-md mx-auto mb-6 leading-relaxed">
            Your postings are safe. Something went wrong fetching them, so
            we&apos;re not going to pretend the list is empty.
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="inline-flex items-center justify-center rounded-xl bg-skTeal px-6 py-3 font-semibold text-white hover:opacity-90"
          >
            Try again
          </button>
        </div>
      )}

      {needsLogin && (
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-16 text-center">
          <h1 className="text-2xl font-bold text-gray-900 mb-2">
            We can&apos;t tell which account you&apos;re in
          </h1>
          <p className="text-base text-gray-600 max-w-md mx-auto mb-6 leading-relaxed">
            Log in to see your own jobs and candidates. We won&apos;t show you
            another company&apos;s postings in the meantime.
          </p>
          <a
            href="/login"
            className="inline-flex items-center justify-center rounded-xl bg-skTeal px-6 py-3 font-semibold text-white hover:opacity-90"
          >
            Log in
          </a>
        </div>
      )}

      {/* Body */}
      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-8">
        <ApprovalNotice />
        {/* Caroline 7/28 Round 7: company identification banner so recruiters
            managing multiple companies always know which one they're posting for. */}
        {companyName && (
          <div className="mb-4 flex items-center justify-between rounded-xl border border-skTeal/25 bg-skTeal/[0.06] px-4 py-3">
            <div className="flex items-center gap-3 min-w-0">
              <span className="text-[11px] font-bold uppercase tracking-wider text-gray-500">
                Posting for
              </span>
              <span className="text-base font-bold text-skTeal truncate">
                {companyName}
              </span>
            </div>
            <a
              href="/account"
              className="shrink-0 text-xs font-semibold text-gray-500 hover:text-skTeal underline underline-offset-2"
            >
              Switch
            </a>
          </div>
        )}
        {/* Top action row */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
          {/* Caroline: bright blue + rounded box (not pill) */}
          <Link
            href="/post-job"
            className="inline-flex items-center gap-2 rounded-xl px-6 py-4 font-bold text-white shadow-md hover:shadow-lg transition bg-skTeal-bright hover:opacity-90"
          >
            <Plus className="w-5 h-5" strokeWidth={3} />
            <span className="leading-tight">
              Create a
              <br className="hidden sm:block" />
              <span className="sm:hidden"> </span>New Job
            </span>
          </Link>
          <div className="relative w-full sm:w-72">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search Jobs"
              className="w-full bg-white border-2 rounded-full pl-5 pr-12 py-2.5 text-sm focus:outline-none focus:ring-2"
              style={{
                borderColor: TEAL,
                // @ts-expect-error css var
                "--tw-ring-color": TEAL,
              }}
            />
            <Search
              className="absolute right-4 top-1/2 -translate-y-1/2 w-4 h-4"
              style={{ color: TEAL }}
            />
          </div>
        </div>

        {/* Tab switcher card */}
        <div className="bg-white rounded-2xl shadow-sm overflow-hidden">
          <div className="grid grid-cols-2 border-b border-gray-200">
            <button
              type="button"
              onClick={() => setTab("open")}
              className={`flex items-center justify-center gap-2 py-4 font-semibold transition ${
                tab === "open"
                  ? "bg-white text-gray-800"
                  : "bg-gray-50 text-gray-400"
              }`}
            >
              <span>Open Jobs</span>
              <span className="bg-gray-200 text-gray-700 rounded-full px-2.5 py-0.5 text-xs font-bold">
                {liveOpenJobs.length}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setTab("closed")}
              className={`flex items-center justify-center gap-2 py-4 font-semibold transition ${
                tab === "closed"
                  ? "bg-white text-gray-800"
                  : "bg-gray-50 text-gray-400"
              }`}
            >
              <span>Closed Jobs</span>
              <span className="bg-gray-200 text-gray-700 rounded-full px-2.5 py-0.5 text-xs font-bold">
                {liveClosedJobs.length}
              </span>
            </button>
          </div>

          {!needsLogin && !loadFailed && tab === "open" ? (
            <div>
              {/* Status summary.
                  These were three hardcoded numbers — "2 candidates
                  awaiting response", "3 interviews this week", "1 offer
                  pending" — shown to every recruiter as if they were
                  their own pipeline. Standing rule: every displayed
                  number must trace to a real engine output.

                  What is real: the per-job match counts fetched from
                  /api/employer/candidates, and the open-job count. There
                  is no interview or offer model in the schema, so those
                  two lines had no possible source and are gone until
                  there is one. */}
              <div className="px-6 py-5 border-b border-gray-200">
                <div className="font-bold mb-2" style={{ color: TEAL }}>
                  You have:
                </div>
                <div className="flex flex-col gap-1.5 text-sm">
                  <div className="flex items-center" style={{ color: TEAL }}>
                    <Dot color={TEAL} />
                    <span className="font-semibold">
                      {filteredOpen.length}{" "}
                      {filteredOpen.length === 1 ? "open job" : "open jobs"}
                    </span>
                  </div>
                  <div className="flex items-center" style={{ color: TEAL }}>
                    <AlertCircle
                      className="w-4 h-4 mr-2"
                      style={{ color: AMBER }}
                      fill={AMBER}
                      stroke="white"
                    />
                    <span className="font-semibold">
                      {totalMatchedCandidates === null
                        ? "Counting matching candidates…"
                        : `${totalMatchedCandidates} matching ${
                            totalMatchedCandidates === 1
                              ? "candidate"
                              : "candidates"
                          } across your open jobs`}
                    </span>
                  </div>
                </div>
              </div>

              {/* Job rows — Caroline 8/26 Round 8: empty state when the
                  recruiter hasn't created any jobs yet. */}
              {dashboardLoaded && filteredOpen.length === 0 && (
                <div className="px-6 py-12 text-center">
                  <p className="text-base font-bold text-gray-800 mb-2">
                    No jobs yet.
                  </p>
                  <p className="text-sm text-gray-500 mb-5 max-w-md mx-auto leading-relaxed">
                    Create your first job to start finding candidates.
                  </p>
                  <Link
                    href="/post-job"
                    className="inline-flex items-center gap-2 rounded-xl px-5 py-3 font-bold text-white bg-skTeal-bright hover:opacity-90 transition"
                  >
                    <Plus className="w-4 h-4" strokeWidth={3} />
                    Create a New Job
                  </Link>
                </div>
              )}
              <ul className="divide-y divide-gray-200">
                {filteredOpen.map((job) => {
                  const isExpanded = expandedOpen === job.id;
                  return (
                    <li key={job.id}>
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedOpen(isExpanded ? null : job.id)
                        }
                        className="w-full text-left px-6 py-4 flex items-start justify-between gap-4 hover:bg-gray-50 transition"
                      >
                        <div className="flex-1 min-w-0">
                          <div className="font-bold text-gray-800">
                            {job.title}
                          </div>
                          <div className="text-sm text-gray-500 mt-0.5">
                            {job.pay} • {job.type} • {job.location}
                          </div>
                          {job.awaitingResponse ? (
                            <div
                              role="button"
                              tabIndex={0}
                              onClick={(e) => {
                                e.stopPropagation();
                                setAwaitingFor(job);
                              }}
                              onKeyDown={(e) => {
                                if (e.key === "Enter" || e.key === " ") {
                                  e.stopPropagation();
                                  setAwaitingFor(job);
                                }
                              }}
                              className="flex items-center mt-2 text-xs text-gray-500 hover:text-skTeal transition-colors cursor-pointer"
                            >
                              <AlertCircle
                                className="w-3.5 h-3.5 mr-1.5"
                                style={{ color: AMBER }}
                                fill={AMBER}
                                stroke="white"
                              />
                              <span>
                                {job.awaitingResponse} candidates awaiting response
                              </span>
                              <span className="ml-2 inline-flex items-center bg-gray-300 text-white rounded px-1.5 py-0.5 text-[10px] hover:bg-skTeal transition-colors">
                                <svg
                                  width="10"
                                  height="10"
                                  viewBox="0 0 10 10"
                                  fill="white"
                                >
                                  <polygon points="2,1 9,5 2,9" />
                                </svg>
                              </span>
                            </div>
                          ) : null}
                        </div>
                        <div className="flex items-center gap-1 text-xs text-gray-500 whitespace-nowrap shrink-0 pt-0.5">
                          <Clock className="w-3.5 h-3.5" />
                          <span>Posted {job.postedDays} days ago</span>
                          <ChevronDown
                            className={`w-4 h-4 ml-1 transition-transform ${
                              isExpanded ? "rotate-180" : ""
                            }`}
                          />
                        </div>
                      </button>

                      {isExpanded && (
                        <div className="px-6 pb-6 animate-fade-in">
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-x-6 gap-y-2 text-sm pt-1 pb-5">
                            {/* Column 1 */}
                            <div className="flex flex-col gap-2">
                              <button
                                type="button"
                                onClick={() => setSkillsModalJob(job)}
                                className="flex items-center text-left hover:underline"
                                style={{ color: TEAL }}
                              >
                                <Dot color={TEAL} />
                                <span className="font-semibold text-gray-700">
                                  {job.metrics.requiredSkills} Required Skills
                                </span>
                                <span className="ml-2 inline-flex items-center bg-gray-300 text-white rounded px-1.5 py-0.5 text-[10px]">
                                  <svg
                                    width="10"
                                    height="10"
                                    viewBox="0 0 10 10"
                                    fill="white"
                                  >
                                    <polygon points="2,1 9,5 2,9" />
                                  </svg>
                                </span>
                              </button>
                              <div className="flex items-center">
                                <AlertCircle
                                  className="w-3.5 h-3.5 mr-2"
                                  style={{ color: AMBER }}
                                  fill={AMBER}
                                  stroke="white"
                                />
                                <span className="text-gray-700">
                                  {job.metrics.lowMatchSkills} skills have low
                                  match rates
                                </span>
                              </div>
                            </div>
                            {/* Column 2 */}
                            <div className="flex flex-col gap-2">
                              <div className="flex items-center">
                                <Dot color={TEAL} />
                                <span className="text-gray-700">
                                  {job.metrics.candidates} Candidates
                                </span>
                              </div>
                              <div className="flex items-center">
                                <Dot color={TEAL} outline />
                                <span className="text-gray-700">
                                  {job.metrics.saved} Saved
                                </span>
                                {job.metrics.savedBadge ? (
                                  <span className="ml-2 inline-flex items-center justify-center bg-gray-300 text-white rounded px-1.5 py-0.5 text-[10px] font-bold min-w-[18px]">
                                    {job.metrics.savedBadge}
                                  </span>
                                ) : null}
                                {/* Mini arrow — open the saved-candidates
                                    handle picker (Caroline 6/27). */}
                                {job.metrics.saved > 0 && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setSavedFor(job);
                                    }}
                                    aria-label="See saved candidates"
                                    className="ml-2 inline-flex items-center justify-center bg-gray-300 text-white rounded px-1.5 py-0.5 hover:bg-skTeal transition-colors"
                                  >
                                    <svg
                                      width="10"
                                      height="10"
                                      viewBox="0 0 10 10"
                                      fill="white"
                                    >
                                      <polygon points="2,1 9,5 2,9" />
                                    </svg>
                                  </button>
                                )}
                              </div>
                              <div className="flex items-center">
                                <Dot color={TEAL_DARK} />
                                <span className="text-gray-700">
                                  {job.metrics.conversations} Conversations
                                </span>
                              </div>
                            </div>
                            {/* Column 3 */}
                            <div className="flex flex-col gap-2">
                              <div className="flex items-center">
                                <Dot color={YELLOW} />
                                <span className="text-gray-700">
                                  {job.metrics.interviewsScheduled} Interviews
                                  Scheduled
                                </span>
                              </div>
                              <div className="flex items-center">
                                <Dot color={GREEN} />
                                <span className="text-gray-700">
                                  {job.metrics.offersSent} Offer Sent
                                </span>
                              </div>
                            </div>
                          </div>

                          {/* Caroline: rounded boxes, not pill shape */}
                          <div className="flex flex-wrap items-center justify-center gap-3 pt-3 border-t border-gray-100">
                            <button
                              type="button"
                              className="bg-gray-300 text-white font-semibold rounded-xl px-6 py-2.5 hover:bg-gray-400 transition"
                            >
                              Edit Job
                            </button>
                            {/* Caroline 6/27: manual close — employers close
                                jobs for many reasons; we can't reliably infer.
                                Opens a modal that captures the reason. */}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setCloseReason("");
                                setCloseJobFor(job);
                              }}
                              className="bg-gray-400 text-white font-semibold rounded-xl px-6 py-2.5 hover:bg-gray-500 transition"
                            >
                              Close Job
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                // The surrounding card row has its own click
                                // handler that opens the job editor, so
                                // without this the button navigated to
                                // /post-job instead of the candidates list.
                                e.stopPropagation();
                                router.push(`/messages?jobId=${encodeURIComponent(job.id)}`);
                              }}
                              className="bg-skTeal text-white font-semibold rounded-xl px-6 py-2.5 transition hover:opacity-90"
                            >
                              View Messages
                            </button>
                            {/* Caroline 9/20 #16: this button had no click
                                handler at all, so nothing happened. It now
                                carries the job id in the URL, which is also
                                what lets Request to Interview work from
                                here (#19) instead of failing on a missing
                                job identifier. */}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                router.push(`/candidates?jobId=${encodeURIComponent(job.id)}`);
                              }}
                              className="inline-flex items-center gap-2 bg-skBlue text-white font-semibold rounded-xl px-6 py-2.5 transition hover:opacity-90"
                            >
                              View Candidates
                              <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-white/20">
                                <svg
                                  width="10"
                                  height="10"
                                  viewBox="0 0 10 10"
                                  fill="white"
                                >
                                  <polygon points="2,1 9,5 2,9" />
                                </svg>
                              </span>
                            </button>
                          </div>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : (
            <div>
              {dashboardLoaded && filteredClosed.length === 0 && (
                <div className="px-6 py-12 text-center">
                  <p className="text-base font-bold text-gray-800 mb-2">
                    No closed jobs.
                  </p>
                  <p className="text-sm text-gray-500 max-w-md mx-auto leading-relaxed">
                    Closed jobs appear here after you close a role. You can reopen them from this tab.
                  </p>
                </div>
              )}
              <ul className="divide-y divide-gray-200">
                {filteredClosed.map((job) => {
                  const isExpanded = expandedClosed === job.id;
                  return (
                    <li key={job.id}>
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedClosed(isExpanded ? null : job.id)
                        }
                        className="w-full text-left px-6 py-4 flex items-start justify-between gap-4 hover:bg-gray-50 transition"
                      >
                        <div className="flex-1 min-w-0">
                          <div className="font-bold text-gray-800">
                            {job.title}
                          </div>
                          <div className="text-sm text-gray-500 mt-0.5">
                            {job.pay} • {job.type} • {job.location}
                          </div>
                          <div className="flex items-center mt-1.5 text-sm">
                            {job.hires > 0 ? (
                              <>
                                <Dot color={GREEN} />
                                <span className="text-gray-700">
                                  {job.hires} {job.hires === 1 ? "Hire" : "Hires"}
                                </span>
                              </>
                            ) : (
                              <>
                                <X
                                  className="w-3.5 h-3.5 mr-2"
                                  style={{ color: RED }}
                                  strokeWidth={3}
                                />
                                <span className="text-gray-700">0 Hire</span>
                              </>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-1 text-xs text-gray-500 whitespace-nowrap shrink-0 pt-0.5">
                          <Clock className="w-3.5 h-3.5" />
                          <span>Closed on {job.closedOn}</span>
                          <ChevronDown
                            className={`w-4 h-4 ml-1 transition-transform ${
                              isExpanded ? "rotate-180" : ""
                            }`}
                          />
                        </div>
                      </button>

                      {isExpanded && (
                        <div className="px-6 pb-6 animate-fade-in">
                          <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-6 text-sm pb-4">
                            <div className="flex items-center">
                              {job.metrics.hires > 0 ? (
                                <>
                                  <Dot color={GREEN} />
                                  <span className="text-gray-700">
                                    {job.metrics.hires}{" "}
                                    {job.metrics.hires === 1 ? "Hire" : "Hires"}
                                  </span>
                                </>
                              ) : (
                                <>
                                  <X
                                    className="w-3.5 h-3.5 mr-2"
                                    style={{ color: RED }}
                                    strokeWidth={3}
                                  />
                                  <span className="text-gray-700">0 Hire</span>
                                </>
                              )}
                            </div>
                            <div className="flex items-center">
                              <Dot color={TEAL} />
                              <span className="text-gray-700">
                                {job.metrics.candidates} Candidates
                              </span>
                            </div>
                            <div className="flex items-center">
                              <Dot color={YELLOW} />
                              <span className="text-gray-700">
                                {job.metrics.interviews} Interviews
                              </span>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center justify-center gap-3 pt-3 border-t border-gray-100">
                            <button
                              type="button"
                              className="bg-gray-300 text-white font-semibold rounded-xl px-6 py-2.5 hover:bg-gray-400 transition"
                            >
                              View Summary
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                // Caroline 8/26 Round 8: Reopen returns
                                // the job to Active. PATCH the record then
                                // move it in local state.
                                try {
                                  const res = await fetch(
                                    `/api/employer/jobs/${job.id}`,
                                    {
                                      method: "PATCH",
                                      headers: { "Content-Type": "application/json" },
                                      body: JSON.stringify({ action: "reopen", recruiterEmail }),
                                    }
                                  );
                                  if (!res.ok) throw new Error(`status ${res.status}`);
                                  setLiveClosedJobs((prev) => prev.filter((j) => j.id !== job.id));
                                  setLiveOpenJobs((prev) => [
                                    ...prev,
                                    {
                                      id: job.id,
                                      title: job.title,
                                      pay: job.pay,
                                      type: job.type,
                                      location: job.location,
                                      postedDays: 0,
                                      metrics: {
                                        requiredSkills: 0,
                                        lowMatchSkills: 0,
                                        candidates: 0,
                                        saved: 0,
                                        conversations: 0,
                                        interviewsScheduled: 0,
                                        offersSent: 0,
                                      },
                                      skills: [],
                                    } as OpenJob,
                                  ]);
                                  setExpandedClosed(null);
                                } catch (e) {
                                  alert(
                                    "Reopen failed. " +
                                      (e instanceof Error ? e.message : "Please try again.")
                                  );
                                }
                              }}
                              className="inline-flex items-center gap-2 bg-skTeal text-white font-semibold rounded-xl px-6 py-2.5 transition hover:opacity-90"
                            >
                              Reopen Job
                              <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-white/20">
                                <svg
                                  width="10"
                                  height="10"
                                  viewBox="0 0 10 10"
                                  fill="white"
                                >
                                  <polygon points="2,1 9,5 2,9" />
                                </svg>
                              </span>
                            </button>
                          </div>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>
      </main>

      {/* Required Skills Modal */}
      {skillsModalJob && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center px-4 animate-fade-in"
          role="dialog"
          aria-modal="true"
          aria-label="Required Skills"
        >
          <button
            type="button"
            aria-label="Close modal"
            className="absolute inset-0 bg-black/30"
            onClick={() => setSkillsModalJob(null)}
          />
          <div
            className="relative bg-white rounded-2xl shadow-xl border-2 w-full max-w-sm p-6"
            style={{ borderColor: TEAL }}
          >
            <h2 className="font-bold text-gray-800 mb-4">Required Skills</h2>
            <ul className="flex flex-col gap-2.5 mb-6">
              {skillsModalJob.skills.map((s) => (
                <li key={s.name} className="flex items-center text-sm">
                  <span
                    className="inline-flex items-center justify-center w-5 h-5 rounded-full mr-2.5 shrink-0"
                    style={{ background: TEAL }}
                  >
                    <Check className="w-3 h-3 text-white" strokeWidth={4} />
                  </span>
                  <span className="text-gray-700">{s.name}</span>
                  {s.lowMatch && (
                    <span className="ml-2" style={{ color: RED }}>
                      — Low match
                    </span>
                  )}
                </li>
              ))}
            </ul>
            <div className="flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => setSkillsModalJob(null)}
                className="inline-flex items-center gap-1.5 bg-gray-300 text-white font-semibold rounded-full px-5 py-2 hover:bg-gray-400 transition"
              >
                <X className="w-4 h-4" strokeWidth={3} />
                Close
              </button>
              <button
                type="button"
                className="inline-flex items-center gap-2 text-white font-semibold rounded-full px-5 py-2 transition hover:opacity-90"
                style={{ background: TEAL }}
              >
                Edit Skills
                <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-white/20">
                  <svg width="10" height="10" viewBox="0 0 10 10" fill="white">
                    <polygon points="2,1 9,5 2,9" />
                  </svg>
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Awaiting-candidates handle picker — Caroline 5/22.
          Lists the N candidates whose responses are pending for this job;
          selecting one routes to Messages with that thread surfaced. */}
      {awaitingFor && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center px-4 animate-fade-in"
          role="dialog"
          aria-modal="true"
          aria-label="Candidates awaiting response"
        >
          <button
            type="button"
            aria-label="Close"
            className="absolute inset-0 bg-black/30"
            onClick={() => setAwaitingFor(null)}
          />
          <div
            className="relative bg-white rounded-2xl shadow-xl border-2 w-full max-w-sm p-5"
            style={{ borderColor: TEAL }}
          >
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-bold text-gray-800 text-sm">
                {awaitingFor.awaitingResponse} candidates awaiting your response
              </h2>
              <button
                onClick={() => setAwaitingFor(null)}
                aria-label="Close"
                className="text-gray-400 hover:text-gray-600 transition-colors"
              >
                <X className="w-4 h-4" strokeWidth={2.5} />
              </button>
            </div>
            <p className="text-xs text-gray-500 mb-3">{awaitingFor.title}</p>
            <ul className="flex flex-col gap-1.5 mb-2">
              {awaitingHandles(awaitingFor).map((h) => (
                <li key={h}>
                  <Link
                    href={`/messages?thread=${encodeURIComponent(h)}`}
                    className="flex items-center justify-between px-3 py-2 rounded-lg hover:bg-skBeta-bg transition-colors group"
                  >
                    <span
                      className="font-bold text-sm"
                      style={{ color: TEAL }}
                    >
                      {h}
                    </span>
                    <span className="text-xs text-gray-400 group-hover:text-skTeal">
                      Open thread →
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
            <p className="text-[11px] text-gray-400 italic mt-2">
              Handles stay anonymous until you unlock or hire.
            </p>
          </div>
        </div>
      )}

      {/* Saved-candidates handle picker — Caroline 6/27 Round 4. */}
      {savedFor && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center px-4 animate-fade-in"
          role="dialog"
          aria-modal="true"
          aria-label="Saved candidates"
        >
          <button
            type="button"
            aria-label="Close"
            className="absolute inset-0 bg-black/30"
            onClick={() => setSavedFor(null)}
          />
          <div
            className="relative bg-white rounded-2xl shadow-xl border-2 w-full max-w-sm p-5"
            style={{ borderColor: TEAL }}
          >
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-bold text-gray-800 text-sm">
                {savedFor.metrics.saved} saved candidates
              </h2>
              <button
                onClick={() => setSavedFor(null)}
                aria-label="Close"
                className="text-gray-400 hover:text-gray-600 transition-colors"
              >
                <X className="w-4 h-4" strokeWidth={2.5} />
              </button>
            </div>
            <p className="text-xs text-gray-500 mb-3">{savedFor.title}</p>
            <ul className="flex flex-col gap-1.5 mb-2">
              {savedHandles(savedFor).map((h) => (
                <li key={h}>
                  <Link
                    href={`/candidates?role=${encodeURIComponent(savedFor.title)}&open=${encodeURIComponent(h)}`}
                    className="flex items-center justify-between px-3 py-2 rounded-lg hover:bg-skBeta-bg transition-colors group"
                  >
                    <span
                      className="font-bold text-sm"
                      style={{ color: TEAL }}
                    >
                      {h}
                    </span>
                    <span className="text-xs text-gray-400 group-hover:text-skTeal">
                      Open candidate →
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
            <p className="text-[11px] text-gray-400 italic mt-2">
              Saved candidates are ready for an invite or direct hire.
            </p>
          </div>
        </div>
      )}

      {/* Close Job modal — Caroline 6/27 Round 4.
          Manual close (employers close for many reasons we can't infer)
          + reason dropdown for downstream analytics. */}
      {closeJobFor && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center px-4 animate-fade-in"
          role="dialog"
          aria-modal="true"
          aria-label="Close job"
        >
          <button
            type="button"
            aria-label="Close modal"
            className="absolute inset-0 bg-black/30"
            onClick={() => setCloseJobFor(null)}
          />
          <div
            className="relative bg-white rounded-2xl shadow-xl border-2 w-full max-w-md p-6"
            style={{ borderColor: TEAL }}
          >
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-bold text-gray-800 text-base">
                Close this job?
              </h2>
              <button
                onClick={() => setCloseJobFor(null)}
                aria-label="Cancel"
                className="text-gray-400 hover:text-gray-600 transition-colors"
              >
                <X className="w-4 h-4" strokeWidth={2.5} />
              </button>
            </div>
            <p className="text-sm text-gray-600 mb-4">{closeJobFor.title}</p>

            <label className="block text-xs font-bold uppercase tracking-wider text-gray-500 mb-1.5">
              Why are you closing this position?
            </label>
            <select
              value={closeReason}
              onChange={(e) => setCloseReason(e.target.value)}
              className="w-full px-3 py-2.5 rounded-lg border-2 border-gray-200 bg-white focus:outline-none focus:border-skTeal text-sm mb-5"
            >
              <option value="" disabled>
                Choose a reason…
              </option>
              {CLOSE_REASONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>

            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setCloseJobFor(null)}
                className="px-5 py-2.5 rounded-full text-sm font-bold text-gray-600 bg-gray-200 hover:bg-gray-300 transition-colors"
              >
                Keep Open
              </button>
              <button
                type="button"
                disabled={!closeReason}
                onClick={async () => {
                  if (!closeJobFor) return;
                  const id = closeJobFor.id;
                  const reason = closeReason;
                  // Persist server-side. Non-blocking — UI moves the job
                  // to closed regardless of network outcome so the
                  // recruiter never feels stuck.
                  fetch(`/api/employer/jobs/${id}`, {
                    method: "PATCH",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ action: "close", reason, recruiterEmail }),
                  }).catch(() => {});
                  // Optimistic UI: move from open → closed locally.
                  setLiveOpenJobs((prev) => prev.filter((j) => j.id !== id));
                  setLiveClosedJobs((prev) => [
                    {
                      id,
                      title: closeJobFor.title,
                      pay: closeJobFor.pay,
                      type: closeJobFor.type,
                      location: closeJobFor.location,
                      closedOn: new Date().toLocaleDateString("en-US", {
                        month: "short",
                        day: "numeric",
                        year: "numeric",
                      }),
                      hires: 0,
                      metrics: {
                        hires: 0,
                        candidates: closeJobFor.metrics.candidates,
                        interviews: closeJobFor.metrics.interviewsScheduled,
                      },
                    },
                    ...prev,
                  ]);
                  setCloseJobFor(null);
                }}
                className="px-6 py-2.5 rounded-full text-sm font-bold text-white bg-skTeal hover:opacity-90 transition-opacity disabled:opacity-40 disabled:cursor-not-allowed"
              >
                Close Job
              </button>
            </div>

            <p className="text-[11px] text-gray-400 italic mt-4">
              Closing this job moves it to the Closed tab. You can reopen
              from there.
            </p>
          </div>
        </div>
      )}

      <style jsx global>{`
        @keyframes fadeIn {
          from {
            opacity: 0;
            transform: translateY(-4px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }
        .animate-fade-in {
          animation: fadeIn 160ms ease-out;
        }
      `}</style>
    </div>
  );
}
