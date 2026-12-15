"use client";

import React, { useEffect, useMemo, useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, Search } from "lucide-react";
import { reportsApi } from "@/lib/api";
import MonthYearPicker from "@/components/ui/MonthYearPicker";

type Pause = { type: "BREAK" | "LUNCH"; startTime: string | null; endTime: string | null; durationMinutes: number | null; corrected?: boolean };
type OverDay = {
  date: string;
  branchId: string | null;
  branchName: string;
  breakMinutes: number;
  breakAllowanceMinutes: number;
  breakGraceMinutes: number;
  extraBreakMinutes: number;
  lunchMinutes: number;
  lunchAllowanceMinutes: number;
  lunchGraceMinutes: number;
  extraLunchMinutes: number;
  pauses: Pause[];
};
type Row = { employeeId: string; name: string; employeeCode: string; days: number; extraBreakMinutes: number; extraLunchMinutes: number; overDays: OverDay[] };
type BranchDay = { employeeId: string; name: string; employeeCode: string; day: OverDay };
type BranchRow = { branchId: string; branchName: string; employees: Row[]; days: number; extraBreakMinutes: number; extraLunchMinutes: number; overDays: BranchDay[] };
type Report = { key: string; rows: Row[]; timezone: string; failed: boolean };

const NO_BRANCH = "__NO_BRANCH__";
const PAGE_SIZE = 10;

