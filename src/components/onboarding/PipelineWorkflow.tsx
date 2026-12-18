"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  BriefcaseBusiness, CalendarDays, CheckCircle2, Clock, ExternalLink, FileText, LayoutGrid, List, Loader2, Mail, Plus, Send,
  ShieldCheck, UserX, Wallet, Zap, type LucideIcon,
} from "lucide-react";
import type { OnboardingCandidate } from "@/types";
import { formatCurrency, formatDate } from "@/lib/utils";
import type { JoiningAction } from "./JoiningActionModal";

type Stage = {
  id: string;
  label: string;
  hint: string;
  statuses: string[];
  icon: LucideIcon;
  /** Static class names so Tailwind keeps them. */
  dot: string;
  bar: string;
  chip: string;
};

export const STAGES: Stage[] = [
  { id: "INVITED", label: "Invited", hint: "The candidate has the portal link and is filling in their profile.", statuses: ["INVITED"], icon: Mail, dot: "bg-slate-400", bar: "bg-slate-400", chip: "bg-slate-100 text-slate-700" },
  { id: "REVIEW", label: "In review", hint: "Profile and documents are submitted. HR checks them.", statuses: ["PROFILE_SUBMITTED", "UNDER_HR_REVIEW"], icon: FileText, dot: "bg-indigo-500", bar: "bg-indigo-500", chip: "bg-indigo-50 text-indigo-700" },
  { id: "READY", label: "Offer ready", hint: "Details are verified. The offer can be approved and sent.", statuses: ["HR_VERIFIED", "ADMIN_APPROVED", "OFFER_GENERATED"], icon: ShieldCheck, dot: "bg-sky-500", bar: "bg-sky-500", chip: "bg-sky-50 text-sky-700" },
  { id: "OFFER_SENT", label: "Offer sent", hint: "The offer letter was emailed. Waiting for the candidate to accept.", statuses: ["OFFER_SENT"], icon: Send, dot: "bg-amber-500", bar: "bg-amber-500", chip: "bg-amber-50 text-amber-700" },
  { id: "PRE_JOINING", label: "Pre-joining", hint: "Offer accepted. Waiting for the joining date.", statuses: ["PRE_JOINING", "JOINING_RESCHEDULED", "OFFER_ACCEPTED", "ACCEPTED"], icon: Clock, dot: "bg-emerald-500", bar: "bg-emerald-500", chip: "bg-emerald-50 text-emerald-700" },
  { id: "ACTIVATED", label: "Joined", hint: "The employee account is active and ready for day one.", statuses: ["ACTIVATED", "ONBOARDED"], icon: CheckCircle2, dot: "bg-teal-500", bar: "bg-teal-500", chip: "bg-teal-50 text-teal-700" },
  { id: "CLOSED", label: "Closed", hint: "The candidate declined, did not join, or was rejected.", statuses: ["NO_SHOW", "OFFER_REJECTED", "REJECTED"], icon: UserX, dot: "bg-rose-500", bar: "bg-rose-500", chip: "bg-rose-50 text-rose-700" },
];

const VERIFY = ["PROFILE_SUBMITTED", "UNDER_HR_REVIEW"];
const READY_TO_SEND = ["ADMIN_APPROVED", "OFFER_GENERATED"];
const TO_JOIN = ["PRE_JOINING", "JOINING_RESCHEDULED", "OFFER_ACCEPTED", "ACCEPTED"];
const JOURNEY = STAGES.slice(0, 6);

export type PipelineHandlers = {
  openDocs: (candidate: OnboardingCandidate) => void;
  verify: (id: string) => void;
  sendOffer: (candidate: OnboardingCandidate, status: string) => void;
  resendOffer: (id: string) => void;
  resendInvite: (id: string) => void;
  joining: (action: JoiningAction, candidate: OnboardingCandidate) => void;
};

