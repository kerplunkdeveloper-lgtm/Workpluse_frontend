"use client";

import { useEffect, useState } from "react";
import { attendanceApi } from "@/lib/api";
import { formatDurationMinutes, formatTime, unwrapList } from "@/lib/utils";
import { localDateKey, recordDateKey, statusMeta, workedMinutes } from "@/components/attendance/attendanceUtils";
import type { Attendance } from "@/types";

type Day = { row: Attendance; key: string; label: string; status: string };

const ORDER = ["Present", "Late", "WFH", "Half day", "Short hours", "Absent", "CL", "LOP", "Leave", "Week off", "Holiday", "Not punched out"];
const NAMES: Record<string, string> = { PRESENT: "Present", LATE: "Late", WORK_FROM_HOME: "WFH", HALF_DAY: "Half day", SHORT_HOURS: "Short hours", ABSENT: "Absent", WEEK_OFF: "Week off", HOLIDAY: "Holiday", ON_LEAVE: "Leave" };
const ATTENDED = ["Present", "Late", "WFH", "Short hours"];

const toDay = (row: Attendance): Day => {
  const key = recordDateKey(row);
  if (row.checkIn && !row.checkOut) {
    // Today's open shift is still running, not a missed punch-out.
    const running = key === localDateKey(new Date());
    return { row, key, label: running ? "Present" : "Not punched out", status: running ? "PRESENT" : "PUNCH_OUT" };
  }
  if (row.status === "ON_LEAVE" && row.leaveType) {
    const code = String(row.leaveType.code || "").toUpperCase();
    return { row, key, label: row.leaveType.isPaid === false && code === "LWP" ? "LOP" : code || "Leave", status: "ON_LEAVE" };
  }
  return { row, key, label: NAMES[row.status] || statusMeta(row.status).label, status: row.status };
};

/** Month options, newest first, for the last year. */
const months = () => Array.from({ length: 12 }, (_, index) => {
  const date = new Date(new Date().getFullYear(), new Date().getMonth() - index, 1);
  return { value: localDateKey(date).slice(0, 7), label: date.toLocaleDateString("en-IN", { month: "long", year: "numeric" }) };
});

const rangeOf = (month: string) => {
  const today = localDateKey(new Date());
  const [year, number] = month.split("-").map(Number);
  const last = localDateKey(new Date(year, number, 0));
  return { from: `${month}-01`, to: last < today ? last : today };
};

