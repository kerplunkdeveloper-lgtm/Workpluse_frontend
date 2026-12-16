"use client";
import SubmitButton from "@/components/ui/SubmitButton";

import React, { useState, useEffect } from "react";
import { attendanceApi, compOffApi, dayOffWorkApi, overtimeApi } from "@/lib/api";
import { formatDate, formatDurationMinutes, formatTime, todayLocalKey, unwrapList, unwrapItem } from "@/lib/utils";
import { Layers, Clock, Plus, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import { confetti } from "@/lib/confetti";
import DatePicker from "@/components/ui/DatePicker";
import Modal from "@/components/ui/Modal";
import OvertimeAllocationPanel from "@/components/overtime/OvertimeAllocationPanel";
import TeamOvertimePanel from "@/components/overtime/TeamOvertimePanel";
import { useAuth } from "@/context/AuthContext";

type ShiftSnapshot = {
  flexiblePunching?: boolean;
  overtimeStartTime?: string | null;
  endTime?: string | null;
  name?: string | null;
};

type ShiftAvailabilityStatus = {
  employee?: { flexiblePunching?: boolean; shift?: ShiftSnapshot | null };
  attendance?: { checkIn?: string | Date | null; checkOut?: string | Date | null; shift?: ShiftSnapshot | null };
};

const monthStartLocalKey = () => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-01`;
};

export default function OvertimeAndCompOffView() {
  const { role } = useAuth();
  const canManageTeamOvertime = ["SUPER_ADMIN", "COMPANY_ADMIN", "MANAGER", "HR"].includes(String(role));
  const [balance, setBalance] = useState<number>(0);
  const [history, setHistory] = useState<any[]>([]);
  const [myOvertimes, setMyOvertimes] = useState<any[]>([]);
  const [dayOffRequests, setDayOffRequests] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [overtimeLoadError, setOvertimeLoadError] = useState("");
  const [allocationRefreshKey, setAllocationRefreshKey] = useState(0);

  // Redeem modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [overtimeModalOpen, setOvertimeModalOpen] = useState(false);
  const [dayOffModalOpen, setDayOffModalOpen] = useState(false);
  const [dayOffDate, setDayOffDate] = useState("");
  const [dayOffReasonType, setDayOffReasonType] = useState("SHOOT");
  const [dayOffNote, setDayOffNote] = useState("");
  const [requestedDate, setRequestedDate] = useState("");
  const [overtimeDate, setOvertimeDate] = useState("");
  const [overtimeStartTime, setOvertimeStartTime] = useState("");
  const [overtimeEndTime, setOvertimeEndTime] = useState("");
  const [overtimeReason, setOvertimeReason] = useState("");
  const [eligibleOtStartTime, setEligibleOtStartTime] = useState("");
  const [assignedShiftName, setAssignedShiftName] = useState("");
  const [activeShiftRequestAvailable, setActiveShiftRequestAvailable] = useState(false);
  const [flexibleShiftRunning, setFlexibleShiftRunning] = useState(false);
  const [activeShiftRequestMode, setActiveShiftRequestMode] = useState(false);
  const [days, setDays] = useState(1);
  const [reason, setReason] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  // Planned OT counts only after a completed punch session. Approval sets the
  // cap; it does not turn an unworked planned hour into actual overtime.
  const overtimeMinutes = (request: any) => {
    if (request.status !== "APPROVED") return 0;
    const limit = Number(request.approvedMinutes ?? request.requestedMinutes ?? 0);
    if (String(request.reason || "").startsWith("Manager adjustment:")) {
      return limit > 0 ? limit : Number(request.requestedMinutes || 0);
    }
    if (/^(SHIFT_PUNCH_OT:|FLEXIBLE_SHIFT_OT:)/.test(String(request.reason || ""))) {
      return String(request.reviewNote || "").startsWith("Punch-out verified") ? limit : 0;
    }
    if (!request.plannedStartTime) return limit;
    if (!request.otCheckIn || !request.otCheckOut) return 0;
    const actual = Math.max(0, Math.floor((new Date(request.otCheckOut).getTime() - new Date(request.otCheckIn).getTime()) / 60000));
    return Math.min(actual, limit || actual);
  };
  const approvedOvertimeMinutes = myOvertimes.reduce((total, request) => total + overtimeMinutes(request), 0);
  const overtimeLabel = (minutes: number) => formatDurationMinutes(minutes);
  const compOffUnavailable = loading || balance <= 0;
  const compOffTooltip = loading
    ? "Checking your comp-off balance..."
    : "Redeem becomes available after you earn an approved comp-off credit.";

  const addClockMinutes = (time: string, amount: number) => {
    const [hours, minutes] = String(time || "").split(":").map(Number);
    if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return "";
    const total = (hours * 60 + minutes + amount) % 1440;
    return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
  };

  const applyShiftAvailability = (status: ShiftAvailabilityStatus | null) => {
    const shift = status?.employee?.shift || status?.attendance?.shift;
    const activeShift = Boolean(status?.attendance?.checkIn && !status?.attendance?.checkOut);
    const flexibleShift = Boolean(status?.employee?.flexiblePunching || shift?.flexiblePunching);
    setFlexibleShiftRunning(activeShift && flexibleShift);
    const start = flexibleShift ? "" : (shift?.overtimeStartTime || (shift?.endTime ? addClockMinutes(shift.endTime, 60) : ""));
    setActiveShiftRequestAvailable(activeShift && (flexibleShift || Boolean(start)));
    setEligibleOtStartTime(start);
    setAssignedShiftName(shift?.name || "");
  };

  const refreshShiftAvailability = async () => {
    try {
      const response = await attendanceApi.getTodayStatus();
      applyShiftAvailability(unwrapItem<ShiftAvailabilityStatus>(response) || response as ShiftAvailabilityStatus);
    } catch (error) {
      console.error("Failed to refresh overtime shift availability:", error);
    }
  };

  const loadData = async () => {
    setLoading(true);
    try {
      const [balRes, histRes, otRes, statusRes, dayOffRes] = await Promise.allSettled([
        compOffApi.getBalance(),
        compOffApi.getHistory(),
        overtimeApi.getMy(),
        attendanceApi.getTodayStatus(),
        dayOffWorkApi.getMine(),
      ]);

      if (balRes.status === "fulfilled" && balRes.value) {
        const bal = unwrapItem<any>(balRes.value) || balRes.value;
        setBalance(Number(bal.availableDays ?? bal.balanceDays ?? bal.balance ?? 0));
      }
      if (histRes.status === "fulfilled") {
        setHistory(unwrapList(histRes.value));
      }
      if (otRes.status === "fulfilled") {
        setOvertimeLoadError("");
        setMyOvertimes(unwrapList(otRes.value).map((request: any) => ({
          ...request,
          plannedStartTime: request.plannedStartTime ? formatTime(request.plannedStartTime) : request.plannedStartTime,
          plannedEndTime: request.plannedEndTime ? formatTime(request.plannedEndTime) : request.plannedEndTime,
        })));
      } else {
        const message = otRes.reason?.response?.data?.message || otRes.reason?.message || "Could not load overtime requests";
        setOvertimeLoadError(message);
        console.error("Failed to load overtime requests:", otRes.reason);
      }
      if (statusRes.status === "fulfilled") {
        const status = unwrapItem<ShiftAvailabilityStatus>(statusRes.value) || statusRes.value as ShiftAvailabilityStatus;
        applyShiftAvailability(status);
      }
      if (dayOffRes.status === "fulfilled") {
        setDayOffRequests(unwrapList(dayOffRes.value));
      }
    } catch (err) {
      console.error("Failed to load comp-off and overtime:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    const handleAvailabilityRefresh = () => {
      if (document.visibilityState === "visible") {
        void loadData();
        void refreshShiftAvailability();
        setAllocationRefreshKey((value) => value + 1);
      }
    };
    const interval = window.setInterval(refreshShiftAvailability, 30_000);
    window.addEventListener("focus", handleAvailabilityRefresh);
    document.addEventListener("visibilitychange", handleAvailabilityRefresh);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", handleAvailabilityRefresh);
      document.removeEventListener("visibilitychange", handleAvailabilityRefresh);
    };
  }, []);

  const handleRedeem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!requestedDate) {
      toast.error("Please pick a date to redeem comp-off");
      return;
    }
    const requestedDays = Number(days);
    if (!Number.isFinite(requestedDays) || requestedDays <= 0) {
      toast.error("Choose at least 1 comp-off day");
      return;
    }
    if (requestedDays > balance) {
      toast.error(`You can claim up to ${balance} available comp-off day${balance === 1 ? "" : "s"}.`);
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await compOffApi.redeem({
        requestedDate,
        days: requestedDays,
        reason,
      });

      if (res?.success) {
        toast.success("Comp-off redemption submitted for manager review!");
        confetti({ particleCount: 50, spread: 60 });
        setModalOpen(false);
        setRequestedDate("");
        setDays(1);
        setReason("");
        await loadData();
      } else {
        toast.error(res?.message || "Failed to redeem comp-off");
      }
    } catch (err: any) {
      const message = err?.response?.data?.message || err?.response?.data?.error || err?.message || "Failed to redeem comp-off";
      toast.error(message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRequestOvertime = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!overtimeDate) {
      toast.error("Please select the overtime date");
      return;
    }
    if (!activeShiftRequestMode && !eligibleOtStartTime) {
      toast.error("Your shift OT start time is not configured. Please contact HR or your admin.");
      return;
    }
    if (!activeShiftRequestMode && overtimeStartTime !== eligibleOtStartTime) {
      toast.error(`OT can only be requested from ${formatTime(eligibleOtStartTime)} for your assigned shift.`);
      return;
    }
    if ((!activeShiftRequestMode && !overtimeStartTime) || !overtimeEndTime) {
      toast.error(activeShiftRequestMode ? "Select your expected punch-out time" : "Select both overtime start and end time");
      return;
    }

    if (!activeShiftRequestMode) {
      const [startHour, startMinute] = overtimeStartTime.split(":").map(Number);
      const [endHour, endMinute] = overtimeEndTime.split(":").map(Number);
      const durationMinutes = endHour * 60 + endMinute - (startHour * 60 + startMinute);
      if (!Number.isFinite(durationMinutes) || durationMinutes <= 0) {
        toast.error("OT end time must be after the start time");
        return;
      }
    }

    setIsSubmitting(true);
    try {
      const res = await overtimeApi.request({
        date: overtimeDate,
        ...(activeShiftRequestMode ? { activeShiftRequest: true } : { startTime: overtimeStartTime }),
        endTime: overtimeEndTime,
        reason: overtimeReason.trim(),
      });

      if (res?.success) {
        toast.success(activeShiftRequestMode ? "Request saved; punch-out will verify your OT time" : "Overtime request sent for approval");
        setOvertimeModalOpen(false);
        setOvertimeDate("");
        setOvertimeStartTime("");
        setOvertimeEndTime("");
        setOvertimeReason("");
        await loadData();
      } else {
        toast.error(res?.message || "Failed to submit overtime request");
      }
    } catch (err: any) {
      toast.error(err.response?.data?.message || err.message || "Failed to submit overtime request");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2.5">
            <Layers className="w-7 h-7 text-indigo-600" />
            Overtime & comp-off
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Automatic credit for working on Sundays and holidays, 100% overtime accumulation, and comp-off redemption
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => {
              setDayOffDate("");
              setDayOffReasonType("SHOOT");
              setDayOffNote("");
              setDayOffModalOpen(true);
            }}
            className="inline-flex items-center gap-2 rounded-xl border border-indigo-200 bg-white px-4 py-2.5 text-sm font-semibold text-indigo-700 shadow-sm transition hover:bg-indigo-50"
          >
            <Plus className="h-4 w-4" />
            Request Full-Day OT
          </button>
          {(eligibleOtStartTime || activeShiftRequestAvailable) && <span className="text-xs text-slate-500">{activeShiftRequestAvailable ? (flexibleShiftRunning ? "Request OT during your active flexible shift; punch-out verifies the time from your request." : `Request OT during your active shift; punch-out verifies time from ${formatTime(eligibleOtStartTime)}.`) : "Request OT in advance; the OT punch opens after approval, shift completion, and the eligible start time."}</span>}
          <button
            onClick={() => {
              const activeRequest = activeShiftRequestAvailable;
              const start = activeRequest ? "" : eligibleOtStartTime;
              setActiveShiftRequestMode(activeRequest);
              setOvertimeDate(todayLocalKey());
              setOvertimeStartTime(start);
              setOvertimeEndTime(start ? addClockMinutes(start, 60) : "");
              setOvertimeReason("");
              setOvertimeModalOpen(true);
            }}
            disabled={!eligibleOtStartTime && !activeShiftRequestAvailable}
            title={!eligibleOtStartTime && !activeShiftRequestAvailable ? "Your shift OT start time is not configured" : undefined}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-indigo-600/20 transition hover:bg-indigo-500"
          >
            <Plus className="h-4 w-4" />
            {activeShiftRequestAvailable ? "Request OT during shift" : "Request Overtime"}
          </button>
          <div className="group relative">
            <button
              onClick={() => setModalOpen(true)}
              disabled={compOffUnavailable}
              aria-describedby={compOffUnavailable ? "comp-off-disabled-help" : undefined}
              title={compOffUnavailable ? compOffTooltip : "Redeem an approved comp-off credit"}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-indigo-600/20 transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400 disabled:shadow-none"
            >
              <Plus className="h-4 w-4" />
              Redeem Comp-Off
            </button>
            {compOffUnavailable && (
              <div id="comp-off-disabled-help" role="tooltip" className="pointer-events-none absolute right-0 top-[calc(100%+10px)] z-20 w-64 translate-y-1 rounded-xl border border-slate-200 bg-slate-950 px-3 py-2.5 text-left text-[11px] leading-4 text-white opacity-0 shadow-xl transition duration-150 group-hover:translate-y-0 group-hover:opacity-100">
                <span className="font-semibold text-white">Comp-Off redemption unavailable</span>
                <span className="mt-0.5 block text-slate-300">{compOffTooltip}</span>
              </div>
            )}
          </div>
        </div>
      </div>

      {canManageTeamOvertime && <TeamOvertimePanel />}
      <OvertimeAllocationPanel onClaimCompOff={() => setModalOpen(true)} refreshKey={allocationRefreshKey} />

      <div className="rounded-3xl border border-slate-200 bg-white overflow-hidden shadow-sm">
        <div className="p-4 border-b border-slate-200">
          <h3 className="font-semibold text-sm text-slate-900">Full-day OT requests</h3>
          <p className="mt-1 text-xs text-slate-500">Approval opens attendance punches on that weekly off or company holiday. Payroll uses completed punch time.</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[13px] text-slate-700">
            <thead className="bg-slate-50 text-slate-500 text-xs uppercase tracking-wider border-b border-slate-200 font-semibold">
              <tr><th className="py-3.5 px-4">Date</th><th className="py-3.5 px-4">Day type</th><th className="py-3.5 px-4">Work reason</th><th className="py-3.5 px-4">Note</th><th className="py-3.5 px-4">Status</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100" aria-busy={loading}>
              {loading ? Array.from({ length: 3 }, (_, index) => <tr key={`dayoff-skeleton-${index}`} aria-hidden="true"><td colSpan={5} className="px-4 py-4"><div className="grid grid-cols-2 gap-4 md:grid-cols-5">{[0, 1, 2, 3, 4].map((cell) => <span key={cell} className="skeleton-shimmer h-4 rounded-md" />)}</div></td></tr>) : dayOffRequests.length === 0 ? (
                <tr><td colSpan={5} className="py-8 text-center text-slate-500">No full-day OT requests yet.</td></tr>
              ) : dayOffRequests.map((request) => (
                <tr key={request.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3.5 font-semibold text-slate-900">{formatDate(request.date)}</td>
                  <td className="px-4 py-3.5">{String(request.dayKind || "").replaceAll("_", " ") || "Day off"}</td>
                  <td className="px-4 py-3.5">{({ SHOOT: "Shoot", TRAVEL: "Travel", CLIENT_VISIT: "Client visit", OTHER: "Other company work" } as Record<string, string>)[String(request.reasonType)] || request.reasonType}</td>
                  <td className="max-w-xs truncate px-4 py-3.5 text-slate-500">{request.note || "—"}</td>
                  <td className="px-4 py-3.5"><span className={`rounded-full border px-2.5 py-1 text-xs font-bold ${request.status === "APPROVED" ? "border-emerald-200 bg-emerald-50 text-emerald-700" : request.status === "REJECTED" ? "border-rose-200 bg-rose-50 text-rose-700" : request.status === "CANCELLED" ? "border-slate-200 bg-slate-50 text-slate-600" : "border-amber-200 bg-amber-50 text-amber-700"}`}>{request.status || "PENDING"}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-2xl p-5 border border-slate-200 bg-white shadow-sm">
          <p className="text-xs font-semibold text-slate-500 uppercase mb-1 flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5 text-emerald-600" />
            Available Comp-Off Credits
          </p>
          <p className="text-3xl font-bold text-emerald-600">{balance} Days</p>
          <p className="text-xs text-slate-400 mt-1">Ready for redemption</p>
        </div>

        <div className="rounded-2xl p-5 border border-slate-200 bg-white shadow-sm">
          <p className="text-xs font-semibold text-slate-500 uppercase mb-1 flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-indigo-600" />
            Overtime Accrued
          </p>
          <p className="text-3xl font-bold text-indigo-600">
            {(approvedOvertimeMinutes / 60).toFixed(1)} Hours
          </p>
          <p className="text-xs text-slate-400 mt-1">Completed OT time, approved for payroll</p>
        </div>

        <div className="rounded-2xl p-5 border border-slate-200 bg-white shadow-sm">
          <p className="text-xs font-semibold text-slate-500 uppercase mb-1 flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-sky-600" />
            Rest-Day Rule
          </p>
          <p className="text-xl font-bold text-slate-900">Sunday Punches Unblocked</p>
          <p className="text-xs text-slate-500 mt-1">100% credited to Overtime & Comp-off</p>
        </div>
      </div>

      {/* History Table */}
      <div className="rounded-3xl border border-slate-200 bg-white overflow-hidden shadow-sm">
        <div className="p-4 border-b border-slate-200">
          <h3 className="font-semibold text-sm text-slate-900">Redemption & Accrual History</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[13px] text-slate-700">
            <thead className="bg-slate-50 text-slate-500 text-xs uppercase tracking-wider border-b border-slate-200 font-semibold">
              <tr>
                <th className="py-3.5 px-4">Date</th>
                <th className="py-3.5 px-4">Type</th>
                <th className="py-3.5 px-4">Days / Hours</th>
                <th className="py-3.5 px-4">Reason / Notes</th>
                <th className="py-3.5 px-4">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100" aria-busy={loading}>
              {loading ? (
                Array.from({ length: 4 }, (_, index) => <tr key={`ledger-skeleton-${index}`} aria-hidden="true"><td colSpan={5} className="px-4 py-4"><div className="grid grid-cols-2 gap-4 md:grid-cols-5">{[0, 1, 2, 3, 4].map((cell) => <span key={cell} className="skeleton-shimmer h-4 rounded-md" />)}</div></td></tr>)
              ) : history.length === 0 ? (
                <tr>
                  <td colSpan={5} className="text-center py-12 text-slate-500">
                    No redemption records found. Click "Redeem Comp-Off" to request.
                  </td>
                </tr>
              ) : (
                history.map((item, idx) => (
                  <tr key={item.id || idx} className="hover:bg-slate-50 transition">
                    <td className="py-3.5 px-4 font-semibold text-slate-900">
                      {formatDate(item.requestedDate || item.date || item.createdAt)}
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="px-2 py-0.5 rounded text-xs font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                        Comp-Off Leave
                      </span>
                    </td>
                    <td className="py-3.5 px-4 font-bold text-emerald-600">
                      {item.days || 1} day
                    </td>
                    <td className="py-3.5 px-4 text-slate-600 max-w-xs truncate">
                      {item.reason || "Sunday rest day compensation"}
                    </td>
                    <td className="py-3.5 px-4">
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold border ${
                          item.status === "APPROVED"
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                            : item.status === "REJECTED"
                            ? "bg-rose-50 text-rose-700 border-rose-200"
                            : "bg-amber-50 text-amber-700 border-amber-200"
                        }`}
                      >
                        {item.status || "PENDING"}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="rounded-3xl border border-slate-200 bg-white overflow-hidden shadow-sm">
        <div className="p-4 border-b border-slate-200">
          <h3 className="font-semibold text-sm text-slate-900">Overtime approval requests</h3>
          <p className="mt-1 text-xs text-slate-500">Planned OT is counted from completed OT punches. Approved shoot Travel OT is credited automatically and included in your approved total.</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[13px] text-slate-700">
            <thead className="bg-slate-50 text-slate-500 text-xs uppercase tracking-wider border-b border-slate-200 font-semibold"><tr><th className="py-3.5 px-4">Date</th><th className="py-3.5 px-4">OT eligible from</th><th className="py-3.5 px-4">Actual OT punches</th><th className="py-3.5 px-4">Requested</th><th className="py-3.5 px-4">Payroll OT</th><th className="py-3.5 px-4">Reason</th><th className="py-3.5 px-4">Status</th></tr></thead>
            <tbody className="divide-y divide-slate-100" aria-busy={loading}>
              {loading ? Array.from({ length: 4 }, (_, index) => <tr key={`overtime-skeleton-${index}`} aria-hidden="true"><td colSpan={7} className="px-4 py-4"><div className="grid grid-cols-2 gap-4 md:grid-cols-7">{[0, 1, 2, 3, 4, 5, 6].map((cell) => <span key={cell} className="skeleton-shimmer h-4 rounded-md" />)}</div></td></tr>) : overtimeLoadError ? <tr><td colSpan={7} className="py-8 text-center text-rose-700">{overtimeLoadError}. Refresh the page or contact the administrator if it continues.</td></tr> : myOvertimes.length === 0 ? <tr><td colSpan={7} className="py-8 text-center text-slate-500">No overtime requests yet. Submit planned OT in advance or request yesterday&apos;s OT for punch verification.</td></tr> : myOvertimes.map((request) => {
                const flexiblePunchRequest = /^(SHIFT_PUNCH_OT:|FLEXIBLE_SHIFT_OT:)/.test(String(request.reason || ""));
                const flexiblePunchVerified = flexiblePunchRequest && String(request.reviewNote || "").startsWith("Punch-out verified");
                const approvedWaitingForPunchOut = flexiblePunchRequest && request.status === "APPROVED" && !flexiblePunchVerified;
                const pastPlannedDate = Boolean(request.plannedDate && String(request.plannedDate).slice(0, 10) < todayLocalKey());
                const pastPunchApproved = request.status === "APPROVED" && pastPlannedDate && !request.otCheckIn;
                const sessionComplete = request.status === "APPROVED" && Boolean(request.otCheckIn && request.otCheckOut);
                const sessionLabel = flexiblePunchVerified
                  ? "Verified against punch-out"
                  : approvedWaitingForPunchOut
                  ? "Awaiting punch-out verification"
                  : request.otCheckIn
                  ? `${formatTime(request.otCheckIn)}${request.otCheckOut ? ` – ${formatTime(request.otCheckOut)}` : " · In progress"}`
                  : pastPunchApproved ? "Verified against attendance punches" : "Not started";
                const statusLabel = request.status === "APPROVED" ? (flexiblePunchVerified || pastPunchApproved ? "APPROVED · VERIFIED" : approvedWaitingForPunchOut ? "APPROVED · PUNCH-OUT PENDING" : sessionComplete ? "COMPLETED" : request.otCheckIn ? "IN PROGRESS" : "APPROVED · READY") : request.status;
                return <tr key={request.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3.5 font-semibold text-slate-900">{formatDate(request.plannedDate || request.attendance?.date || request.createdAt)}</td>
                  <td className="px-4 py-3.5 font-semibold text-indigo-700">{request.plannedStartTime || (request.otCheckIn ? formatTime(request.otCheckIn) : "—")}</td>
                  <td className="px-4 py-3.5 text-xs">{sessionLabel}</td>
                  <td className="px-4 py-3.5">{overtimeLabel(Number(request.requestedMinutes || 0))}</td>
                  <td className={`px-4 py-3.5 font-semibold ${request.status === "APPROVED" && (!request.plannedStartTime || sessionComplete || pastPunchApproved || flexiblePunchVerified) ? "text-emerald-700" : "text-slate-400"}`}>{request.status !== "APPROVED" ? "Not approved yet" : approvedWaitingForPunchOut ? "Waiting for punch-out" : request.plannedStartTime && !request.otCheckIn && !pastPunchApproved && !flexiblePunchVerified ? "Not started" : request.plannedStartTime && !sessionComplete && !pastPunchApproved && !flexiblePunchVerified ? "Session in progress" : overtimeLabel(overtimeMinutes(request))}</td>
                  <td className="max-w-xs truncate px-4 py-3.5 text-slate-500">{String(request.reason || "Planned overtime").replace(/^(SHIFT_PUNCH_OT:|FLEXIBLE_SHIFT_OT:)/, "")}</td>
                  <td className="px-4 py-3.5"><span className={`rounded-full border px-2.5 py-1 text-xs font-bold ${request.status === "APPROVED" ? "border-emerald-200 bg-emerald-50 text-emerald-700" : request.status === "REJECTED" ? "border-rose-200 bg-rose-50 text-rose-700" : "border-amber-200 bg-amber-50 text-amber-700"}`}>{statusLabel}</span></td>
                </tr>;
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Planned overtime request */}
      {dayOffModalOpen && (
        <Modal onClose={() => !isSubmitting && setDayOffModalOpen(false)}>
          <section role="dialog" aria-modal="true" aria-labelledby="full-day-ot-title" className="w-full max-w-lg rounded-3xl border border-slate-200 bg-white p-5 shadow-2xl sm:p-7">
            <div className="mb-5">
              <h2 id="full-day-ot-title" className="text-lg font-bold text-slate-900">Request Full-Day OT</h2>
              <p className="mt-1 text-sm leading-5 text-slate-500">Use this for a weekly off, company holiday, or company leave. HR or an admin must approve before you punch in. Only completed attendance time is counted.</p>
            </div>
            <form onSubmit={async (event) => {
              event.preventDefault();
              if (!dayOffDate) { toast.error("Choose the date you will work"); return; }
              setIsSubmitting(true);
              try {
                const res = await dayOffWorkApi.request({ date: dayOffDate, reasonType: dayOffReasonType, note: dayOffNote.trim() || undefined });
                if (res?.success === false) throw new Error(res?.message || "Failed to submit full-day OT request");
                toast.success("Full-day OT request sent for approval");
                setDayOffModalOpen(false);
                setDayOffDate("");
                setDayOffNote("");
                await loadData();
              } catch (err: any) {
                toast.error(err?.response?.data?.message || err?.message || "Failed to submit full-day OT request");
              } finally {
                setIsSubmitting(false);
              }
            }} className="space-y-4">
              <label className="block text-sm font-medium text-slate-700">Work date
                <input type="date" value={dayOffDate} onChange={(event) => setDayOffDate(event.target.value)} min={todayLocalKey()} required className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-4 focus:ring-indigo-100" />
              </label>
              <label className="block text-sm font-medium text-slate-700">Work reason
                <select value={dayOffReasonType} onChange={(event) => setDayOffReasonType(event.target.value)} className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-4 focus:ring-indigo-100">
                  <option value="SHOOT">Shoot</option><option value="TRAVEL">Travel</option><option value="CLIENT_VISIT">Client visit</option><option value="OTHER">Other company work</option>
                </select>
              </label>
              <label className="block text-sm font-medium text-slate-700">Note {dayOffReasonType === "OTHER" ? "(required)" : "(optional)"}
                <textarea rows={3} maxLength={300} required={dayOffReasonType === "OTHER"} value={dayOffNote} onChange={(event) => setDayOffNote(event.target.value)} placeholder="Add work details for the approver" className="mt-1.5 w-full resize-y rounded-xl border border-slate-200 bg-white p-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-4 focus:ring-indigo-100" />
              </label>
              <p className="rounded-xl border border-sky-200 bg-sky-50 px-3 py-2.5 text-xs leading-5 text-sky-800">This request is valid only when the selected date is your weekly off, a company holiday, or company leave. If approved, punch in and out as usual on that date.</p>
              <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end">
                <button type="button" onClick={() => setDayOffModalOpen(false)} disabled={isSubmitting} className="min-h-10 rounded-xl border border-slate-200 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">Cancel</button>
                <SubmitButton loading={isSubmitting} loadingText="Sending request…">Send to HR</SubmitButton>
              </div>
            </form>
          </section>
        </Modal>
      )}

      {overtimeModalOpen && (
        <Modal onClose={() => !isSubmitting && setOvertimeModalOpen(false)}>
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="overtime-request-title"
            className="w-full max-w-lg rounded-3xl border border-slate-200 bg-white p-5 shadow-2xl sm:p-7"
          >
            <div className="mb-5">
              <h2 id="overtime-request-title" className="text-lg font-bold text-slate-900">Request overtime</h2>
              <p className="mt-1 text-sm leading-5 text-slate-500">
                {activeShiftRequestMode
                  ? flexibleShiftRunning
                    ? "Apply before punching out. HR can approve during your shift; punch-out verifies the actual duration before it is credited."
                    : `Apply before punching out. OT is counted from ${formatTime(eligibleOtStartTime)}. HR can approve during your shift; punch-out verifies the final time before it is credited.`
                  : overtimeDate < todayLocalKey()
                  ? "For a past date this month, enter the OT end time shown by your attendance punch-out. HR will verify the time and credit it after approval."
                  : "Your regular shift must be completed. HR approval is required before you start the OT punch."}
              </p>
            </div>
            <form onSubmit={handleRequestOvertime} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block text-sm font-medium text-slate-700">
                  OT date
                  <input
                    type="date"
                    value={overtimeDate}
                    onChange={(event) => setOvertimeDate(event.target.value)}
                    min={monthStartLocalKey()}
                    required
                    className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-4 focus:ring-indigo-100"
                  />
                </label>
                {!activeShiftRequestMode && <label className="block text-sm font-medium text-slate-700">
                  OT starts at
                  <input
                    type="time"
                    value={overtimeStartTime}
                    readOnly
                    required
                    className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm text-slate-700"
                  />
                  <span className="mt-1 block text-xs font-normal text-slate-500">Set by your assigned shift</span>
                </label>}
              </div>
              <label className="block text-sm font-medium text-slate-700">
                  {activeShiftRequestMode ? "Expected punch-out time" : "Planned OT end time"}
                <input
                  type="time"
                  value={overtimeEndTime}
                  min={activeShiftRequestMode ? undefined : overtimeStartTime || undefined}
                  onChange={(event) => setOvertimeEndTime(event.target.value)}
                  required
                  className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-4 focus:ring-indigo-100"
                />
              </label>
              <label className="block text-sm font-medium text-slate-700">
                Reason
                <textarea
                  rows={3}
                  value={overtimeReason}
                  onChange={(event) => setOvertimeReason(event.target.value)}
                  placeholder="Briefly explain the work requiring overtime"
                  className="mt-1.5 w-full resize-y rounded-xl border border-slate-200 bg-white p-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-4 focus:ring-indigo-100"
                />
              </label>
              {!eligibleOtStartTime && !activeShiftRequestMode && (
                <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-800">
                  OT start time is not configured for your shift. Please contact HR.
                </p>
              )}
              <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={() => setOvertimeModalOpen(false)}
                  disabled={isSubmitting}
                  className="min-h-10 rounded-xl border border-slate-200 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  Cancel
                </button>
                <SubmitButton loading={isSubmitting} loadingText="Sending request…" disabled={!activeShiftRequestMode && !eligibleOtStartTime}>
                  Send to HR
                </SubmitButton>
              </div>
            </form>
          </section>
        </Modal>
      )}

      {/* Redeem Modal */}
      {modalOpen && (
        <Modal>
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 shadow-2xl">
            <h3 className="text-base font-semibold text-slate-900 mb-1">Redeem Comp-Off Leave</h3>
            <p className="text-xs text-slate-500 mb-4">
              Apply earned rest-day credits for a scheduled day off
            </p>

            <form onSubmit={handleRedeem} className="space-y-4">
              <div>
                <label className="block text-[13px] font-medium text-slate-700 mb-1">Target Date *</label>
                <DatePicker
                  value={requestedDate}
                  onChange={(val) => setRequestedDate(val)}
                  placeholder="Select target date"
                  required
                />
              </div>

              <div>
                <label className="block text-[13px] font-medium text-slate-700 mb-1">Days to Deduct</label>
                <input
                  type="number"
                  min={0.5}
                  max={balance > 0 ? balance : 5}
                  step={0.5}
                  value={days}
                  onChange={(e) => setDays(Number(e.target.value))}
                  className="w-full bg-white border border-slate-200 rounded-xl p-2.5 text-xs text-slate-900 focus:outline-none focus:border-indigo-500"
                  required
                />
                <span className="text-xs text-slate-500 mt-1 block">
                  Available balance: {balance} days
                </span>
              </div>

              <div>
                <label className="block text-[13px] font-medium text-slate-700 mb-1">Reason / Note</label>
                <textarea
                  rows={3}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="e.g. Taking leave against Sunday client deployment work..."
                  className="w-full bg-white border border-slate-200 rounded-xl p-3 text-xs text-slate-900 focus:outline-none focus:border-indigo-500 resize-none"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-900"
                >
                  Cancel
                </button>
                <SubmitButton loading={isSubmitting} loadingText="Submitting…">Submit Request</SubmitButton>
              </div>
            </form>
          </div>
        </Modal>
      )}
    </div>
  );
}