type Props = {
  candidates: OnboardingCandidate[];
  loading: boolean;
  searching: boolean;
  canApproveOffer: boolean;
  canManageJoining: boolean;
  resendingInviteId: string | null;
  handlers: PipelineHandlers;
  onInvite: () => void;
};

type Who = "you" | "candidate" | "done" | "closed";
const stageOf = (status: string) => STAGES.find((stage) => stage.statuses.includes(status)) || STAGES[0];

/** Who has to act next, in plain words. */
function nextStep(candidate: OnboardingCandidate, canApproveOffer: boolean, canManageJoining: boolean): { who: Who; text: string } {
  const status = candidate.status as string;
  if (status === "INVITED") return { who: "candidate", text: "Waiting for the candidate to complete their profile" };
  if (VERIFY.includes(status)) return { who: "you", text: "Review the profile and documents, then verify" };
  if (status === "HR_VERIFIED") return canApproveOffer ? { who: "you", text: "Approve the offer and email it" } : { who: "candidate", text: "Waiting for HR to approve the offer" };
  if (READY_TO_SEND.includes(status)) return { who: "you", text: "Send the offer letter by email" };
  if (status === "OFFER_SENT") return { who: "candidate", text: "Waiting for the candidate to accept the offer" };
  if (TO_JOIN.includes(status)) return canManageJoining ? { who: "you", text: "Confirm when they join, or move the date" } : { who: "candidate", text: "Waiting for the joining date" };
  if (status === "ACTIVATED" || status === "ONBOARDED") return { who: "done", text: "Joined. The employee account is active" };
  return { who: "closed", text: status === "NO_SHOW" ? "Did not join" : status === "OFFER_REJECTED" ? "Declined the offer" : "Closed" };
}

const initials = (candidate: OnboardingCandidate) => `${candidate.firstName?.[0] || "C"}${candidate.lastName?.[0] || ""}`.toUpperCase();
const monthly = (candidate: OnboardingCandidate) => candidate.proposedGrossMonthly ?? (candidate.proposedSalary != null ? Number(candidate.proposedSalary) / 12 : candidate.offeredSalary != null ? Number(candidate.offeredSalary) / 12 : null);
const joinDate = (candidate: OnboardingCandidate) => (candidate as any).expectedJoinDate || (candidate as any).joiningDate || null;
const fullName = (candidate: OnboardingCandidate) => `${candidate.firstName || ""} ${candidate.lastName || ""}`.trim();

/** Six dots for the journey. The current step is filled; earlier steps are checked. */
function Journey({ status }: { status: string }) {
  const current = JOURNEY.findIndex((stage) => stage.statuses.includes(status));
  if (current < 0) return <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700"><UserX className="h-3 w-3" />Closed</span>;
  return (
    <div className="flex items-center" aria-label={`Step ${current + 1} of ${JOURNEY.length}: ${JOURNEY[current].label}`}>
      {JOURNEY.map((stage, index) => (
        <div key={stage.id} className="flex items-center">
          <span title={stage.label} className={`flex h-4 w-4 items-center justify-center rounded-full text-[8px] font-bold ${index < current ? "bg-emerald-500 text-white" : index === current ? `${stage.dot} text-white ring-4 ring-slate-900/5` : "bg-slate-200 text-transparent"}`}>{index < current ? "✓" : ""}</span>
          {index < JOURNEY.length - 1 && <span className={`h-0.5 w-3 ${index < current ? "bg-emerald-400" : "bg-slate-200"}`} />}
        </div>
      ))}
    </div>
  );
}

