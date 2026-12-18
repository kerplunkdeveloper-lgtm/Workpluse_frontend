"use client";

import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowDownWideNarrow,
  Building2,
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  Clock,
  FileText,
  LayoutGrid,
  List,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  UserMinus,
  Wallet,
  Zap,
  type LucideIcon,
} from "lucide-react";
import type { Branch, EmployeeExit } from "@/types";
import { formatDate } from "@/lib/utils";
import AuthenticatedImage from "@/components/ui/AuthenticatedImage";
import Select from "@/components/ui/Select";

type ViewMode = "LIST" | "BOARD";
type DetailTab = "OVERVIEW" | "CLEARANCES" | "SETTLEMENT" | "INTERVIEW" | "DOCUMENTS";

interface Props {
  exits: EmployeeExit[];
  branches: Branch[];
  loading: boolean;
  onRefresh: () => void;
  onInitiate: () => void;
  onOpenExit: (exitId: string, tab?: DetailTab) => void;
}

type Stage = {
  id: string;
  label: string;
  hint: string;
  statuses: string[];
  icon: LucideIcon;
  /** Static class names so Tailwind keeps them. */
  bar: string;
  dot: string;
  chip: string;
};

const CLOSED_STATUSES = ["SETTLED", "TERMINATED", "REJECTED", "WITHDRAWN"];
const ACTIVE_STATUSES = ["NOTICE_PERIOD", "CLEARANCE_IN_PROGRESS", "SETTLEMENT_CALCULATED"];

/** The five steps of an exit. The tiles double as the "how it works" guide. */
const STAGES: Stage[] = [
  { id: "REQUEST", label: "Request review", hint: "HR reviews the request, then an admin decides.", statuses: ["RESIGNED", "UNDER_HR_REVIEW"], icon: FileText, bar: "bg-amber-500", dot: "bg-amber-500", chip: "bg-amber-50 text-amber-700" },
  { id: "NOTICE", label: "Notice & handover", hint: "Agree the last working day and track the handover.", statuses: ["NOTICE_PERIOD"], icon: Clock, bar: "bg-indigo-500", dot: "bg-indigo-500", chip: "bg-indigo-50 text-indigo-700" },
  { id: "CLEARANCE", label: "Clearances", hint: "Departments confirm work, documents and company items.", statuses: ["CLEARANCE_IN_PROGRESS"], icon: ShieldCheck, bar: "bg-violet-500", dot: "bg-violet-500", chip: "bg-violet-50 text-violet-700" },
  { id: "SETTLEMENT", label: "Final settlement", hint: "Review the final pay and record the payment.", statuses: ["SETTLEMENT_CALCULATED"], icon: Wallet, bar: "bg-sky-500", dot: "bg-sky-500", chip: "bg-sky-50 text-sky-700" },
  { id: "DONE", label: "Exit complete", hint: "The exit is closed. Letters and feedback are available.", statuses: CLOSED_STATUSES, icon: CheckCircle2, bar: "bg-emerald-500", dot: "bg-emerald-500", chip: "bg-emerald-50 text-emerald-700" },
];

const todayKey = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
};
const employeeName = (exit: EmployeeExit) => `${exit.employee?.firstName || "Employee"} ${exit.employee?.lastName || ""}`.trim();
const lastWorkingDay = (exit: EmployeeExit) => exit.approvedLastWorkingDate || exit.preferredLastWorkingDate || null;
const dayDiff = (iso: string) => {
  const target = new Date(`${String(iso).slice(0, 10)}T00:00:00`).getTime();
  const today = new Date(`${todayKey()}T00:00:00`).getTime();
  return Math.round((target - today) / 86400000);
};
const isOverdue = (exit: EmployeeExit) => Boolean(ACTIVE_STATUSES.includes(exit.status) && lastWorkingDay(exit) && dayDiff(lastWorkingDay(exit) as string) < 0);
const needsAttention = (exit: EmployeeExit) => ["RESIGNED", "UNDER_HR_REVIEW", "SETTLEMENT_CALCULATED"].includes(exit.status) || isOverdue(exit);
const stageIndex = (exit: EmployeeExit) => STAGES.findIndex((stage) => stage.statuses.includes(exit.status));

