"use client";

import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowDownWideNarrow,
  Building2,
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  CircleDot,
  LayoutGrid,
  List,
  Plus,
  RefreshCw,
  Search,
  UserMinus,
} from "lucide-react";
import type { Branch, EmployeeExit } from "@/types";
import { formatDate } from "@/lib/utils";
import AuthenticatedImage from "@/components/ui/AuthenticatedImage";
import Select from "@/components/ui/Select";

type Scope = "NEEDS_ACTION" | "ACTIVE" | "COMPLETED" | "ALL";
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

const ACTIVE_STATUSES = ["NOTICE_PERIOD", "CLEARANCE_IN_PROGRESS", "SETTLEMENT_CALCULATED"];
const CLOSED_STATUSES = ["SETTLED", "TERMINATED", "REJECTED", "WITHDRAWN"];
const todayKey = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
};
const employeeName = (exit: EmployeeExit) => `${exit.employee?.firstName || "Employee"} ${exit.employee?.lastName || ""}`.trim();
const statusLabel = (exit: EmployeeExit) => {
  if (exit.status === "SETTLED") return exit.exitType === "RESIGNATION" ? "RELIEVED" : "SEPARATED";
  if (exit.status === "RESIGNED") return "AWAITING HR";
  if (exit.status === "UNDER_HR_REVIEW") return "AWAITING ADMIN";
  return exit.status.replace(/_/g, " ");
};
const lastWorkingDay = (exit: EmployeeExit) => exit.approvedLastWorkingDate || exit.preferredLastWorkingDate || null;
const isOverdue = (exit: EmployeeExit) => Boolean(
  ACTIVE_STATUSES.includes(exit.status)
  && lastWorkingDay(exit)
  && String(lastWorkingDay(exit)).slice(0, 10) < todayKey(),
);
const workflowStep = (exit: EmployeeExit) => {
  if (["RESIGNED", "UNDER_HR_REVIEW"].includes(exit.status)) return 0;
  if (exit.status === "NOTICE_PERIOD") return 1;
  if (exit.status === "CLEARANCE_IN_PROGRESS") return 2;
  if (exit.status === "SETTLEMENT_CALCULATED") return 3;
  if (["SETTLED", "TERMINATED"].includes(exit.status)) return 4;
  return -1;
};
const nextAction = (exit: EmployeeExit): { label: string; helper: string; tab: DetailTab; tone: string } => {
  if (exit.status === "RESIGNED") return { label: "Review resignation", helper: "Review the request and next working date.", tab: "OVERVIEW", tone: "amber" };
  if (exit.status === "UNDER_HR_REVIEW") return { label: "Make admin decision", helper: "HR has forwarded this request for a decision.", tab: "OVERVIEW", tone: "amber" };
  if (exit.status === "NOTICE_PERIOD") return { label: "Track notice & handover", helper: "Check progress and prepare clearances.", tab: "CLEARANCES", tone: "indigo" };
  if (exit.status === "CLEARANCE_IN_PROGRESS") return { label: "Continue clearances", helper: `${exit.metrics?.pendingClearances ?? 0} clearance item(s) still open.`, tab: "CLEARANCES", tone: "violet" };
  if (exit.status === "SETTLEMENT_CALCULATED") return { label: "Review final settlement", helper: "Check the amount and complete payment.", tab: "SETTLEMENT", tone: "sky" };
  if (exit.status === "SETTLED" || exit.status === "TERMINATED") return { label: "View completed exit", helper: "This exit is complete.", tab: "OVERVIEW", tone: "emerald" };
  return { label: "View case details", helper: "Open the exit record.", tab: "OVERVIEW", tone: "slate" };
};

const scopeMatches = (exit: EmployeeExit, scope: Scope) => {
  if (scope === "ALL") return true;
  if (scope === "NEEDS_ACTION") return ["RESIGNED", "UNDER_HR_REVIEW"].includes(exit.status) || isOverdue(exit) || exit.status === "SETTLEMENT_CALCULATED";
  if (scope === "ACTIVE") return ACTIVE_STATUSES.includes(exit.status) && !isOverdue(exit);
  return CLOSED_STATUSES.includes(exit.status);
};