export default function EmployeeAttendanceAnalysis({ employeeId }: { employeeId: string }) {
  const [options] = useState(months);
  const [month, setMonth] = useState(options[0].value);
  const [filter, setFilter] = useState<string | null>(null);
  const [result, setResult] = useState<{ request: string; days: Day[]; error: boolean } | null>(null);
  const request = `${employeeId}:${month}`;

  useEffect(() => {
    let active = true;
    attendanceApi
      .getHistory({ employeeId, ...rangeOf(month), page: 1, limit: 500 })
      .then((response) => { if (active) setResult({ request, days: unwrapList<Attendance>(response).map(toDay).sort((a, b) => b.key.localeCompare(a.key)), error: false }); })
      .catch(() => { if (active) setResult({ request, days: [], error: true }); });
    return () => { active = false; };
  }, [employeeId, month, request]);

  const loading = result?.request !== request;
  const days = loading ? [] : result.days;
  const count = (label: string) => days.filter((day) => day.label === label).length;
  const labels = [...new Set(days.map((day) => day.label))].sort((a, b) => (ORDER.indexOf(a) + 1 || 99) - (ORDER.indexOf(b) + 1 || 99));
  const visible = filter ? days.filter((day) => day.label === filter) : days;

  const workingDays = days.filter((day) => !["Week off", "Holiday"].includes(day.label)).length;
  const attendedDays = days.filter((day) => ATTENDED.includes(day.label)).length + count("Half day") / 2;
  const worked = days.reduce((total, day) => total + workedMinutes(day.row), 0);
  const late = days.reduce((total, day) => total + Number(day.row.lateMinutes || 0), 0);
  const overtime = days.reduce((total, day) => total + Number(day.row.overtimeMinutes || 0), 0);
  const { from, to } = rangeOf(month);
  const blank = loading ? 0 : Math.max(0, Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + (to === localDateKey(new Date()) ? 0 : 1) - new Set(days.map((day) => day.key).filter((key) => key !== localDateKey(new Date()))).size);

  return (
    <div className="border-t border-indigo-100 bg-white px-4 py-4 sm:px-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h4 className="text-sm font-extrabold text-slate-900">Attendance analysis</h4>
        <select aria-label="Attendance month" value={month} onChange={(event) => { setMonth(event.target.value); setFilter(null); }} className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 outline-none focus:border-indigo-400">
          {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
      </div>

      {loading ? <div className="skeleton-shimmer mt-4 h-40 rounded-xl" aria-label="Loading attendance" /> : result.error ? <p role="alert" className="py-8 text-center text-sm font-medium text-rose-700">Attendance could not be loaded.</p> : days.length === 0 ? <p className="py-8 text-center text-sm text-slate-500">No attendance records for this month. Absent days need a shift assigned to this employee.</p> : <>
        <dl className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[
            ["Attendance", workingDays ? `${Math.round((attendedDays / workingDays) * 100)}%` : "—", `${attendedDays} of ${workingDays} working days`],
            ["Worked", formatDurationMinutes(worked), "Total for the month"],
            ["Late by", formatDurationMinutes(late), "Total for the month"],
            ["Overtime", formatDurationMinutes(overtime), "On attendance records"],
          ].map(([title, value, hint]) => (
            <div key={title} className="rounded-xl border border-slate-200 p-3">
              <dt className="text-[11px] font-semibold text-slate-500">{title}</dt>
              <dd className="mt-1 text-xl font-bold text-slate-950">{value}</dd>
              <dd className="text-[11px] text-slate-500">{hint}</dd>
            </div>
          ))}
        </dl>

        <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Filter days by status">
          {[null, ...labels].map((label) => {
            const selected = filter === label;
            const status = days.find((day) => day.label === label)?.status;
            return (
              <button key={label ?? "all"} type="button" aria-pressed={selected} onClick={() => setFilter(label)} className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ring-1 transition ${selected ? "bg-slate-900 text-white ring-slate-900" : "text-slate-700 ring-slate-200 hover:bg-slate-50"}`}>
                {label && <span className={`h-1.5 w-1.5 rounded-full ${statusMeta(status).dot}`} />}
                {label ?? "All days"} <strong>{label ? count(label) : days.length}</strong>
              </button>
            );
          })}
        </div>

        {blank > 0 && <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">{blank} day{blank === 1 ? " has" : "s have"} no record and {blank === 1 ? "is" : "are"} not counted. Check that this employee has a shift and joining date.</p>}

        <div tabIndex={0} role="region" aria-label="Day by day attendance" className="mt-3 max-h-80 overflow-auto rounded-xl border border-slate-200">
          <table className="w-full min-w-[520px] text-left text-xs">
            <thead className="sticky top-0 bg-slate-50 text-slate-500"><tr>{["Date", "Status", "Punch in", "Punch out", "Worked"].map((heading) => <th key={heading} className="px-3 py-2.5 font-semibold">{heading}</th>)}</tr></thead>
            <tbody className="divide-y divide-slate-100">
              {visible.map(({ row, key, label, status }) => (
                <tr key={row.id}>
                  <td className="px-3 py-2 font-semibold text-slate-800">{new Date(`${key}T00:00:00`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" })}</td>
                  <td className="px-3 py-2"><span className={`inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 font-semibold ring-1 ${statusMeta(status).badge}`}><span className={`h-1.5 w-1.5 rounded-full ${statusMeta(status).dot}`} />{label}</span></td>
                  <td className="px-3 py-2 text-slate-600">{row.checkIn ? formatTime(row.checkIn) : "—"}</td>
                  <td className="px-3 py-2 text-slate-600">{row.checkOut ? formatTime(row.checkOut) : "—"}</td>
                  <td className="px-3 py-2 text-slate-600">{row.checkIn && row.checkOut ? formatDurationMinutes(workedMinutes(row)) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </>}
    </div>
  );
}
