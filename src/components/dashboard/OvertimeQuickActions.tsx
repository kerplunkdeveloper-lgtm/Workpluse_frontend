"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { RefreshCw, Timer } from "lucide-react";
import { toast } from "sonner";
import { useAttendance } from "@/context/AttendanceContext";
import { overtimeApi } from "@/lib/api";
import { formatTime, INDIA_TIME_ZONE } from "@/lib/utils";
import { formatHm } from "@/components/attendance/attendanceUtils";

const parseClockMinutes = (value?: string | null) => {
  const match = /^(\d{1,2}):(\d{2})/.exec(String(value || "").trim());
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  return hour < 24 && minute < 60 ? hour * 60 + minute : null;
};

const indiaMinutesNow = (now: number) => {
  const clock = new Intl.DateTimeFormat("en-GB", {
    timeZone: INDIA_TIME_ZONE,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(now));
  const [hour, minute] = clock.split(":").map(Number);
  return hour * 60 + minute;
};

/**
 * Overtime controls for the dashboard punch card. Mirrors the attendance page:
 * once the shift is closed, an employee can start an approved overtime
 * session, end a running one, see a pending request, or open the request form.
 * Renders nothing until the day's shift has ended.
 */
export default function OvertimeQuickActions() {
  const { todayStatus, refreshStatus, isActionLoading } = useAttendance();
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 15000);
    return () => window.clearInterval(id);
  }, []);

  const attendance: any = todayStatus?.attendance;
  const hasCheckedOut = Boolean(todayStatus?.hasCheckedOut || attendance?.checkOut);
  if (!hasCheckedOut) return null;

  const requests: any[] = attendance?.overtimeRequests || [];
  const active = requests.find((r) => r.status === "APPROVED" && r.otCheckIn && !r.otCheckOut) || null;
  const approved = requests.find((r) => r.status === "APPROVED" && !r.otCheckIn && !r.otCheckOut) || null;
  const pending = requests.find((r) => r.status === "PENDING" && r.plannedStartTime) || null;
  const shift: any = todayStatus?.shift;

  const run = async (task: () => Promise<any>, okMessage: string, failMessage: string) => {
    setBusy(true);
    try {
      const result = await task();
      if (result?.success) {
        toast.success(okMessage);
        await refreshStatus();
      } else {
        toast.error(result?.message || failMessage);
      }
    } catch (error: any) {
      toast.error(error?.response?.data?.message || error?.message || failMessage);
    } finally {
      setBusy(false);
    }
  };

  const baseButton =
    "flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl px-4 py-3 text-sm font-semibold transition disabled:cursor-not-allowed";

  if (active) {
    const elapsed = active.otCheckIn ? Math.max(0, (now - new Date(active.otCheckIn).getTime()) / 60000) : 0;
    return (
      <div className="space-y-2 rounded-2xl bg-indigo-400/10 p-3 ring-1 ring-indigo-300/25" aria-live="polite">
        <p className="flex items-center justify-between gap-2 text-xs font-semibold text-indigo-100">
          <span className="inline-flex items-center gap-2">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-indigo-300" />
            Overtime running
          </span>
          <span className="tabular-nums text-indigo-200">{formatHm(elapsed)}</span>
        </p>
        <button
          type="button"
          onClick={() => void run(() => overtimeApi.end(active.id), "Overtime ended and sent for approval.", "Could not end overtime")}
          disabled={busy || isActionLoading}
          className={`${baseButton} bg-white/10 text-white ring-1 ring-white/20 hover:bg-white/15 disabled:opacity-50`}
        >
          {busy ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Timer className="h-4 w-4" />}
          End overtime
        </button>
      </div>
    );
  }

  if (approved) {
    const startMinutes = parseClockMinutes(approved.plannedStartTime);
    const endMinutes = parseClockMinutes(approved.plannedEndTime);
    const current = indiaMinutesNow(now);
    const expired = endMinutes !== null && current >= endMinutes;
    const available = startMinutes !== null && current >= startMinutes && !expired;
    return (
      <div className="space-y-2">
        <button
          type="button"
          onClick={() => void run(() => overtimeApi.start(), "Approved overtime started.", "Could not start overtime")}
          disabled={busy || isActionLoading || !available}
          className={`${baseButton} bg-gradient-to-r from-indigo-500 to-indigo-600 text-white shadow-lg shadow-indigo-600/25 hover:from-indigo-400 hover:to-indigo-500 disabled:opacity-60 disabled:shadow-none`}
        >
          {busy ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Timer className="h-4 w-4" />}
          {available ? "Start overtime" : expired ? "OT window ended" : `Overtime opens at ${formatTime(approved.plannedStartTime)} IST`}
        </button>
        {!available && !expired && (
          <p className="text-center text-[11px] text-slate-400">Approved · the button unlocks at the start time.</p>
        )}
      </div>
    );
  }

  if (pending) {
    return (
      <p
        className="flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-amber-300/10 px-4 py-3 text-center text-xs font-semibold text-amber-100 ring-1 ring-amber-200/20"
        role="status"
      >
        <Timer className="h-4 w-4 shrink-0 text-amber-300" />
        OT request · Awaiting HR approval
      </p>
    );
  }

  const endMinutes = parseClockMinutes(shift?.endTime);
  const eligibleStart =
    shift?.overtimeStartTime ||
    (endMinutes !== null
      ? (() => {
          const m = (endMinutes + 60) % 1440;
          return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
        })()
      : "");
  if (!eligibleStart || shift?.flexiblePunching) return null;

  return (
    <Link
      href="/overtime"
      className={`${baseButton} bg-white/10 text-slate-100 ring-1 ring-white/15 hover:bg-white/15`}
    >
      <Timer className="h-4 w-4 text-indigo-300" />
      Request overtime
      <span className="text-[11px] font-medium text-slate-400">from {formatTime(eligibleStart)}</span>
    </Link>
  );
}