const statusLabel = (exit: EmployeeExit) => {
  if (exit.status === "SETTLED") return exit.exitType === "RESIGNATION" ? "Relieved" : "Separated";
  if (exit.status === "TERMINATED") return "Terminated";
  if (exit.status === "RESIGNED") return "Awaiting HR";
  if (exit.status === "UNDER_HR_REVIEW") return "Awaiting admin";
  const text = exit.status.replace(/_/g, " ").toLowerCase();
  return text.charAt(0).toUpperCase() + text.slice(1);
};

/** The one next thing to do, in plain words, and which part of the case it opens. */
const nextAction = (exit: EmployeeExit): { label: string; helper: string; tab: DetailTab; urgent: boolean } => {
  if (exit.status === "RESIGNED") return { label: "Review request", helper: "A new request is waiting for HR to review it.", tab: "OVERVIEW", urgent: true };
  if (exit.status === "UNDER_HR_REVIEW") return { label: "Make a decision", helper: "HR has passed this to an admin to approve or reject.", tab: "OVERVIEW", urgent: true };
  if (exit.status === "NOTICE_PERIOD") return { label: "Open case", helper: "Employee is serving notice. Track the handover and prepare clearances.", tab: "CLEARANCES", urgent: false };
  if (exit.status === "CLEARANCE_IN_PROGRESS") return { label: "Continue clearances", helper: `${exit.metrics?.pendingClearances ?? 0} clearance item(s) still open.`, tab: "CLEARANCES", urgent: false };
  if (exit.status === "SETTLEMENT_CALCULATED") return { label: "Review settlement", helper: "Check the final amount, then record the payment.", tab: "SETTLEMENT", urgent: true };
  if (exit.status === "SETTLED" || exit.status === "TERMINATED") return { label: "View case", helper: "Complete. Letters, feedback and rehire are in the case.", tab: "OVERVIEW", urgent: false };
  return { label: "View case", helper: "This case is closed.", tab: "OVERVIEW", urgent: false };
};

/** Overdue and "days left" in words. */
const whenText = (exit: EmployeeExit) => {
  const date = lastWorkingDay(exit);
  if (!date) return { text: "Last day not set", tone: "text-slate-500" };
  if (CLOSED_STATUSES.includes(exit.status)) return { text: `Last day ${formatDate(date)}`, tone: "text-slate-500" };
  const diff = dayDiff(date);
  if (diff < 0) return { text: `${Math.abs(diff)} day${Math.abs(diff) === 1 ? "" : "s"} past last day`, tone: "font-semibold text-rose-700" };
  if (diff === 0) return { text: "Last day is today", tone: "font-semibold text-amber-700" };
  return { text: `${diff} day${diff === 1 ? "" : "s"} left · ${formatDate(date)}`, tone: "text-slate-600" };
};

const rank = (exit: EmployeeExit) => {
  if (isOverdue(exit)) return 0;
  if (exit.status === "RESIGNED") return 1;
  if (exit.status === "UNDER_HR_REVIEW") return 2;
  if (exit.status === "SETTLEMENT_CALCULATED") return 3;
  if (ACTIVE_STATUSES.includes(exit.status)) return 4;
  return 5;
};

/** Five dots for the journey. Finished steps are ticked, the current step is filled. */
function Journey({ exit }: { exit: EmployeeExit }) {
  const current = stageIndex(exit);
  if (current < 0 || ["REJECTED", "WITHDRAWN"].includes(exit.status)) {
    return <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-600">{exit.status === "REJECTED" ? "Request rejected" : "Withdrawn"}</span>;
  }
  const finished = CLOSED_STATUSES.includes(exit.status);
  return (
    <div className="flex items-center" aria-label={`Step ${current + 1} of ${STAGES.length}: ${STAGES[current].label}`}>
      {STAGES.map((stage, index) => (
        <div key={stage.id} className="flex items-center">
          <span title={stage.label} className={`flex h-4 w-4 items-center justify-center rounded-full text-[8px] font-bold ${index < current || finished ? "bg-emerald-500 text-white" : index === current ? `${stage.dot} text-white ring-4 ring-slate-900/5` : "bg-slate-200 text-transparent"}`}>{index < current || finished ? "✓" : ""}</span>
          {index < STAGES.length - 1 && <span className={`h-0.5 w-3 ${index < current || finished ? "bg-emerald-400" : "bg-slate-200"}`} />}
        </div>
      ))}
      <span className="ml-2 text-[11px] font-medium text-slate-500">{STAGES[current].label}</span>
    </div>
  );
}

