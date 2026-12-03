"use client";

import React, { useState, useEffect } from "react";
import { compOffApi, overtimeApi } from "@/lib/api";
import { formatDate, formatTime, todayLocalKey, unwrapList, unwrapItem } from "@/lib/utils";
import { Layers, Clock, Plus, CheckCircle2, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { confetti } from "@/lib/confetti";
import DatePicker from "@/components/ui/DatePicker";
import Modal from "@/components/ui/Modal";
import OvertimeAllocationPanel from "@/components/overtime/OvertimeAllocationPanel";

export default function OvertimeAndCompOffView() {
  const [balance, setBalance] = useState<number>(0);
  const [history, setHistory] = useState<any[]>([]);
  const [myOvertimes, setMyOvertimes] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  // Redeem modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [overtimeModalOpen, setOvertimeModalOpen] = useState(false);
  const [requestedDate, setRequestedDate] = useState("");
  const [overtimeDate, setOvertimeDate] = useState("");
  const [overtimeStartTime, setOvertimeStartTime] = useState("");
  const [overtimeEndTime, setOvertimeEndTime] = useState("");
  const [overtimeReason, setOvertimeReason] = useState("");
  const [days, setDays] = useState(1);
  const [reason, setReason] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const overtimeMinutes = (request: any) => Number(request.approvedMinutes ?? request.requestedMinutes ?? 0);
  const overtimeLabel = (minutes: number) => {
    const total = Math.max(0, Math.round(minutes));
    return `${Math.floor(total / 60)}h ${String(total % 60).padStart(2, "0")}m`;
  };
  const compOffUnavailable = loading || balance <= 0;
  const compOffTooltip = loading
    ? "Checking your comp-off balance..."
    : "Redeem becomes available after you earn an approved comp-off credit.";

  const loadData = async () => {
    setLoading(true);
    try {
      const [balRes, histRes, otRes] = await Promise.allSettled([
        compOffApi.getBalance(),
        compOffApi.getHistory(),
        overtimeApi.getMy(),
      ]);

      if (balRes.status === "fulfilled" && balRes.value) {
        const bal = unwrapItem<any>(balRes.value) || balRes.value;
        setBalance(Number(bal.availableDays ?? bal.balanceDays ?? bal.balance ?? 0));
      }
      if (histRes.status === "fulfilled") {
        setHistory(unwrapList(histRes.value));
      }
      if (otRes.status === "fulfilled") {
        setMyOvertimes(unwrapList(otRes.value).map((request: any) => ({
          ...request,
          plannedStartTime: request.plannedStartTime ? formatTime(request.plannedStartTime) : request.plannedStartTime,
          plannedEndTime: request.plannedEndTime ? formatTime(request.plannedEndTime) : request.plannedEndTime,
        })));
      }
    } catch (err) {
      console.error("Failed to load comp-off and overtime:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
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
    if (!overtimeStartTime || !overtimeEndTime) {
      toast.error("Select both overtime start and end time");
      return;
    }

    const [startHour, startMinute] = overtimeStartTime.split(":").map(Number);
    const [endHour, endMinute] = overtimeEndTime.split(":").map(Number);
    const startMinutes = startHour * 60 + startMinute;
    const endMinutes = endHour * 60 + endMinute;
    const durationMinutes = endMinutes - startMinutes;
    if (!Number.isFinite(durationMinutes) || durationMinutes <= 0) {
      toast.error("OT end time must be after the start time");
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await overtimeApi.request({
        date: overtimeDate,
        startTime: overtimeStartTime,
        endTime: overtimeEndTime,
        reason: overtimeReason.trim(),
      });

      if (res?.success) {
        toast.success("Overtime request sent for approval");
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
      <OvertimeAllocationPanel onClaimCompOff={() => setModalOpen(true)} />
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
            onClick={() => setOvertimeModalOpen(true)}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-indigo-600/20 transition hover:bg-indigo-500"
          >
            <Plus className="h-4 w-4" />
            Request Overtime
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
            {(myOvertimes.reduce((acc, request) => acc + overtimeMinutes(request), 0) / 60).toFixed(1)} Hours
          </p>
          <p className="text-xs text-slate-400 mt-1">Approved and requested overtime</p>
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
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={5} className="text-center py-10 text-slate-500">
                    Loading ledger records...
                  </td>
                </tr>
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
          <p className="mt-1 text-xs text-slate-500">Only approved minutes are included in payroll and your payslip.</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[13px] text-slate-700">
            <thead className="bg-slate-50 text-slate-500 text-xs uppercase tracking-wider border-b border-slate-200 font-semibold"><tr><th className="py-3.5 px-4">Date</th><th className="py-3.5 px-4">Planned start</th><th className="py-3.5 px-4">Planned end</th><th className="py-3.5 px-4">Requested</th><th className="py-3.5 px-4">Approved</th><th className="py-3.5 px-4">Reason</th><th className="py-3.5 px-4">Status</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? <tr><td colSpan={7} className="py-8 text-center text-slate-500">Loading requests...</td></tr> : myOvertimes.length === 0 ? <tr><td colSpan={7} className="py-8 text-center text-slate-500">No overtime requests yet. Submit planned OT before starting it.</td></tr> : myOvertimes.map((request) => <tr key={request.id} className="hover:bg-slate-50"><td className="px-4 py-3.5 font-semibold text-slate-900">{formatDate(request.attendance?.date || request.createdAt)}</td><td className="px-4 py-3.5">{request.plannedStartTime || (request.otCheckIn ? formatTime(request.otCheckIn) : "—")}</td><td className="px-4 py-3.5">{request.plannedEndTime || (request.otCheckOut ? formatTime(request.otCheckOut) : "—")}</td><td className="px-4 py-3.5">{overtimeLabel(Number(request.requestedMinutes || 0))}</td><td className="px-4 py-3.5 font-semibold text-emerald-700">{request.status === "APPROVED" ? overtimeLabel(overtimeMinutes(request)) : "—"}</td><td className="max-w-xs truncate px-4 py-3.5 text-slate-500">{request.reason || "Planned overtime"}</td><td className="px-4 py-3.5"><span className={`rounded-full border px-2.5 py-1 text-xs font-bold ${request.status === "APPROVED" ? "border-emerald-200 bg-emerald-50 text-emerald-700" : request.status === "REJECTED" ? "border-rose-200 bg-rose-50 text-rose-700" : "border-amber-200 bg-amber-50 text-amber-700"}`}>{request.status}</span></td></tr>)}
            </tbody>
          </table>
        </div>
      </div>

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
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-sm transition flex items-center gap-2"
                >
                  {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Submit Redemption
                </button>
              </div>
            </form>
          </div>
        </Modal>
      )}

      {overtimeModalOpen && (
        <Modal>
          <div className="wp-overtime-modal w-full max-w-md bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 shadow-2xl">
            <h3 className="text-base font-semibold text-slate-900 mb-1">Request overtime</h3>
            <p className="text-xs text-slate-500 mb-4">
              Request planned overtime before you start it. Approval is required before the OT punch is enabled.
            </p>

            <form onSubmit={handleRequestOvertime} className="space-y-4">
              <div>
                <label className="block text-[13px] font-medium text-slate-700 mb-1">Overtime date *</label>
                <DatePicker
                  value={overtimeDate}
                  onChange={(val) => setOvertimeDate(val)}
                  placeholder="DD/MM/YYYY"
                  min={todayLocalKey()}
                  required
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-[13px] font-medium text-slate-700 mb-1">OT start time *</label>
                  <input
                    type="time"
                    value={overtimeStartTime}
                    onChange={(e) => setOvertimeStartTime(e.target.value)}
                    className="w-full bg-white border border-slate-200 rounded-xl p-2.5 text-xs text-slate-900 focus:outline-none focus:border-indigo-500"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[13px] font-medium text-slate-700 mb-1">OT end time *</label>
                  <input
                    type="time"
                    value={overtimeEndTime}
                    onChange={(e) => setOvertimeEndTime(e.target.value)}
                    className="w-full bg-white border border-slate-200 rounded-xl p-2.5 text-xs text-slate-900 focus:outline-none focus:border-indigo-500"
                    required
                  />
                </div>
                <span className="text-xs text-slate-500 sm:col-span-2">These are planned OT times. After approval, start and end OT from the punch screen; only the approved session is paid.</span>
              </div>

              <div>
                <label className="block text-[13px] font-medium text-slate-700 mb-1">Reason</label>
                <textarea
                  rows={3}
                  value={overtimeReason}
                  onChange={(e) => setOvertimeReason(e.target.value)}
                  placeholder="e.g. Production release support"
                  className="w-full bg-white border border-slate-200 rounded-xl p-3 text-xs text-slate-900 focus:outline-none focus:border-indigo-500 resize-none"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setOvertimeModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-900"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-sm transition flex items-center gap-2"
                >
                  {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Submit Request
                </button>
              </div>
            </form>
          </div>
        </Modal>
      )}
    </div>
  );
}