const statusTone = (exit: EmployeeExit) => {
  if (exit.status === "SETTLED" || exit.status === "TERMINATED") return "border-emerald-200 bg-emerald-50 text-emerald-700";
  if (exit.status === "SETTLEMENT_CALCULATED") return "border-sky-200 bg-sky-50 text-sky-700";
  if (exit.status === "CLEARANCE_IN_PROGRESS") return "border-violet-200 bg-violet-50 text-violet-700";
  if (exit.status === "NOTICE_PERIOD") return "border-indigo-200 bg-indigo-50 text-indigo-700";
  if (exit.status === "RESIGNED" || exit.status === "UNDER_HR_REVIEW") return "border-amber-200 bg-amber-50 text-amber-800";
  return "border-slate-200 bg-slate-100 text-slate-600";
};

const STAGES = [
  { title: "Request review", statuses: ["RESIGNED", "UNDER_HR_REVIEW"] },
  { title: "Notice & handover", statuses: ["NOTICE_PERIOD"] },
  { title: "Department clearances", statuses: ["CLEARANCE_IN_PROGRESS"] },
  { title: "Final settlement", statuses: ["SETTLEMENT_CALCULATED"] },
  { title: "Exit complete", statuses: CLOSED_STATUSES },
];

const WORKFLOW_GUIDE = [
  { title: "Record the exit", detail: "Choose the employee, reason, and proposed last day." },
  { title: "Review the request", detail: "HR reviews it, then an admin makes the decision." },
  { title: "Plan notice & handover", detail: "Agree the last working day and track the handover." },
  { title: "Complete clearances", detail: "Departments confirm work, documents, and company items." },
  { title: "Settle & close", detail: "Review final pay, record payment, and complete the exit." },
];