function ActionButtons({ candidate, props }: { candidate: OnboardingCandidate; props: Props }) {
  const { handlers, canApproveOffer, canManageJoining, resendingInviteId } = props;
  const status = candidate.status as string;
  const primary = "inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition";
  const quiet = "inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition";
  if (VERIFY.includes(status)) return <button type="button" onClick={() => handlers.verify(candidate.id)} className={`${primary} bg-indigo-600 hover:bg-indigo-500`}><ShieldCheck className="h-3.5 w-3.5" />Verify details</button>;
  if (status === "HR_VERIFIED" && canApproveOffer) return <button type="button" onClick={() => handlers.sendOffer(candidate, status)} className={`${primary} bg-sky-600 hover:bg-sky-500`}><Send className="h-3.5 w-3.5" />Approve &amp; send offer</button>;
  if (READY_TO_SEND.includes(status)) return <button type="button" onClick={() => handlers.sendOffer(candidate, status)} className={`${primary} bg-sky-600 hover:bg-sky-500`}><Send className="h-3.5 w-3.5" />Send offer by email</button>;
  if (TO_JOIN.includes(status) && canManageJoining) {
    return (
      <div className="flex flex-wrap items-center gap-1.5">
        <button type="button" onClick={() => handlers.joining("joined", candidate)} className={`${primary} bg-emerald-600 hover:bg-emerald-500`}><CheckCircle2 className="h-3.5 w-3.5" />Mark as joined</button>
        <button type="button" onClick={() => handlers.joining("reschedule", candidate)} className={`${quiet} border-slate-200 bg-white text-slate-700 hover:bg-slate-50`}>Reschedule</button>
        <button type="button" onClick={() => handlers.joining("noshow", candidate)} className={`${quiet} border-rose-200 bg-white text-rose-700 hover:bg-rose-50`}>No-show</button>
      </div>
    );
  }
  if (status === "INVITED") {
    const busy = resendingInviteId === candidate.id;
    return <button type="button" disabled={busy} onClick={() => handlers.resendInvite(candidate.id)} className={`${quiet} border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100 disabled:opacity-50`}>{busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Mail className="h-3.5 w-3.5" />}{busy ? "Sending…" : "Resend invite"}</button>;
  }
  if (status === "OFFER_SENT") return <button type="button" onClick={() => handlers.resendOffer(candidate.id)} className={`${quiet} border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100`}><Mail className="h-3.5 w-3.5" />Resend offer email</button>;
  return null;
}

