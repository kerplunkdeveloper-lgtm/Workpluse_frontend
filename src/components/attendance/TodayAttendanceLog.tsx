"use client";

import Link from "next/link";
import { Activity, ArrowDownRight, ArrowUpRight, CalendarDays, CheckCircle2, Clock3, Timer } from "lucide-react";
import type { Attendance } from "@/types";
import { formatDurationMinutes, formatTime, INDIA_TIME_ZONE } from "@/lib/utils";
import PunchMethodBadge from "./PunchMethodBadge";

type LogEvent = { id: string; type: string; timestamp: string; method?: string | null };

const eventLabel = (type: string) => ({
  CHECK_IN: "Shift started",
  CHECK_OUT: "Shift completed",
  BREAK_START: "Break started",
  BREAK_END: "Break ended",
  LUNCH_START: "Lunch started",
  LUNCH_END: "Lunch ended",
  PAUSE_START: "Shift paused",
  PAUSE_END: "Shift resumed",
}[type] || type.replaceAll("_", " ").toLowerCase());

export default function TodayAttendanceLog({ attendance }: { attendance?: Partial<Attendance> | null }) {
  const requests = attendance?.overtimeRequests || [];
  const request = requests.find((item) => item.status === "APPROVED") || requests[0];
  const events: LogEvent[] = [...(attendance?.events || [])]
    .filter((event) => ["CHECK_IN", "CHECK_OUT", "BREAK_START", "BREAK_END", "LUNCH_START", "LUNCH_END", "PAUSE_START", "PAUSE_END"].includes(event.type))
    .map((event) => ({ id: event.id, type: event.type, timestamp: event.timestamp, method: event.method }));

  if (!events.some((event) => event.type === "CHECK_IN") && attendance?.checkIn) {
    events.push({ id: "shift-check-in", type: "CHECK_IN", timestamp: attendance.checkIn });
  }
  if (!events.some((event) => event.type === "CHECK_OUT") && attendance?.checkOut) {
    events.push({ id: "shift-check-out", type: "CHECK_OUT", timestamp: attendance.checkOut });
  }
  if (request?.otCheckIn) events.push({ id: `${request.id}-ot-in`, type: "OT_CHECK_IN", timestamp: request.otCheckIn });
  if (request?.otCheckOut) events.push({ id: `${request.id}-ot-out`, type: "OT_CHECK_OUT", timestamp: request.otCheckOut });
  events.sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());

  const approvedLimit = Number(request?.approvedMinutes ?? request?.requestedMinutes ?? 0);
  const actualOtMinutes = request?.status === "APPROVED" && request.otCheckIn && request.otCheckOut
    ? Math.min(
        Math.max(0, Math.floor((new Date(request.otCheckOut).getTime() - new Date(request.otCheckIn).getTime()) / 60000)),
        Math.max(0, approvedLimit),
      )
    : 0;
  const legacyApprovedMinutes = request?.status === "APPROVED" && !request.plannedStartTime
    ? approvedLimit
    : 0;
  const today = new Date().toLocaleDateString("en-IN", {
    weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: INDIA_TIME_ZONE,
  });
  const dayStatus = attendance?.checkOut ? "Shift complete" : attendance?.checkIn ? "Shift in progress" : "No punches yet";

  return (
    <section className="overflow-hidden rounded-[26px] border border-slate-200/80 bg-white shadow-[0_24px_70px_-48px_rgba(30,41,59,.38)]" aria-labelledby="today-attendance-log-title">
      <div className="relative isolate overflow-hidden border-b border-slate-100 bg-gradient-to-r from-white via-indigo-50/50 to-violet-50/70 px-5 py-5 sm:px-7 sm:py-6">
        <div aria-hidden="true" className="absolute -right-10 -top-20 -z-10 h-48 w-48 rounded-full bg-indigo-300/20 blur-3xl" />
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3.5">
            <span className="mt-0.5 grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-slate-950 text-indigo-200 shadow-lg shadow-indigo-950/15">
              <Activity className="h-5 w-5" />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 id="today-attendance-log-title" className="text-lg font-semibold tracking-tight text-slate-950">Today’s attendance log</h2>
                <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-bold ${attendance?.checkOut ? "bg-emerald-100 text-emerald-800" : attendance?.checkIn ? "bg-indigo-100 text-indigo-800" : "bg-slate-100 text-slate-600"}`}>
                  <span className={`h-1.5 w-1.5 rounded-full ${attendance?.checkOut ? "bg-emerald-500" : attendance?.checkIn ? "bg-indigo-500" : "bg-slate-400"}`} />
                  {dayStatus}
                </span>
              </div>
              <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-500"><CalendarDays className="h-3.5 w-3.5" />{today}</p>
            </div>
          </div>
          <Link href="/attendance#attendance-history" className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-white px-3.5 text-xs font-semibold text-slate-700 ring-1 ring-slate-200 transition hover:bg-slate-50 hover:text-indigo-700 hover:ring-indigo-200">
            View full history <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>

      <div className="grid gap-5 p-5 sm:p-7 lg:grid-cols-[minmax(0,1fr)_280px] lg:gap-8">
        <div>
          <p className="mb-4 text-[10px] font-bold uppercase tracking-[.16em] text-slate-400">Punch timeline</p>
          {events.length ? (
            <ol className="relative space-y-0 before:absolute before:bottom-5 before:left-[15px] before:top-5 before:w-px before:bg-slate-200">
              {events.map((event, index) => {
                const isOvertime = event.type.startsWith("OT_");
                const isPunchIn = event.type === "CHECK_IN" || event.type === "OT_CHECK_IN";
                const Icon = isOvertime ? Timer : isPunchIn ? ArrowDownRight : ArrowUpRight;
                const title = event.type === "OT_CHECK_IN" ? "Overtime punch-in"
                  : event.type === "OT_CHECK_OUT" ? "Overtime punch-out"
                    : eventLabel(event.type);
                return (
                  <li key={event.id} className={`relative flex items-center gap-3.5 ${index < events.length - 1 ? "pb-4" : ""}`}>
                    <span className={`z-10 grid h-8 w-8 shrink-0 place-items-center rounded-full ring-4 ring-white ${isOvertime ? "bg-violet-100 text-violet-700" : event.type === "CHECK_OUT" ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>
                      <Icon className="h-3.5 w-3.5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-slate-800">{title}</p>
                      {event.method && <div className="mt-1"><PunchMethodBadge method={event.method} /></div>}
                      {isOvertime && request?.plannedStartTime && <p className="mt-0.5 text-[11px] text-slate-500">Approved OT session</p>}
                    </div>
                    <time className="shrink-0 rounded-lg bg-slate-50 px-2.5 py-1.5 text-xs font-bold tabular-nums text-slate-700 ring-1 ring-slate-100">{formatTime(event.timestamp)}</time>
                  </li>
                );
              })}
            </ol>
          ) : (
            <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-6 text-center">
              <Clock3 className="mx-auto h-5 w-5 text-slate-400" />
              <p className="mt-2 text-sm font-semibold text-slate-700">Your punch activity will appear here</p>
              <p className="mt-1 text-xs text-slate-500">Shift and approved OT events stay together on this dashboard.</p>
            </div>
          )}
        </div>

        <aside className="grid grid-cols-2 gap-3 lg:grid-cols-1 lg:content-start">
          <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-4">
            <p className="text-[10px] font-bold uppercase tracking-[.14em] text-slate-500">Regular shift</p>
            <div className="mt-3 flex items-end justify-between gap-2">
              <div><p className="text-[11px] text-slate-500">In</p><p className="mt-0.5 text-sm font-bold tabular-nums text-slate-900">{attendance?.checkIn ? formatTime(attendance.checkIn) : "—"}</p></div>
              <div className="text-right"><p className="text-[11px] text-slate-500">Out</p><p className="mt-0.5 text-sm font-bold tabular-nums text-slate-900">{attendance?.checkOut ? formatTime(attendance.checkOut) : "—"}</p></div>
            </div>
          </div>
          <div className={`rounded-2xl border p-4 ${request?.status === "APPROVED" ? "border-violet-200 bg-gradient-to-br from-violet-50 to-indigo-50" : request?.status === "PENDING" ? "border-amber-200 bg-amber-50/70" : "border-slate-200 bg-slate-50/80"}`}>
            <div className="flex items-center justify-between gap-2">
              <p className="text-[10px] font-bold uppercase tracking-[.14em] text-slate-500">Overtime</p>
              {request?.status === "APPROVED" && <CheckCircle2 className="h-4 w-4 text-violet-600" />}
            </div>
            {request?.status === "APPROVED" && request.otCheckIn ? (
              <><p className="mt-2 text-xl font-bold tracking-tight text-violet-900">{formatDurationMinutes(actualOtMinutes)}</p><p className="mt-1 text-[11px] font-medium text-violet-700">{request.otCheckOut ? "Actual OT · approved" : "OT in progress · 0 credited until punch-out"}</p></>
            ) : request?.status === "APPROVED" && request.plannedStartTime ? (
              <><p className="mt-2 text-xl font-bold tracking-tight text-violet-900">{formatDurationMinutes(0)}</p><p className="mt-1 text-[11px] text-violet-700">Approved · not started · 0 credited</p></>
            ) : request?.status === "APPROVED" ? (
              <><p className="mt-2 text-xl font-bold tracking-tight text-violet-900">{formatDurationMinutes(legacyApprovedMinutes)}</p><p className="mt-1 text-[11px] font-medium text-violet-700">Actual OT · approved</p></>
            ) : request?.status === "PENDING" ? (
              <><p className="mt-2 text-sm font-bold text-amber-900">Awaiting HR</p><p className="mt-1 text-[11px] text-amber-800">{formatDurationMinutes(Number(request.requestedMinutes || 0))} requested · not credited</p></>
            ) : (
              <><p className="mt-2 text-sm font-semibold text-slate-700">No OT request</p><p className="mt-1 text-[11px] text-slate-500">Approved OT will be listed here.</p></>
            )}
          </div>
        </aside>
      </div>
    </section>
  );
}