export default function OffboardingCommandCenter({ exits, branches, loading, onRefresh, onInitiate, onOpenExit }: Props) {
  const [scope, setScope] = useState<Scope>("NEEDS_ACTION");
  const [viewMode, setViewMode] = useState<ViewMode>("LIST");
  const [query, setQuery] = useState("");
  const [branchId, setBranchId] = useState("ALL");
  const [sortBy, setSortBy] = useState("PRIORITY");
  const [page, setPage] = useState(1);
  const pageSize = 10;

  const overdueCount = exits.filter(isOverdue).length;
  const needsActionCount = exits.filter((exit) => scopeMatches(exit, "NEEDS_ACTION")).length;
  const activeCount = exits.filter((exit) => scopeMatches(exit, "ACTIVE")).length;
  const completedCount = exits.filter((exit) => scopeMatches(exit, "COMPLETED")).length;

  const filteredExits = useMemo(() => {
    const search = query.trim().toLowerCase();
    const filtered = exits.filter((exit) => {
      const matchesScope = scopeMatches(exit, scope);
      const matchesBranch = branchId === "ALL" || (exit.employee?.branchId || exit.employee?.branch?.id) === branchId;
      const searchText = [
        employeeName(exit), exit.employee?.employeeCode, exit.employee?.department?.name,
        exit.reason, exit.employeeComments, statusLabel(exit),
      ].filter(Boolean).join(" ").toLowerCase();
      return matchesScope && matchesBranch && (!search || searchText.includes(search));
    });

    return filtered.sort((a, b) => {
      if (sortBy === "NAME") return employeeName(a).localeCompare(employeeName(b));
      if (sortBy === "RECENT") return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
      if (isOverdue(a) !== isOverdue(b)) return isOverdue(a) ? -1 : 1;
      if (sortBy === "LWD") {
        const aDate = lastWorkingDay(a) ? new Date(lastWorkingDay(a) as string).getTime() : Number.MAX_SAFE_INTEGER;
        const bDate = lastWorkingDay(b) ? new Date(lastWorkingDay(b) as string).getTime() : Number.MAX_SAFE_INTEGER;
        if (aDate !== bDate) return aDate - bDate;
      }
      const priority = (exit: EmployeeExit) => exit.status === "RESIGNED" ? 0 : exit.status === "UNDER_HR_REVIEW" ? 1 : exit.status === "SETTLEMENT_CALCULATED" ? 2 : 3;
      return priority(a) - priority(b) || employeeName(a).localeCompare(employeeName(b));
    });
  }, [branchId, exits, query, scope, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filteredExits.length / pageSize));
  const pagedExits = filteredExits.slice((Math.min(page, totalPages) - 1) * pageSize, Math.min(page, totalPages) * pageSize);

  const scopes: { key: Scope; label: string; description: string; count: number; icon: React.ElementType; tone: string }[] = [
    { key: "NEEDS_ACTION", label: "Needs attention", description: "Reviews, overdue cases, or settlement", count: needsActionCount, icon: AlertTriangle, tone: "rose" },
    { key: "ACTIVE", label: "In progress", description: "Notice period and clearances", count: activeCount, icon: CircleDot, tone: "indigo" },
    { key: "COMPLETED", label: "Completed", description: "Closed exit cases", count: completedCount, icon: CheckCircle2, tone: "emerald" },
    { key: "ALL", label: "All cases", description: "Every exit record", count: exits.length, icon: UserMinus, tone: "slate" },
  ];

  const open = (exit: EmployeeExit) => {
    setPage(1);
    onOpenExit(exit.id, nextAction(exit).tab);
  };

  const renderProgress = (exit: EmployeeExit) => {
    const step = workflowStep(exit);
    if (step < 0) return <span className="text-[11px] text-slate-500">Closed without completion</span>;
    return (
      <div className="flex items-center gap-1.5" aria-label={`Exit workflow step ${step + 1} of ${STAGES.length}`}>
        {STAGES.slice(0, 4).map((item, index) => (
          <span key={item.title} className={`h-1.5 flex-1 rounded-full ${index <= step ? "bg-indigo-500" : "bg-slate-200"}`} />
        ))}
        <span className="ml-1 whitespace-nowrap text-[10px] font-medium text-slate-500">{STAGES[Math.min(step, 4)].title}</span>
      </div>
    );
  };

  const renderEmployee = (exit: EmployeeExit) => (
    <div className="flex min-w-0 items-center gap-3">
      <AuthenticatedImage
        src={exit.employee?.avatarUrl}
        alt={employeeName(exit)}
        className="h-10 w-10 shrink-0 rounded-xl object-cover ring-1 ring-slate-200"
        fallback={<div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-indigo-50 text-xs font-bold text-indigo-700">{`${exit.employee?.firstName?.[0] || "E"}${exit.employee?.lastName?.[0] || ""}`.toUpperCase()}</div>}
      />
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold text-slate-900">{employeeName(exit)}</p>
        <p className="mt-0.5 truncate text-xs text-slate-500">{exit.employee?.employeeCode || "No employee code"} <span className="text-slate-300">·</span> {exit.employee?.department?.name || "General"}</p>
      </div>
    </div>
  );

  const renderCard = (exit: EmployeeExit) => {
    const action = nextAction(exit);
    return (
      <article key={exit.id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:-translate-y-0.5 hover:border-indigo-200 hover:shadow-md">
        <div className="flex items-start justify-between gap-3">
          {renderEmployee(exit)}
          <span className={`shrink-0 rounded-full border px-2 py-1 text-[10px] font-bold ${statusTone(exit)}`}>{statusLabel(exit)}</span>
        </div>
        <div className="mt-4 rounded-xl bg-slate-50 p-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-800"><CircleDot className="h-3.5 w-3.5 text-indigo-500" />{action.label}</div>
          <p className="mt-1 pl-5.5 text-[11px] leading-4 text-slate-500">{action.helper}</p>
        </div>
        <div className="mt-3 flex items-center justify-between gap-3 text-xs">
          <span className="flex items-center gap-1.5 text-slate-500"><CalendarClock className="h-3.5 w-3.5" /> LWD {lastWorkingDay(exit) ? formatDate(lastWorkingDay(exit) as string) : "not set"}</span>
          {isOverdue(exit) && <span className="rounded-full bg-rose-50 px-2 py-1 font-bold text-rose-700">Overdue</span>}
        </div>
        <div className="mt-3">{renderProgress(exit)}</div>
        <button type="button" onClick={() => open(exit)} className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-3 py-2.5 text-xs font-semibold text-white transition hover:bg-indigo-700">
          {action.label}<ChevronRight className="h-3.5 w-3.5" />
        </button>
      </article>
    );
  };

  return (
    <section className="space-y-5" aria-label="Offboarding command center">
      <div className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
          {scopes.map((item) => {
            const Icon = item.icon;
            const active = scope === item.key;
            const activeTone = item.tone === "rose" ? "border-rose-300 bg-rose-50 text-rose-700" : item.tone === "indigo" ? "border-indigo-300 bg-indigo-50 text-indigo-700" : item.tone === "emerald" ? "border-emerald-300 bg-emerald-50 text-emerald-700" : "border-slate-300 bg-slate-50 text-slate-700";
            return (
              <button key={item.key} type="button" onClick={() => { setScope(item.key); setPage(1); }} aria-pressed={active} className={`flex items-center gap-3 rounded-2xl border px-3.5 py-3 text-left transition ${active ? activeTone : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`}>
                <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${active ? "bg-white/80" : "bg-slate-100"}`}><Icon className="h-4 w-4" /></span>
                <span className="min-w-0 flex-1"><span className="block truncate text-xs font-semibold">{item.label}</span><span className="mt-0.5 block text-lg font-bold leading-none">{item.count}</span><span className="mt-1 block truncate text-[10px] leading-4 opacity-75">{item.description}</span></span>
                <ChevronRight className="h-4 w-4 opacity-60" />
              </button>
            );
          })}
        </div>
        {overdueCount > 0 && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800" role="status">
            <span className="flex items-center gap-2"><AlertTriangle className="h-4 w-4 shrink-0" />{overdueCount} active exit{overdueCount === 1 ? " has" : "s have"} passed the last working day. Review and complete the exit.</span>
            <button type="button" onClick={() => { setScope("NEEDS_ACTION"); setSortBy("PRIORITY"); }} className="font-semibold underline underline-offset-2">View overdue cases</button>
          </div>
        )}
      </div>

      <section className="rounded-3xl border border-indigo-100 bg-indigo-50/60 p-4 sm:p-5" aria-labelledby="offboarding-guide-title">
        <div className="mb-3">
          <h2 id="offboarding-guide-title" className="text-sm font-semibold text-slate-900">How an employee exit works</h2>
          <p className="mt-1 text-xs text-slate-600">Follow these steps from the first request through the employee’s final day.</p>
        </div>
        <ol className="grid gap-2 sm:grid-cols-2 xl:grid-cols-5">
          {WORKFLOW_GUIDE.map((step, index) => (
            <li key={step.title} className="flex gap-2.5 rounded-2xl border border-white bg-white/90 p-3 shadow-sm">
              <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-indigo-100 text-xs font-bold text-indigo-700" aria-hidden="true">{index + 1}</span>
              <span className="min-w-0"><span className="block text-xs font-semibold text-slate-800">{step.title}</span><span className="mt-1 block text-[11px] leading-4 text-slate-500">{step.detail}</span></span>
            </li>
          ))}
        </ol>
      </section>

      <div className="rounded-3xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-col gap-4 border-b border-slate-100 p-4 sm:p-5 xl:flex-row xl:items-center xl:justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Exit pipeline</h2>
            <p className="mt-1 text-xs text-slate-500">Each case shows who needs to act next. Select the action to open the right part of the case.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="relative min-w-[220px] flex-1 xl:w-64 xl:flex-none">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input value={query} onChange={(event) => { setQuery(event.target.value); setPage(1); }} placeholder="Search name, code, or reason" aria-label="Search offboarding cases" className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-xs text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-indigo-400 focus:ring-4 focus:ring-indigo-50" />
            </label>
            <label className="flex h-10 min-w-40 items-center gap-2 rounded-xl border border-slate-200 bg-white px-2.5 text-xs text-slate-500"><Building2 className="h-3.5 w-3.5 shrink-0" /><Select aria-label="Filter by branch" value={branchId} onChange={(event) => { setBranchId(event.target.value); setPage(1); }} className="w-full border-0 bg-transparent p-0 text-xs font-semibold text-slate-700 shadow-none"><option value="ALL">All branches</option>{branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}</Select></label>
            <label className="flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-2.5 text-xs text-slate-500"><ArrowDownWideNarrow className="h-3.5 w-3.5" /><Select aria-label="Sort offboarding cases" value={sortBy} onChange={(event) => setSortBy(event.target.value)} className="border-0 bg-transparent p-0 text-xs font-semibold text-slate-700 shadow-none"><option value="PRIORITY">Priority</option><option value="LWD">Last working day</option><option value="RECENT">Recently updated</option><option value="NAME">Employee name</option></Select></label>
            <div className="flex h-10 items-center rounded-xl border border-slate-200 bg-slate-50 p-1" role="group" aria-label="Pipeline view">
              <button type="button" onClick={() => setViewMode("LIST")} aria-pressed={viewMode === "LIST"} aria-label="List view" title="List view" className={`grid h-8 w-8 place-items-center rounded-lg ${viewMode === "LIST" ? "bg-white text-indigo-700 shadow-sm" : "text-slate-500"}`}><List className="h-4 w-4" /></button>
              <button type="button" onClick={() => setViewMode("BOARD")} aria-pressed={viewMode === "BOARD"} aria-label="Stage board view" title="Stage board view" className={`grid h-8 w-8 place-items-center rounded-lg ${viewMode === "BOARD" ? "bg-white text-indigo-700 shadow-sm" : "text-slate-500"}`}><LayoutGrid className="h-4 w-4" /></button>
            </div>
            <button type="button" onClick={onRefresh} disabled={loading} aria-label="Refresh exits" className="grid h-10 w-10 place-items-center rounded-xl border border-slate-200 bg-white text-slate-500 transition hover:bg-slate-50 hover:text-slate-900 disabled:opacity-50"><RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /></button>
          </div>
        </div>

        {loading ? (
          <div className="space-y-3 p-5" aria-busy="true">{Array.from({ length: 5 }, (_, index) => <div key={index} className="skeleton-shimmer h-16 rounded-2xl" />)}</div>
        ) : filteredExits.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-indigo-50 text-indigo-600"><CheckCircle2 className="h-6 w-6" /></span>
            <h3 className="mt-4 text-sm font-semibold text-slate-900">{exits.length === 0 ? "No exit cases yet" : scope === "NEEDS_ACTION" && !query ? "You’re all caught up" : "No matching cases"}</h3>
            <p className="mx-auto mt-1 max-w-md text-xs leading-5 text-slate-500">{exits.length === 0 ? "Start an employee exit case when a resignation or separation is ready to be recorded." : scope === "NEEDS_ACTION" && !query ? "There are no pending reviews, overdue exits, or settlements waiting for action." : "Try a different search, branch, or pipeline view."}</p>
            {exits.length === 0 ? <button type="button" onClick={onInitiate} className="mt-4 inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-indigo-700"><Plus className="h-4 w-4" />Start an exit case</button> : <button type="button" onClick={() => { setScope("ALL"); setQuery(""); setBranchId("ALL"); }} className="mt-4 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">Clear filters</button>}
          </div>
        ) : viewMode === "BOARD" ? (
          <div className="grid gap-3 overflow-x-auto p-4 md:grid-cols-2 xl:grid-cols-5">
            {STAGES.map((stage) => {
              const stageExits = filteredExits.filter((exit) => stage.statuses.includes(exit.status));
              return (
                <section key={stage.title} className="min-w-0 rounded-2xl bg-slate-50 p-2.5" aria-label={`${stage.title}: ${stageExits.length} cases`}>
                  <div className="mb-2 flex items-center justify-between px-1 py-1">
                    <h3 className="text-xs font-semibold text-slate-700">{stage.title}</h3><span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-bold text-slate-500 ring-1 ring-slate-200">{stageExits.length}</span>
                  </div>
                  <div className="max-h-[38rem] space-y-2 overflow-y-auto pr-0.5">
                    {stageExits.length ? stageExits.map(renderCard) : <p className="rounded-xl border border-dashed border-slate-200 bg-white/70 px-3 py-5 text-center text-[11px] text-slate-400">No cases</p>}
                  </div>
                </section>
              );
            })}
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] text-left text-xs text-slate-700">
                <thead className="bg-slate-50 text-[10px] uppercase tracking-wider text-slate-500"><tr><th className="px-5 py-3 font-semibold">Employee</th><th className="px-4 py-3 font-semibold">Next step</th><th className="px-4 py-3 font-semibold">Workflow progress</th><th className="px-4 py-3 font-semibold">Last working day</th><th className="px-4 py-3 font-semibold">Status</th><th className="px-5 py-3 text-right font-semibold">Action</th></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {pagedExits.map((exit) => {
                    const action = nextAction(exit);
                    return (
                      <tr key={exit.id} className="transition hover:bg-slate-50/80">
                        <td className="px-5 py-3.5">{renderEmployee(exit)}</td>
                        <td className="px-4 py-3.5"><p className="font-semibold text-slate-800">{action.label}</p><p className="mt-1 max-w-52 text-[11px] leading-4 text-slate-500">{action.helper}</p></td>
                        <td className="w-52 px-4 py-3.5">{renderProgress(exit)}</td>
                        <td className="whitespace-nowrap px-4 py-3.5"><span className="text-slate-700">{lastWorkingDay(exit) ? formatDate(lastWorkingDay(exit) as string) : "Not set"}</span>{isOverdue(exit) && <span className="ml-2 rounded-full bg-rose-50 px-2 py-1 text-[10px] font-bold text-rose-700">Overdue</span>}</td>
                        <td className="px-4 py-3.5"><span className={`inline-flex rounded-full border px-2.5 py-1 text-[10px] font-bold ${statusTone(exit)}`}>{statusLabel(exit)}</span></td>
                        <td className="px-5 py-3.5 text-right"><button type="button" onClick={() => open(exit)} className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-700 ring-1 ring-indigo-100 transition hover:bg-indigo-600 hover:text-white">{action.label}<ChevronRight className="h-3.5 w-3.5" /></button></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-5 py-3 text-xs text-slate-500">
              <span>Showing {Math.min(filteredExits.length, (page - 1) * pageSize + 1)}–{Math.min(filteredExits.length, page * pageSize)} of {filteredExits.length} cases</span>
              <div className="flex items-center gap-2"><button type="button" onClick={() => setPage((current) => Math.max(1, current - 1))} disabled={page <= 1} className="rounded-lg border border-slate-200 px-3 py-1.5 font-semibold disabled:opacity-40">Previous</button><span className="font-medium">Page {Math.min(page, totalPages)} of {totalPages}</span><button type="button" onClick={() => setPage((current) => Math.min(totalPages, current + 1))} disabled={page >= totalPages} className="rounded-lg border border-slate-200 px-3 py-1.5 font-semibold disabled:opacity-40">Next</button></div>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