export default function PauseOverrunReport() {
  const [month, setMonth] = useState(() => new Date().getMonth() + 1);
  const [year, setYear] = useState(() => new Date().getFullYear());
  const [result, setResult] = useState<Report | null>(null);
  const [search, setSearch] = useState("");
  const [branchFilter, setBranchFilter] = useState("ALL");
  const [viewMode, setViewMode] = useState<"EMPLOYEES" | "BRANCHES">("EMPLOYEES");
  const [page, setPage] = useState(1);
  const [expandedEmployeeIds, setExpandedEmployeeIds] = useState<Set<string>>(() => new Set());
  const [expandedBranchIds, setExpandedBranchIds] = useState<Set<string>>(() => new Set());
  const key = `${year}-${month}`;
  const loading = result?.key !== key;

  useEffect(() => {
    let cancelled = false;
    reportsApi.pauseOverrun(month, year)
      .then((res) => {
        if (!cancelled) setResult({ key, rows: res?.data || [], timezone: res?.timezone || "Asia/Kolkata", failed: false });
      })
      .catch(() => { if (!cancelled) setResult({ key, rows: [], timezone: "Asia/Kolkata", failed: true }); });
    return () => { cancelled = true; };
  }, [key, month, year]);

  const branchOptions = useMemo(() => {
    const branches = new Map<string, string>();
    for (const row of result?.rows || []) for (const day of row.overDays || []) {
      branches.set(day.branchId || NO_BRANCH, day.branchName || "No branch");
    }
    return [...branches.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [result?.rows]);

  const filteredRows = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return (result?.rows || []).map((row) => {
      const overDays = (row.overDays || []).filter((day) => branchFilter === "ALL" || (day.branchId || NO_BRANCH) === branchFilter);
      return {
        ...row,
        overDays,
        days: overDays.length,
        extraBreakMinutes: overDays.reduce((sum, day) => sum + day.extraBreakMinutes, 0),
        extraLunchMinutes: overDays.reduce((sum, day) => sum + day.extraLunchMinutes, 0),
      };
    }).filter((row) => {
      const matchesSearch = !query || [row.name, row.employeeCode, ...row.overDays.map((day) => day.branchName)].some((value) => String(value || "").toLocaleLowerCase().includes(query));
      return row.days > 0 && matchesSearch;
    }).sort((a, b) => (b.extraBreakMinutes + b.extraLunchMinutes) - (a.extraBreakMinutes + a.extraLunchMinutes));
  }, [result?.rows, search, branchFilter]);

  const branchRows = useMemo(() => {
    const groups = new Map<string, BranchRow>();
    for (const employee of filteredRows) {
      for (const day of employee.overDays) {
        const branchId = day.branchId || NO_BRANCH;
        const group = groups.get(branchId) || {
          branchId,
          branchName: day.branchName || "No branch",
          employees: [],
          days: 0,
          extraBreakMinutes: 0,
          extraLunchMinutes: 0,
          overDays: [],
        };
        let branchEmployee = group.employees.find((item) => item.employeeId === employee.employeeId);
        if (!branchEmployee) {
          branchEmployee = { ...employee, days: 0, extraBreakMinutes: 0, extraLunchMinutes: 0, overDays: [] };
          group.employees.push(branchEmployee);
        }
        branchEmployee.days += 1;
        branchEmployee.extraBreakMinutes += day.extraBreakMinutes;
        branchEmployee.extraLunchMinutes += day.extraLunchMinutes;
        branchEmployee.overDays.push(day);
        group.days += 1;
        group.extraBreakMinutes += day.extraBreakMinutes;
        group.extraLunchMinutes += day.extraLunchMinutes;
        group.overDays.push({ employeeId: employee.employeeId, name: employee.name, employeeCode: employee.employeeCode, day });
        groups.set(branchId, group);
      }
    }
    return [...groups.values()].map((group) => ({
      ...group,
      employees: group.employees.sort((a, b) => a.name.localeCompare(b.name)),
      overDays: group.overDays.sort((a, b) => a.day.date.localeCompare(b.day.date) || a.name.localeCompare(b.name)),
    })).sort((a, b) => (b.extraBreakMinutes + b.extraLunchMinutes) - (a.extraBreakMinutes + a.extraLunchMinutes));
  }, [filteredRows]);

  const displayCount = viewMode === "BRANCHES" ? branchRows.length : filteredRows.length;
  const pageCount = Math.max(1, Math.ceil(displayCount / PAGE_SIZE));
  const safePage = Math.min(page, pageCount);
  const pageRows = filteredRows.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
  const pageBranches = branchRows.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
  const firstDisplayRow = displayCount ? (safePage - 1) * PAGE_SIZE + 1 : 0;
  const lastRow = Math.min(safePage * PAGE_SIZE, displayCount);

  const formatTime = (value: string | null) => value
    ? new Intl.DateTimeFormat("en-IN", { hour: "2-digit", minute: "2-digit", hour12: true, timeZone: result?.timezone || "Asia/Kolkata" }).format(new Date(value))
    : "In progress";
  const pauseLabel = (pause: Pause) => pause.corrected
    ? `Approved duration correction: ${(Number(pause.durationMinutes) > 0 ? "+" : "")}${pause.durationMinutes || 0} min; original punch timestamps unchanged`
    : `${formatTime(pause.startTime)}–${formatTime(pause.endTime)}${pause.durationMinutes != null ? ` (${pause.durationMinutes} min)` : ""}`;
  const formatDate = (value: string) => new Intl.DateTimeFormat("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${value}T00:00:00Z`));

  const resetPage = () => setPage(1);

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" aria-labelledby="pause-overrun-heading">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="pause-overrun-heading" className="text-base font-semibold text-slate-950">Extra break &amp; lunch</h2>
          <p className="text-xs text-slate-500">Chargeable minutes beyond shift allowances and grace time. Switch between employee and branch summaries, then expand to inspect dates and event times.</p>
        </div>
        <MonthYearPicker month={month} year={year} onMonthChange={(value) => { setMonth(value); resetPage(); setExpandedEmployeeIds(new Set()); setExpandedBranchIds(new Set()); }} onYearChange={(value) => { setYear(value); resetPage(); setExpandedEmployeeIds(new Set()); setExpandedBranchIds(new Set()); }} />
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <label className="relative min-w-52 flex-1 sm:flex-none">
          <span className="sr-only">Search employees or branches</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input value={search} onChange={(event) => { setSearch(event.target.value); resetPage(); }} placeholder="Search employee or code" className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-sm outline-none focus:border-indigo-400 sm:w-64" />
        </label>
        <label>
          <span className="sr-only">Filter by branch</span>
          <select aria-label="Filter by branch" value={branchFilter} onChange={(event) => { setBranchFilter(event.target.value); resetPage(); }} className="h-10 min-w-40 rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-700">
            <option value="ALL">All branches</option>
            {branchOptions.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
        <div className="inline-flex h-10 rounded-xl border border-slate-200 bg-slate-50 p-1" role="group" aria-label="Report view">
          <button type="button" onClick={() => { setViewMode("EMPLOYEES"); resetPage(); }} aria-pressed={viewMode === "EMPLOYEES"} className={`rounded-lg px-3 text-sm font-medium ${viewMode === "EMPLOYEES" ? "bg-white text-indigo-700 shadow-sm" : "text-slate-600 hover:text-slate-900"}`}>Employees</button>
          <button type="button" onClick={() => { setViewMode("BRANCHES"); resetPage(); }} aria-pressed={viewMode === "BRANCHES"} className={`rounded-lg px-3 text-sm font-medium ${viewMode === "BRANCHES" ? "bg-white text-indigo-700 shadow-sm" : "text-slate-600 hover:text-slate-900"}`}>Branches</button>
        </div>
        <span className="text-xs text-slate-500">{viewMode === "BRANCHES" ? `${branchRows.length} branches` : `${filteredRows.length} employees`}</span>
        {displayCount > 0 && <button type="button" onClick={() => {
          if (viewMode === "BRANCHES") {
            const pageIds = pageBranches.map((row) => row.branchId);
            const allExpanded = pageIds.every((id) => expandedBranchIds.has(id));
            setExpandedBranchIds((current) => {
              const next = new Set(current);
              pageIds.forEach((id) => allExpanded ? next.delete(id) : next.add(id));
              return next;
            });
            return;
          }
          const pageIds = pageRows.map((row) => row.employeeId);
          const allExpanded = pageIds.every((id) => expandedEmployeeIds.has(id));
          setExpandedEmployeeIds((current) => {
            const next = new Set(current);
            pageIds.forEach((id) => allExpanded ? next.delete(id) : next.add(id));
            return next;
          });
        }} className="h-10 rounded-xl border border-slate-200 px-3 text-sm font-medium text-slate-700 hover:bg-slate-50">
          {viewMode === "BRANCHES"
            ? pageBranches.every((row) => expandedBranchIds.has(row.branchId)) ? "Collapse page" : "Expand page details"
            : pageRows.every((row) => expandedEmployeeIds.has(row.employeeId)) ? "Collapse page" : "Expand page dates"}
        </button>}
      </div>

      {loading ? (
        <p className="py-8 text-center text-sm text-slate-500">Loading…</p>
      ) : result.failed ? (
        <p className="py-8 text-center text-sm text-rose-600">Could not load this report.</p>
      ) : displayCount === 0 ? (
        <p className="py-8 text-center text-sm text-slate-500">No overages found for these filters.</p>
      ) : (
        <>
          <div className="mt-4 overflow-x-auto rounded-xl border border-slate-100">
            {viewMode === "BRANCHES" ? (
              <table className="w-full min-w-[720px] text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <tr><th className="px-3 py-3">Branch</th><th className="px-3 py-3 text-right">Employees</th><th className="px-3 py-3 text-right">Days over</th><th className="px-3 py-3 text-right">Extra break</th><th className="px-3 py-3 text-right">Extra lunch</th><th className="px-3 py-3 text-right">Details</th></tr>
                </thead>
                <tbody>
                  {pageBranches.map((branch) => {
                    const expanded = expandedBranchIds.has(branch.branchId);
                    return <React.Fragment key={branch.branchId}>
                      <tr className="border-t border-slate-100 hover:bg-indigo-50/40">
                        <td className="px-3 py-3 font-medium text-slate-900">{branch.branchName}</td>
                        <td className="px-3 py-3 text-right tabular-nums">{branch.employees.length}</td>
                        <td className="px-3 py-3 text-right tabular-nums">{branch.days}</td>
                        <td className="px-3 py-3 text-right tabular-nums">{branch.extraBreakMinutes} min</td>
                        <td className="px-3 py-3 text-right tabular-nums">{branch.extraLunchMinutes} min</td>
                        <td className="px-3 py-3 text-right"><button type="button" onClick={() => setExpandedBranchIds((current) => { const next = new Set(current); expanded ? next.delete(branch.branchId) : next.add(branch.branchId); return next; })} aria-expanded={expanded} className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-50">{expanded ? "Hide" : "View employees"}<ChevronDown className={`h-3.5 w-3.5 transition-transform ${expanded ? "rotate-180" : ""}`} /></button></td>
                      </tr>
                      {expanded && <tr className="border-t border-indigo-100 bg-slate-50/70"><td colSpan={6} className="p-3 sm:p-4">
                        <p className="mb-3 text-xs font-semibold text-slate-700">{branch.branchName} · employee dates and pause times in {result.timezone}</p>
                        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
                          <table className="w-full min-w-[1120px] text-left text-xs">
                            <thead className="bg-slate-100 uppercase tracking-wide text-slate-500"><tr><th className="px-3 py-2.5">Employee</th><th className="px-3 py-2.5">Date</th><th className="px-3 py-2.5">Break taken / allowance + grace</th><th className="px-3 py-2.5 text-right">Extra break</th><th className="px-3 py-2.5">Lunch taken / allowance + grace</th><th className="px-3 py-2.5 text-right">Extra lunch</th><th className="px-3 py-2.5">Recorded event times</th></tr></thead>
                            <tbody className="divide-y divide-slate-100">{branch.overDays.map(({ employeeId, name, employeeCode, day }) => <tr key={`${branch.branchId}-${employeeId}-${day.date}`}>
                              <td className="whitespace-nowrap px-3 py-3 font-medium text-slate-800">{name} <span className="ml-1 text-slate-400">{employeeCode}</span></td>
                              <td className="whitespace-nowrap px-3 py-3 font-semibold text-slate-800">{formatDate(day.date)}</td>
                              <td className="whitespace-nowrap px-3 py-3 text-slate-700">{day.breakMinutes} / {day.breakAllowanceMinutes} + {day.breakGraceMinutes} min</td>
                              <td className="px-3 py-3 text-right font-semibold tabular-nums text-amber-700">{day.extraBreakMinutes} min</td>
                              <td className="whitespace-nowrap px-3 py-3 text-slate-700">{day.lunchMinutes} / {day.lunchAllowanceMinutes} + {day.lunchGraceMinutes} min</td>
                              <td className="px-3 py-3 text-right font-semibold tabular-nums text-amber-700">{day.extraLunchMinutes} min</td>
                              <td className="min-w-56 px-3 py-2 text-slate-600">{day.pauses.length ? <ul className="space-y-1">{day.pauses.map((pause, index) => <li key={`${pause.type}-${pause.startTime}-${index}`}><span className="font-semibold">{pause.type === "BREAK" ? "Break" : "Lunch"}:</span> {pauseLabel(pause)}</li>)}</ul> : <span className="text-slate-400">No pause timestamps recorded</span>}</td>
                            </tr>)}</tbody>
                          </table>
                        </div>
                      </td></tr>}
                    </React.Fragment>;
                  })}
                </tbody>
              </table>
            ) : (
            <table className="w-full min-w-[650px] text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr><th className="px-3 py-3">Employee</th><th className="px-3 py-3 text-right">Days over</th><th className="px-3 py-3 text-right">Extra break</th><th className="px-3 py-3 text-right">Extra lunch</th><th className="px-3 py-3 text-right">Details</th></tr>
              </thead>
              <tbody>
                {pageRows.map((row) => {
                  const expanded = expandedEmployeeIds.has(row.employeeId);
                  return <React.Fragment key={row.employeeId}>
                    <tr className="border-t border-slate-100 hover:bg-indigo-50/40">
                      <td className="px-3 py-3 font-medium text-slate-900">{row.name} <span className="ml-1 text-xs text-slate-400">{row.employeeCode}</span></td>
                      <td className="px-3 py-3 text-right tabular-nums">{row.days}</td>
                      <td className="px-3 py-3 text-right tabular-nums">{row.extraBreakMinutes} min</td>
                      <td className="px-3 py-3 text-right tabular-nums">{row.extraLunchMinutes} min</td>
                      <td className="px-3 py-3 text-right"><button type="button" onClick={() => setExpandedEmployeeIds((current) => { const next = new Set(current); expanded ? next.delete(row.employeeId) : next.add(row.employeeId); return next; })} aria-expanded={expanded} className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-50">{expanded ? "Hide" : "View dates"}<ChevronDown className={`h-3.5 w-3.5 transition-transform ${expanded ? "rotate-180" : ""}`} /></button></td>
                    </tr>
                    {expanded && <tr className="border-t border-indigo-100 bg-slate-50/70"><td colSpan={5} className="p-3 sm:p-4">
                      <p className="mb-3 text-xs font-semibold text-slate-700">Chargeable over allowance and grace by date · times shown in {result.timezone}</p>
                      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
                        <table className="w-full min-w-[930px] text-left text-xs">
                          <thead className="bg-slate-100 uppercase tracking-wide text-slate-500"><tr><th className="px-3 py-2.5">Date</th><th className="px-3 py-2.5">Branch</th><th className="px-3 py-2.5">Break taken / allowance + grace</th><th className="px-3 py-2.5 text-right">Extra break</th><th className="px-3 py-2.5">Lunch taken / allowance + grace</th><th className="px-3 py-2.5 text-right">Extra lunch</th><th className="px-3 py-2.5">Recorded event times</th></tr></thead>
                          <tbody className="divide-y divide-slate-100">{row.overDays.map((day) => <tr key={`${row.employeeId}-${day.date}-${day.branchId || "none"}`}>
                            <td className="whitespace-nowrap px-3 py-3 font-semibold text-slate-800">{formatDate(day.date)}</td>
                            <td className="px-3 py-3 text-slate-600">{day.branchName}</td>
                            <td className="whitespace-nowrap px-3 py-3 text-slate-700">{day.breakMinutes} / {day.breakAllowanceMinutes} + {day.breakGraceMinutes} min</td>
                            <td className="px-3 py-3 text-right font-semibold tabular-nums text-amber-700">{day.extraBreakMinutes} min</td>
                            <td className="whitespace-nowrap px-3 py-3 text-slate-700">{day.lunchMinutes} / {day.lunchAllowanceMinutes} + {day.lunchGraceMinutes} min</td>
                            <td className="px-3 py-3 text-right font-semibold tabular-nums text-amber-700">{day.extraLunchMinutes} min</td>
                            <td className="min-w-56 px-3 py-2 text-slate-600">{day.pauses.length ? <ul className="space-y-1">{day.pauses.map((pause, index) => <li key={`${pause.type}-${pause.startTime}-${index}`}><span className="font-semibold">{pause.type === "BREAK" ? "Break" : "Lunch"}:</span> {pauseLabel(pause)}</li>)}</ul> : <span className="text-slate-400">No pause timestamps recorded</span>}</td>
                          </tr>)}</tbody>
                        </table>
                      </div>
                    </td></tr>}
                  </React.Fragment>;
                })}
              </tbody>
            </table>
            )}
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <span>Showing {firstDisplayRow}–{lastRow} of {displayCount} {viewMode === "BRANCHES" ? "branches" : "employees"} · {PAGE_SIZE} per page</span>
            <div className="flex items-center gap-2"><button type="button" disabled={safePage <= 1} onClick={() => setPage((current) => Math.max(1, current - 1))} className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2.5 font-semibold text-slate-700 disabled:cursor-not-allowed disabled:opacity-40"><ChevronLeft className="h-4 w-4" />Previous</button><span>Page {safePage} of {pageCount}</span><button type="button" disabled={safePage >= pageCount} onClick={() => setPage((current) => Math.min(pageCount, current + 1))} className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2.5 font-semibold text-slate-700 disabled:cursor-not-allowed disabled:opacity-40">Next<ChevronRight className="h-4 w-4" /></button></div>
          </div>
        </>
      )}
    </section>
  );
}