function CandidateCard({ candidate, props, compact = false }: { candidate: OnboardingCandidate; props: Props; compact?: boolean }) {
  const step = nextStep(candidate, props.canApproveOffer, props.canManageJoining);
  const stage = stageOf(candidate.status as string);
  const portal = (candidate as any).token || (candidate as any).portalToken;
  const salary = monthly(candidate);
  const when = joinDate(candidate);
  const tone = step.who === "you" ? "border-indigo-200 bg-white ring-1 ring-indigo-500/10" : "border-slate-200 bg-white";
  return (
    <article className={`group relative overflow-hidden rounded-2xl border shadow-sm transition hover:shadow-md ${tone}`}>
      <span className={`absolute inset-y-0 left-0 w-1 ${stage.bar}`} aria-hidden="true" />
      <div className={`${compact ? "space-y-3 p-3.5 pl-4" : "grid gap-4 p-4 pl-5 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center"}`}>
        <div className="min-w-0 space-y-3">
          <div className="flex min-w-0 items-center gap-3">
            <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-sm font-bold ${stage.chip}`}>{initials(candidate)}</span>
            <div className="min-w-0">
              <h4 className="truncate text-sm font-semibold text-slate-950">{fullName(candidate)}</h4>
              <p className="truncate text-xs font-medium text-indigo-600">{candidate.designation || "Role to be confirmed"}</p>
              <p className="mt-0.5 flex min-w-0 items-center gap-1 text-[11px] text-slate-500"><Mail className="h-3 w-3 shrink-0" /><span className="truncate">{candidate.email}</span></p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-slate-600">
            <span className="flex min-w-0 items-center gap-1.5"><BriefcaseBusiness className="h-3.5 w-3.5 shrink-0 text-slate-400" /><span className="truncate">{(candidate as any).department?.name || "No department"}</span></span>
            <span className="flex items-center gap-1.5"><Wallet className="h-3.5 w-3.5 shrink-0 text-slate-400" /><span className="font-semibold text-slate-800">{formatCurrency(salary)} / month</span></span>
            {when && <span className="flex items-center gap-1.5"><CalendarDays className="h-3.5 w-3.5 shrink-0 text-slate-400" />Joins {formatDate(when)}</span>}
          </div>
          {!compact && <Journey status={candidate.status as string} />}
        </div>

        <div className={`flex flex-col gap-2.5 ${compact ? "" : "lg:items-end"}`}>
          {compact && <Journey status={candidate.status as string} />}
          <p className={`flex items-center gap-1.5 text-[11px] font-semibold ${step.who === "you" ? "text-indigo-700" : step.who === "done" ? "text-teal-700" : step.who === "closed" ? "text-rose-700" : "text-slate-500"} ${compact ? "" : "lg:text-right"}`}>
            {step.who === "you" ? <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-indigo-600 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white"><Zap className="h-2.5 w-2.5" />Your turn</span> : step.who === "candidate" ? <Clock className="h-3.5 w-3.5 shrink-0" /> : step.who === "done" ? <ShieldCheck className="h-3.5 w-3.5 shrink-0" /> : <UserX className="h-3.5 w-3.5 shrink-0" />}
            <span>{step.text}</span>
          </p>
          <div className={`flex flex-wrap items-center gap-1.5 ${compact ? "" : "lg:justify-end"}`}>
            <ActionButtons candidate={candidate} props={props} />
            <button type="button" onClick={() => props.handlers.openDocs(candidate)} className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700"><FileText className="h-3.5 w-3.5" />Documents</button>
            {portal && <Link href={`/onboarding/portal/${portal}`} target="_blank" aria-label="Open the candidate portal" title="Open the candidate portal" className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-slate-200 text-slate-500 transition hover:bg-slate-50 hover:text-slate-800"><ExternalLink className="h-3.5 w-3.5" /></Link>}
          </div>
        </div>
      </div>
    </article>
  );
}

export default function PipelineWorkflow(props: Props) {
  const { candidates, loading, searching, onInvite, canApproveOffer, canManageJoining } = props;
  const [view, setView] = useState<"list" | "board">("list");
  const [stageId, setStageId] = useState<string>("ALL");
  const [onlyMine, setOnlyMine] = useState(false);

  const waitingOnYou = (candidate: OnboardingCandidate) => nextStep(candidate, canApproveOffer, canManageJoining).who === "you";
  const counts = useMemo(() => Object.fromEntries(STAGES.map((stage) => [stage.id, candidates.filter((candidate) => stage.statuses.includes(candidate.status as string)).length])), [candidates]);
  const mineCount = useMemo(() => candidates.filter(waitingOnYou).length, [candidates, canApproveOffer, canManageJoining]); // eslint-disable-line react-hooks/exhaustive-deps

  const visibleStages = (stageId === "ALL" ? STAGES : STAGES.filter((stage) => stage.id === stageId));
  const groups = visibleStages.map((stage) => {
    const items = candidates
      .filter((candidate) => stage.statuses.includes(candidate.status as string) && (!onlyMine || waitingOnYou(candidate)))
      .sort((a, b) => Number(waitingOnYou(b)) - Number(waitingOnYou(a)) || String(joinDate(a) || "9999").localeCompare(String(joinDate(b) || "9999")));
    return { stage, items };
  });
  const shown = groups.reduce((sum, group) => sum + group.items.length, 0);
  const selectedStage = STAGES.find((stage) => stage.id === stageId) || null;

  const emptyState = (
    <div className="flex flex-col items-center rounded-3xl border border-dashed border-slate-300 bg-slate-50/60 px-6 py-14 text-center">
      <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white text-slate-400 shadow-sm ring-1 ring-slate-200">{selectedStage ? <selectedStage.icon className="h-5 w-5" /> : <Mail className="h-5 w-5" />}</span>
      <p className="mt-4 text-sm font-semibold text-slate-900">{searching ? "No candidates match your search" : onlyMine ? "Nothing needs your action right now" : selectedStage ? `No candidates in "${selectedStage.label}"` : "No candidates yet"}</p>
      <p className="mt-1 max-w-sm text-xs leading-5 text-slate-500">{searching ? "Try a different name, email or role." : onlyMine ? "You are all caught up. Candidates waiting on someone else are hidden by this filter." : selectedStage ? selectedStage.hint : "Invite your first joiner. They get a secure link to submit their profile and documents."}</p>
      {!searching && !selectedStage && !onlyMine && <button type="button" onClick={onInvite} className="mt-5 inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-indigo-500"><Plus className="h-4 w-4" />Invite new joiner</button>}
    </div>
  );

  return (
    <section className="overflow-hidden rounded-[2rem] border border-slate-200 bg-white shadow-[0_18px_50px_-34px_rgba(15,23,42,.3)]">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 bg-gradient-to-b from-slate-50/80 to-white px-5 pb-5 pt-6 sm:px-7">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[.18em] text-indigo-600">Hiring workflow</p>
          <h2 className="mt-1 text-xl font-semibold tracking-tight text-slate-950">Candidate pipeline</h2>
          <p className="mt-1 text-xs text-slate-500">Every candidate, where they are, and the one thing to do next.</p>
        </div>
        <div className="flex items-center gap-2">
          {loading && <span className="inline-flex items-center gap-2 text-xs font-semibold text-slate-500"><Loader2 className="h-4 w-4 animate-spin" />Syncing</span>}
          <div className="inline-flex rounded-xl bg-slate-100 p-1" role="radiogroup" aria-label="View">
            {([["list", "List", List], ["board", "Board", LayoutGrid]] as Array<["list" | "board", string, LucideIcon]>).map(([id, label, Icon]) => (
              <button key={id} type="button" role="radio" aria-checked={view === id} onClick={() => setView(id)} className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${view === id ? "bg-white text-slate-950 shadow-sm" : "text-slate-500 hover:text-slate-800"}`}><Icon className="h-3.5 w-3.5" />{label}</button>
            ))}
          </div>
        </div>
      </div>

      {/* Stage rail: where everyone is. Click a stage to focus on it. */}
      <div className="border-b border-slate-100 px-3 py-4 sm:px-6">
        <div className="flex gap-2 overflow-x-auto pb-1 lg:grid lg:grid-cols-[repeat(8,minmax(0,1fr))] lg:overflow-visible" role="tablist" aria-label="Pipeline stages">
          <button type="button" role="tab" aria-selected={stageId === "ALL"} onClick={() => setStageId("ALL")} className={`flex min-w-[104px] shrink-0 flex-col rounded-2xl border px-3.5 py-3 text-left transition lg:min-w-0 ${stageId === "ALL" ? "border-slate-900 bg-slate-900 text-white shadow-md" : "border-slate-200 bg-white hover:border-slate-300 hover:shadow-sm"}`}>
            <span className={`text-[10px] font-bold uppercase tracking-wider ${stageId === "ALL" ? "text-slate-300" : "text-slate-400"}`}>All stages</span>
            <span className="mt-1 text-2xl font-semibold tabular-nums leading-none">{candidates.length}</span>
            <span className={`mt-1.5 text-[11px] ${stageId === "ALL" ? "text-slate-300" : "text-slate-500"}`}>candidates</span>
          </button>
          {STAGES.map((stage, index) => {
            const active = stageId === stage.id;
            const Icon = stage.icon;
            return (
              <button key={stage.id} type="button" role="tab" aria-selected={active} onClick={() => setStageId(active ? "ALL" : stage.id)} className={`relative flex min-w-[132px] flex-1 shrink-0 flex-col overflow-hidden rounded-2xl border px-3.5 py-3 text-left transition lg:min-w-0 ${active ? "border-slate-900 bg-white shadow-md ring-2 ring-slate-900/10" : "border-slate-200 bg-white hover:border-slate-300 hover:shadow-sm"}`}>
                <span className={`absolute inset-x-0 top-0 h-1 ${stage.bar} ${active ? "opacity-100" : "opacity-60"}`} aria-hidden="true" />
                <span className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400"><span className="tabular-nums">{String(index + 1).padStart(2, "0")}</span><Icon className="h-3 w-3" /></span>
                  <span className={`flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[11px] font-bold tabular-nums ${counts[stage.id] ? stage.chip : "bg-slate-100 text-slate-400"}`}>{counts[stage.id]}</span>
                </span>
                <span className="mt-1.5 text-[13px] font-semibold text-slate-900">{stage.label}</span>
              </button>
            );
          })}
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <button type="button" onClick={() => setOnlyMine((value) => !value)} aria-pressed={onlyMine} className={`inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition ${onlyMine ? "border-indigo-300 bg-indigo-50 text-indigo-800" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>
            <Zap className={`h-3.5 w-3.5 ${onlyMine ? "text-indigo-600" : "text-slate-400"}`} />Needs my action
            <span className={`rounded-full px-1.5 text-[11px] font-bold tabular-nums ${mineCount ? "bg-indigo-600 text-white" : "bg-slate-100 text-slate-400"}`}>{mineCount}</span>
          </button>
          <p className="text-[11px] text-slate-500">{selectedStage ? <><strong className="font-semibold text-slate-700">{selectedStage.label}:</strong> {selectedStage.hint}</> : `Showing ${shown} ${shown === 1 ? "candidate" : "candidates"}`}</p>
        </div>
      </div>

      <div className="bg-slate-50/50 p-3 sm:p-6">
        {loading && candidates.length === 0 ? (
          <div className="space-y-3" aria-busy="true" aria-label="Loading candidates">{[0, 1, 2].map((item) => <div key={item} className="skeleton-shimmer h-28 rounded-2xl" />)}</div>
        ) : shown === 0 ? (
          emptyState
        ) : view === "list" ? (
          <div className="space-y-7">
            {groups.filter((group) => group.items.length > 0).map(({ stage, items }) => (
              <div key={stage.id}>
                {stageId === "ALL" && (
                  <div className="mb-3 flex items-center gap-2.5 px-1">
                    <span className={`h-2.5 w-2.5 rounded-full ${stage.dot}`} />
                    <h3 className="text-xs font-bold uppercase tracking-[0.14em] text-slate-700">{stage.label}</h3>
                    <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-500 ring-1 ring-slate-200">{items.length}</span>
                    <span className="hidden text-[11px] text-slate-400 sm:inline">{stage.hint}</span>
                  </div>
                )}
                <div className="space-y-3">{items.map((candidate) => <CandidateCard key={candidate.id} candidate={candidate} props={props} />)}</div>
              </div>
            ))}
          </div>
        ) : (
          <div className="flex gap-4 overflow-x-auto pb-3">
            {groups.filter((group) => group.items.length > 0).map(({ stage, items }) => (
              <div key={stage.id} className="w-[min(88vw,340px)] shrink-0">
                <div className="mb-3 flex items-center gap-2 px-1"><span className={`h-2.5 w-2.5 rounded-full ${stage.dot}`} /><h3 className="text-xs font-bold uppercase tracking-[0.14em] text-slate-700">{stage.label}</h3><span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-500 ring-1 ring-slate-200">{items.length}</span></div>
                <div className="space-y-3">{items.map((candidate) => <CandidateCard key={candidate.id} candidate={candidate} props={props} compact />)}</div>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