function ExitCard({ exit, onOpen, compact = false }: { exit: EmployeeExit; onOpen: (exit: EmployeeExit) => void; compact?: boolean }) {
  const action = nextAction(exit);
  const stage = STAGES[Math.max(0, stageIndex(exit))];
  const when = whenText(exit);
  const overdue = isOverdue(exit);
  const attention = needsAttention(exit);
  const closed = CLOSED_STATUSES.includes(exit.status);
  return (
    <article className={`group relative overflow-hidden rounded-2xl border bg-white shadow-sm transition hover:shadow-md ${attention ? "border-indigo-200 ring-1 ring-indigo-500/10" : "border-slate-200"}`}>
      <span className={`absolute inset-y-0 left-0 w-1 ${overdue ? "bg-rose-500" : stage.bar}`} aria-hidden="true" />
      <div className={compact ? "space-y-3 p-3.5 pl-4" : "grid gap-4 p-4 pl-5 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center"}>
        <div className="min-w-0 space-y-3">
          <div className="flex min-w-0 items-center gap-3">
            <AuthenticatedImage
              src={exit.employee?.avatarUrl}
              alt={employeeName(exit)}
              className="h-11 w-11 shrink-0 rounded-2xl object-cover ring-1 ring-slate-200"
              fallback={<div className={`grid h-11 w-11 shrink-0 place-items-center rounded-2xl text-sm font-bold ${stage.chip}`}>{`${exit.employee?.firstName?.[0] || "E"}${exit.employee?.lastName?.[0] || ""}`.toUpperCase()}</div>}
            />
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-slate-950">{employeeName(exit)}</p>
              <p className="mt-0.5 truncate text-xs text-slate-500">{exit.employee?.employeeCode || "No employee code"} <span className="text-slate-300">·</span> {exit.employee?.department?.name || "General"}{exit.employee?.branch?.name ? <> <span className="text-slate-300">·</span> {exit.employee.branch.name}</> : null}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px]">
            <span className={`flex items-center gap-1.5 ${when.tone}`}><CalendarClock className="h-3.5 w-3.5 shrink-0 text-slate-400" />{when.text}</span>
            <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${stage.chip}`}>{statusLabel(exit)}</span>
          </div>
          <Journey exit={exit} />
        </div>

        <div className={`flex flex-col gap-2.5 ${compact ? "" : "lg:items-end"}`}>
          <p className={`flex items-center gap-1.5 text-[11px] font-medium text-slate-500 ${compact ? "" : "lg:max-w-[16rem] lg:text-right"}`}>
            {overdue ? <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white"><AlertTriangle className="h-2.5 w-2.5" />Overdue</span>
              : action.urgent ? <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-indigo-600 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white"><Zap className="h-2.5 w-2.5" />Action needed</span> : null}
            <span className="min-w-0">{overdue ? "The last working day has passed. Finish the exit." : action.helper}</span>
          </p>
          <button type="button" onClick={() => onOpen(exit)} className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold shadow-sm transition ${closed ? "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50" : "bg-indigo-600 text-white hover:bg-indigo-500"}`}>
            {action.label}<ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </article>
  );
}

export default function OffboardingCommandCenter({ exits, branches, loading, onRefresh, onInitiate, onOpenExit }: Props) {
  const [stageId, setStageId] = useState("ALL");
  const [onlyAttention, setOnlyAttention] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>("LIST");
  const [query, setQuery] = useState("");
  const [branchId, setBranchId] = useState("ALL");
  const [sortBy, setSortBy] = useState("PRIORITY");
  const [page, setPage] = useState(1);
  const pageSize = 10;

  const counts = useMemo(() => Object.fromEntries(STAGES.map((stage) => [stage.id, exits.filter((exit) => stage.statuses.includes(exit.status)).length])), [exits]);
  const attentionCount = useMemo(() => exits.filter(needsAttention).length, [exits]);
  const overdueCount = useMemo(() => exits.filter(isOverdue).length, [exits]);
  const selectedStage = STAGES.find((stage) => stage.id === stageId) || null;
  const filtersActive = Boolean(query.trim()) || branchId !== "ALL" || onlyAttention || stageId !== "ALL";

  const filtered = useMemo(() => {
    const search = query.trim().toLowerCase();
    const list = exits.filter((exit) => {
      if (selectedStage && !selectedStage.statuses.includes(exit.status)) return false;
      if (onlyAttention && !needsAttention(exit)) return false;
      if (branchId !== "ALL" && (exit.employee?.branchId || exit.employee?.branch?.id) !== branchId) return false;
      if (!search) return true;
      return [employeeName(exit), exit.employee?.employeeCode, exit.employee?.department?.name, exit.reason, exit.employeeComments, statusLabel(exit)].filter(Boolean).join(" ").toLowerCase().includes(search);
    });
    return list.sort((a, b) => {
      if (sortBy === "NAME") return employeeName(a).localeCompare(employeeName(b));
      if (sortBy === "RECENT") return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
      if (sortBy === "LWD") {
        const aDate = lastWorkingDay(a) ? new Date(lastWorkingDay(a) as string).getTime() : Number.MAX_SAFE_INTEGER;
        const bDate = lastWorkingDay(b) ? new Date(lastWorkingDay(b) as string).getTime() : Number.MAX_SAFE_INTEGER;
        return aDate - bDate;
      }
      // Needs attention first, then open cases by last working day, then closed cases, newest first.
      if (rank(a) !== rank(b)) return rank(a) - rank(b);
      if (rank(a) === 5) return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
      const aDate = lastWorkingDay(a) ? new Date(lastWorkingDay(a) as string).getTime() : Number.MAX_SAFE_INTEGER;
      const bDate = lastWorkingDay(b) ? new Date(lastWorkingDay(b) as string).getTime() : Number.MAX_SAFE_INTEGER;
      return aDate - bDate || employeeName(a).localeCompare(employeeName(b));
    });
  }, [branchId, exits, onlyAttention, query, selectedStage, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paged = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);
  const open = (exit: EmployeeExit) => onOpenExit(exit.id, nextAction(exit).tab);
  const clearFilters = () => { setStageId("ALL"); setOnlyAttention(false); setQuery(""); setBranchId("ALL"); setPage(1); };

  const emptyState = exits.length === 0 ? (
    <div className="px-6 py-12 text-center">
      <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-indigo-50 text-indigo-600"><UserMinus className="h-6 w-6" /></span>
      <h3 className="mt-4 text-sm font-semibold text-slate-900">No exit cases yet</h3>
      <p className="mx-auto mt-1 max-w-md text-xs leading-5 text-slate-500">When an employee resigns or leaves, record it here. Every exit goes through the same five steps.</p>
      <ol className="mx-auto mt-6 grid max-w-3xl gap-2 text-left sm:grid-cols-2 lg:grid-cols-5">
        {STAGES.map((stage, index) => (
          <li key={stage.id} className="rounded-2xl border border-slate-200 bg-white p-3">
            <span className={`grid h-6 w-6 place-items-center rounded-full text-[11px] font-bold ${stage.chip}`}>{index + 1}</span>
            <p className="mt-2 text-xs font-semibold text-slate-900">{stage.label}</p>
            <p className="mt-0.5 text-[11px] leading-4 text-slate-500">{stage.hint}</p>
          </li>
        ))}
      </ol>
      <button type="button" onClick={onInitiate} className="mt-6 inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-indigo-500"><Plus className="h-4 w-4" />Start an exit case</button>
    </div>
  ) : (
    <div className="px-6 py-14 text-center">
      <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-white text-slate-400 shadow-sm ring-1 ring-slate-200">{onlyAttention && !query ? <CheckCircle2 className="h-6 w-6 text-emerald-500" /> : selectedStage ? <selectedStage.icon className="h-5 w-5" /> : <Search className="h-5 w-5" />}</span>
      <h3 className="mt-4 text-sm font-semibold text-slate-900">{onlyAttention && !query && !selectedStage ? "You're all caught up" : selectedStage && !query ? `No cases in "${selectedStage.label}"` : "No matching cases"}</h3>
      <p className="mx-auto mt-1 max-w-md text-xs leading-5 text-slate-500">{onlyAttention && !query && !selectedStage ? "No new requests, overdue exits or settlements are waiting for you." : selectedStage && !query ? selectedStage.hint : "Try a different name, employee code or branch."}</p>
      {filtersActive && <button type="button" onClick={clearFilters} className="mt-4 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">Show all cases</button>}
    </div>
  );

  return (
    <section className="overflow-hidden rounded-[2rem] border border-slate-200 bg-white shadow-[0_18px_50px_-34px_rgba(15,23,42,.3)]" aria-label="Offboarding cases">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 bg-gradient-to-b from-slate-50/80 to-white px-5 pb-5 pt-6 sm:px-7">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[.18em] text-indigo-600">Exit workflow</p>
          <h2 className="mt-1 text-xl font-semibold tracking-tight text-slate-950">Exit cases</h2>
          <p className="mt-1 text-xs text-slate-500">Every case, where it is, and the one thing to do next.</p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={onRefresh} disabled={loading} aria-label="Refresh exit cases" title="Refresh" className="grid h-9 w-9 place-items-center rounded-xl border border-slate-200 bg-white text-slate-500 transition hover:bg-slate-50 hover:text-slate-900 disabled:opacity-50"><RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /></button>
          <div className="inline-flex rounded-xl bg-slate-100 p-1" role="radiogroup" aria-label="View">
            {([["LIST", "List", List], ["BOARD", "Board", LayoutGrid]] as Array<[ViewMode, string, LucideIcon]>).map(([id, label, Icon]) => (
              <button key={id} type="button" role="radio" aria-checked={viewMode === id} onClick={() => setViewMode(id)} className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${viewMode === id ? "bg-white text-slate-950 shadow-sm" : "text-slate-500 hover:text-slate-800"}`}><Icon className="h-3.5 w-3.5" />{label}</button>
            ))}
          </div>
        </div>
      </div>

      {/* The five steps of an exit. Click a step to see only those cases. */}
      <div className="border-b border-slate-100 px-3 py-4 sm:px-6">
        <div className="flex gap-2 overflow-x-auto pb-1 lg:grid lg:grid-cols-[repeat(6,minmax(0,1fr))] lg:overflow-visible" role="tablist" aria-label="Exit steps">
          <button type="button" role="tab" aria-selected={stageId === "ALL"} onClick={() => { setStageId("ALL"); setPage(1); }} className={`flex min-w-[104px] shrink-0 flex-col rounded-2xl border px-3.5 py-3 text-left transition lg:min-w-0 ${stageId === "ALL" ? "border-slate-900 bg-slate-900 text-white shadow-md" : "border-slate-200 bg-white hover:border-slate-300 hover:shadow-sm"}`}>
            <span className={`text-[10px] font-bold uppercase tracking-wider ${stageId === "ALL" ? "text-slate-300" : "text-slate-400"}`}>All cases</span>
            <span className="mt-1 text-2xl font-semibold tabular-nums leading-none">{exits.length}</span>
            <span className={`mt-1.5 text-[11px] ${stageId === "ALL" ? "text-slate-300" : "text-slate-500"}`}>every exit</span>
          </button>
          {STAGES.map((stage, index) => {
            const active = stageId === stage.id;
            const Icon = stage.icon;
            return (
              <button key={stage.id} type="button" role="tab" aria-selected={active} onClick={() => { setStageId(active ? "ALL" : stage.id); setPage(1); }} className={`relative flex min-w-[140px] flex-1 shrink-0 flex-col overflow-hidden rounded-2xl border px-3.5 py-3 text-left transition lg:min-w-0 ${active ? "border-slate-900 bg-white shadow-md ring-2 ring-slate-900/10" : "border-slate-200 bg-white hover:border-slate-300 hover:shadow-sm"}`}>
                <span className={`absolute inset-x-0 top-0 h-1 ${stage.bar} ${active ? "opacity-100" : "opacity-60"}`} aria-hidden="true" />
                <span className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400"><span className="tabular-nums">Step {index + 1}</span><Icon className="h-3 w-3" /></span>
                  <span className={`flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[11px] font-bold tabular-nums ${counts[stage.id] ? stage.chip : "bg-slate-100 text-slate-400"}`}>{counts[stage.id]}</span>
                </span>
                <span className="mt-1.5 text-[13px] font-semibold text-slate-900">{stage.label}</span>
              </button>
            );
          })}
        </div>
        <p className="mt-3 text-[11px] text-slate-500">{selectedStage ? <><strong className="font-semibold text-slate-700">Step {STAGES.indexOf(selectedStage) + 1}, {selectedStage.label}:</strong> {selectedStage.hint}</> : "Select a step to see only the cases that are at that stage."}</p>
      </div>

      <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-3 py-3 sm:px-6">
        <button type="button" onClick={() => { setOnlyAttention((value) => !value); setPage(1); }} aria-pressed={onlyAttention} className={`inline-flex h-10 items-center gap-2 rounded-xl border px-3 text-xs font-semibold transition ${onlyAttention ? "border-indigo-300 bg-indigo-50 text-indigo-800" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>
          <Zap className={`h-3.5 w-3.5 ${onlyAttention ? "text-indigo-600" : "text-slate-400"}`} />Needs attention
          <span className={`rounded-full px-1.5 text-[11px] font-bold tabular-nums ${attentionCount ? "bg-indigo-600 text-white" : "bg-slate-100 text-slate-400"}`}>{attentionCount}</span>
        </button>
        {overdueCount > 0 && <span className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-rose-50 px-3 text-xs font-semibold text-rose-700"><AlertTriangle className="h-3.5 w-3.5" />{overdueCount} overdue</span>}
        <label className="relative min-w-[200px] flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input value={query} onChange={(event) => { setQuery(event.target.value); setPage(1); }} placeholder="Search name, code or reason" aria-label="Search exit cases" className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-xs text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-indigo-400 focus:ring-4 focus:ring-indigo-500/10" />
        </label>
        <label className="flex h-10 min-w-40 items-center gap-2 rounded-xl border border-slate-200 bg-white px-2.5 text-xs text-slate-500"><Building2 className="h-3.5 w-3.5 shrink-0" /><Select aria-label="Filter by branch" value={branchId} onChange={(event) => { setBranchId(event.target.value); setPage(1); }} className="w-full border-0 bg-transparent p-0 text-xs font-semibold text-slate-700 shadow-none"><option value="ALL">All branches</option>{branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}</Select></label>
        <label className="flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-2.5 text-xs text-slate-500"><ArrowDownWideNarrow className="h-3.5 w-3.5" /><Select aria-label="Sort exit cases" value={sortBy} onChange={(event) => setSortBy(event.target.value)} className="border-0 bg-transparent p-0 text-xs font-semibold text-slate-700 shadow-none"><option value="PRIORITY">Needs attention first</option><option value="LWD">Last working day</option><option value="RECENT">Recently updated</option><option value="NAME">Employee name</option></Select></label>
      </div>

      <div className="bg-slate-50/50">
        {loading && exits.length === 0 ? (
          <div className="space-y-3 p-5" aria-busy="true" aria-label="Loading exit cases">{Array.from({ length: 4 }, (_, index) => <div key={index} className="skeleton-shimmer h-28 rounded-2xl" />)}</div>
        ) : filtered.length === 0 ? (
          emptyState
        ) : viewMode === "BOARD" ? (
          <div className="flex gap-4 overflow-x-auto p-4 sm:p-6">
            {STAGES.map((stage) => {
              const items = filtered.filter((exit) => stage.statuses.includes(exit.status));
              if (!items.length) return null;
              return (
                <section key={stage.id} className="w-[min(88vw,340px)] shrink-0" aria-label={`${stage.label}: ${items.length} cases`}>
                  <div className="mb-3 flex items-center gap-2 px-1"><span className={`h-2.5 w-2.5 rounded-full ${stage.dot}`} /><h3 className="text-xs font-bold uppercase tracking-[0.14em] text-slate-700">{stage.label}</h3><span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-500 ring-1 ring-slate-200">{items.length}</span></div>
                  <div className="space-y-3">{items.map((exit) => <ExitCard key={exit.id} exit={exit} onOpen={open} compact />)}</div>
                </section>
              );
            })}
          </div>
        ) : (
          <div className="p-3 sm:p-6">
            <div className="space-y-3">{paged.map((exit) => <ExitCard key={exit.id} exit={exit} onOpen={open} />)}</div>
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 px-1 text-xs text-slate-500">
              <span>Showing {(safePage - 1) * pageSize + 1}–{Math.min(filtered.length, safePage * pageSize)} of {filtered.length} {filtered.length === 1 ? "case" : "cases"}</span>
              {totalPages > 1 && (
                <div className="flex items-center gap-2">
                  <button type="button" onClick={() => setPage(Math.max(1, safePage - 1))} disabled={safePage <= 1} className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-semibold disabled:opacity-40">Previous</button>
                  <span className="font-medium">Page {safePage} of {totalPages}</span>
                  <button type="button" onClick={() => setPage(Math.min(totalPages, safePage + 1))} disabled={safePage >= totalPages} className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-semibold disabled:opacity-40">Next</button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
